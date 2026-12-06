import { Dispute, Verdict, AnalysisRun, Evidence, HumanReview } from "../models";
import { executeTribunalGraph } from "./tribunalGraph";
import { getIO } from "../lib/socket";
import { AI_CONFIG } from "../config/aiConfig";
import { createInAppNotification } from "./notificationService";

interface QueueJob {
  disputeId: string;
  disputeVersion: number;
  versionNumber: number;
  runDbId: string;
  analysisRunId: string;
  threadId: string;
  evidenceIdsOverride?: string[];
  retryCount: number;
}

class DisputeAnalysisQueue {
  private queue: QueueJob[] = [];
  private activeJobs = new Set<string>(); // Tracks disputeId currently processing
  private processing = false;
  private indexChecked = false;

  /**
   * Ensure legacy unique index on verdicts.disputeId_1 is dropped so multiple
   * immutable verdict versions can coexist for a single dispute.
   */
  private async ensureVerdictIndexUpdated() {
    if (this.indexChecked) return;
    try {
      const indexes = await Verdict.collection.indexes();
      const legacyUnique = indexes.find((idx: any) => idx.name === "disputeId_1" && idx.unique);
      if (legacyUnique) {
        await Verdict.collection.dropIndex("disputeId_1");
        console.log("[AnalysisQueue] Dropped legacy unique index verdicts.disputeId_1 to support versioned verdicts.");
      }
      this.indexChecked = true;
    } catch (err) {
      // Non-fatal if collection doesn't exist yet
      this.indexChecked = true;
    }
  }

  /**
   * Enqueue a dispute for automated, idempotent tribunal analysis (party readiness flow).
   */
  public async enqueue(disputeId: string): Promise<{ queued: boolean; runId?: string; reason?: string }> {
    if (this.activeJobs.has(disputeId) || this.queue.some((j) => j.disputeId === disputeId)) {
      return { queued: false, reason: "Analysis already in progress for this dispute" };
    }

    const dispute: any = await Dispute.findById(disputeId).populate("evidence");
    if (!dispute) {
      return { queued: false, reason: "Dispute not found" };
    }

    if (!dispute.clientReady || !dispute.freelancerReady) {
      return { queued: false, reason: "Both parties must be marked ready before automated analysis can trigger." };
    }

    const version = dispute.version || 1;
    const existingRun = await AnalysisRun.findOne({
      disputeId: dispute._id,
      disputeVersion: version,
      status: { $in: ["PENDING", "IN_PROGRESS", "COMPLETED"] },
    });

    if (existingRun && existingRun.status === "COMPLETED" && dispute.status === "VERDICT_READY") {
      return { queued: false, reason: "Current dispute version already has a completed verdict." };
    }

    if (existingRun && (existingRun.status === "PENDING" || existingRun.status === "IN_PROGRESS")) {
      return { queued: false, reason: "An analysis run is already active for this dispute." };
    }

    const previousRun = await AnalysisRun.findOne({ disputeId: dispute._id }).sort({ versionNumber: -1 });
    const versionNumber = (previousRun?.versionNumber || 0) + 1;
    const analysisRunId = `RUN-${dispute._id}-v${versionNumber}-${Date.now()}`;
    const threadId = `THREAD-${dispute._id}-v${versionNumber}-${Date.now()}`;

    const eligibleEvidence = (dispute.evidence || []).filter((e: any) => e.fileUrl && e.fileName);
    const prevIds = new Set(previousRun?.evidenceIds || []);
    const evidenceIds = eligibleEvidence.map((e: any) => (e._id || e.id).toString());

    const newRun = await AnalysisRun.create({
      disputeId: dispute._id,
      analysisRunId,
      versionNumber,
      disputeVersion: version,
      previousAnalysisId: previousRun?._id || null,
      threadId,
      status: "PENDING",
      triggerType: "AUTOMATIC_READINESS",
      triggeredBy: { userId: null, name: "System Automatic", role: "SYSTEM" },
      includeLatestEvidence: true,
      modelId: AI_CONFIG.primaryModel,
      promptVersion: AI_CONFIG.promptVersion,
      agentVersion: AI_CONFIG.agentVersion,
      graphVersion: "langgraph-dag-v2.1",
      rubricVersion: AI_CONFIG.rubricVersion,
      legalCorpusVersion: AI_CONFIG.legalCorpusVersion,
      readinessSnapshot: {
        clientReady: dispute.clientReady,
        freelancerReady: dispute.freelancerReady,
        timestamp: new Date(),
      },
      evidenceIds,
      evidenceSnapshot: eligibleEvidence.map((e: any) => ({
        id: (e._id || e.id).toString(),
        fileName: e.fileName,
        sha256Hash: e.sha256Hash || null,
        fileUrl: e.fileUrl,
        isNewSincePrevious: !prevIds.has((e._id || e.id).toString()),
      })),
      retryCount: 0,
    });

    await Dispute.findByIdAndUpdate(disputeId, {
      $set: {
        activeAnalysisRunId: analysisRunId,
        status: "AWAITING_AI",
      },
      $push: {
        auditTrail: {
          action: "AUTOMATIC_ANALYSIS_QUEUED",
          timestamp: new Date(),
          details: { analysisRunId, versionNumber, disputeVersion: version },
        },
      },
    });

    this.queue.push({
      disputeId,
      disputeVersion: version,
      versionNumber,
      runDbId: newRun._id.toString(),
      analysisRunId,
      threadId,
      retryCount: 0,
    });

    this.processNext();
    return { queued: true, runId: analysisRunId };
  }

  /**
   * Enqueue an authorized administrator-triggered verdict regeneration.
   * Preserves all previous AnalysisRun and Verdict records.
   */
  public async enqueueAdminRegeneration(params: {
    disputeId: string;
    adminUser: any;
    reason: string;
    includeLatestEvidence: boolean;
  }): Promise<{
    queued: boolean;
    statusCode?: number;
    runId?: string;
    versionNumber?: number;
    status?: string;
    reason?: string;
  }> {
    const { disputeId, adminUser, reason, includeLatestEvidence } = params;

    // 1. Concurrency guard
    if (this.activeJobs.has(disputeId) || this.queue.some((j) => j.disputeId === disputeId)) {
      return {
        queued: false,
        statusCode: 409,
        reason: "An AI analysis regeneration is already queued or running for this dispute.",
      };
    }

    const activeDbRun = await AnalysisRun.findOne({
      disputeId,
      status: { $in: ["PENDING", "IN_PROGRESS"] },
    });
    if (activeDbRun) {
      return {
        queued: false,
        statusCode: 409,
        reason: `Analysis run ${activeDbRun.analysisRunId} is currently ${activeDbRun.status}.`,
      };
    }

    // 2. Load and validate dispute state
    const dispute: any = await Dispute.findById(disputeId).populate("verdict").populate("contract");
    if (!dispute) {
      return { queued: false, statusCode: 404, reason: "Dispute not found." };
    }

    if (dispute.status === "AI_ANALYZING") {
      return { queued: false, statusCode: 409, reason: "Dispute is currently undergoing AI analysis." };
    }

    if (dispute.status === "RESOLVED" || dispute.verdict?.acceptedAt) {
      return {
        queued: false,
        statusCode: 400,
        reason: "Cannot regenerate verdict for a resolved dispute or accepted settlement. An explicit authorized reopening workflow is required.",
      };
    }

    // 3. Protect human review decisions & active human reviews
    const blockingHumanReview = await HumanReview.findOne({
      disputeId: dispute._id,
      status: { $in: ["REQUESTED", "ASSIGNED", "IN_PROGRESS", "COMPLETED"] },
    });
    if (blockingHumanReview) {
      return {
        queued: false,
        statusCode: 409,
        reason: `Cannot regenerate AI verdict: Human Review (${blockingHumanReview.status}) takes precedence over automated regeneration.`,
      };
    }

    // 4. Determine version number and previous run
    const previousRun = await AnalysisRun.findOne({ disputeId: dispute._id }).sort({ versionNumber: -1 });
    const versionNumber = (previousRun?.versionNumber || 0) + 1;
    const disputeVersion = dispute.version || 1;
    const analysisRunId = `REGEN-RUN-${dispute._id}-v${versionNumber}-${Date.now()}`;
    const threadId = `THREAD-${dispute._id}-v${versionNumber}-${Date.now()}`;

    // 5. Evidence snapshot & validation
    let evidenceSnapshot: any[] = [];
    let evidenceIds: string[] = [];
    let evidenceIdsOverride: string[] | undefined = undefined;

    if (includeLatestEvidence) {
      const latestEvidence: any[] = await Evidence.find({ disputeId: dispute._id }).sort({ createdAt: 1 });
      const eligible = latestEvidence.filter((e) => Boolean(e.fileUrl && e.fileName));
      const prevIds = new Set(previousRun?.evidenceIds || []);
      evidenceIds = eligible.map((e) => (e._id || e.id).toString());
      evidenceSnapshot = eligible.map((e) => ({
        id: (e._id || e.id).toString(),
        fileName: e.fileName,
        sha256Hash: e.sha256Hash || null,
        fileUrl: e.fileUrl,
        uploadedByRole: e.uploadedById?.toString() === dispute.contract?.clientId?.toString() ? "CLIENT" : "FREELANCER",
        isNewSincePrevious: previousRun ? !prevIds.has((e._id || e.id).toString()) : false,
      }));
      evidenceIdsOverride = evidenceIds;
    } else if (previousRun && (previousRun.evidenceIds?.length || 0) > 0) {
      evidenceIds = previousRun.evidenceIds || [];
      evidenceSnapshot = (previousRun.evidenceSnapshot || []).map((e: any) => ({
        ...e,
        isNewSincePrevious: false,
      }));
      evidenceIdsOverride = evidenceIds;
    } else {
      const currentEvidence: any[] = await Evidence.find({ disputeId: dispute._id }).sort({ createdAt: 1 });
      const eligible = currentEvidence.filter((e) => Boolean(e.fileUrl && e.fileName));
      evidenceIds = eligible.map((e) => (e._id || e.id).toString());
      evidenceSnapshot = eligible.map((e) => ({
        id: (e._id || e.id).toString(),
        fileName: e.fileName,
        sha256Hash: e.sha256Hash || null,
        fileUrl: e.fileUrl,
        isNewSincePrevious: false,
      }));
      evidenceIdsOverride = evidenceIds;
    }

    // 6. Create immutable AnalysisRun record
    const newRun = await AnalysisRun.create({
      disputeId: dispute._id,
      analysisRunId,
      versionNumber,
      disputeVersion,
      previousAnalysisId: previousRun?._id || null,
      threadId,
      status: "PENDING",
      triggerType: "ADMIN_REGENERATION",
      triggeredBy: {
        userId: (adminUser._id || adminUser.id).toString(),
        name: adminUser.name || "Administrator",
        email: adminUser.email || null,
        role: adminUser.role || "ADMIN",
      },
      regenerationReason: reason,
      includeLatestEvidence,
      modelId: AI_CONFIG.primaryModel,
      promptVersion: AI_CONFIG.promptVersion,
      agentVersion: AI_CONFIG.agentVersion,
      graphVersion: "langgraph-dag-v2.1",
      rubricVersion: AI_CONFIG.rubricVersion,
      legalCorpusVersion: AI_CONFIG.legalCorpusVersion,
      readinessSnapshot: {
        clientReady: Boolean(dispute.clientReady),
        freelancerReady: Boolean(dispute.freelancerReady),
        timestamp: new Date(),
      },
      evidenceIds,
      evidenceSnapshot,
      retryCount: 0,
    });

    // 7. Update Dispute status & audit trail (never touches EscrowWallet)
    await Dispute.findByIdAndUpdate(disputeId, {
      $set: {
        activeAnalysisRunId: analysisRunId,
        status: "AWAITING_AI",
      },
      $push: {
        auditTrail: {
          action: "ADMIN_VERDICT_REGENERATION_QUEUED",
          actorId: (adminUser._id || adminUser.id).toString(),
          actorRole: adminUser.role || "ADMIN",
          timestamp: new Date(),
          details: {
            analysisRunId,
            versionNumber,
            previousAnalysisId: previousRun?._id?.toString() || null,
            reason,
            includeLatestEvidence,
            evidenceCount: evidenceIds.length,
          },
        },
      },
    });

    // 8. Enqueue job
    this.queue.push({
      disputeId,
      disputeVersion,
      versionNumber,
      runDbId: newRun._id.toString(),
      analysisRunId,
      threadId,
      evidenceIdsOverride,
      retryCount: 0,
    });

    this.processNext();

    return {
      queued: true,
      statusCode: 202,
      runId: analysisRunId,
      versionNumber,
      status: "PENDING",
    };
  }

  /**
   * Internal queue worker loop.
   */
  private async processNext() {
    if (this.processing || this.queue.length === 0) return;

    this.processing = true;
    const job = this.queue.shift();
    if (!job) {
      this.processing = false;
      return;
    }

    this.activeJobs.add(job.disputeId);
    let io: any = null;
    try {
      io = getIO();
    } catch {
      // Socket.io may not be initialized in standalone test/CLI contexts
    }

    try {
      await this.ensureVerdictIndexUpdated();

      await Dispute.findByIdAndUpdate(job.disputeId, {
        $set: { status: "AI_ANALYZING" },
      });
      await AnalysisRun.findByIdAndUpdate(job.runDbId, {
        $set: { status: "IN_PROGRESS", startedAt: new Date() },
      });

      io?.to(`dispute:${job.disputeId}`).emit("disputeStatusChange", {
        disputeId: job.disputeId,
        status: "AI_ANALYZING",
        message: `LangGraph Tribunal v${job.versionNumber} initialized...`,
      });

      // Execute full LangGraph DAG with isolated threadId & evidence snapshot
      const graphResult = await executeTribunalGraph({
        disputeId: job.disputeId,
        analysisRunId: job.analysisRunId,
        disputeVersion: job.disputeVersion,
        threadId: job.threadId,
        evidenceIdsOverride: job.evidenceIdsOverride,
      });

      const finalVerdict = graphResult.finalVerdict;
      if (!finalVerdict) {
        throw new Error("Tribunal DAG completed without producing a valid final verdict.");
      }

      // Mark previous verdicts & completed runs as superseded (DO NOT DELETE)
      const now = new Date();
      await Verdict.updateMany(
        { disputeId: job.disputeId, isSuperseded: { $ne: true } },
        {
          $set: {
            isSuperseded: true,
            supersededAt: now,
            supersededByRunId: job.analysisRunId,
          },
        }
      );
      await AnalysisRun.updateMany(
        {
          disputeId: job.disputeId,
          _id: { $ne: job.runDbId },
          status: "COMPLETED",
          isSuperseded: { $ne: true },
        },
        {
          $set: {
            isSuperseded: true,
            supersededAt: now,
          },
        }
      );

      // Save new immutable Verdict
      const savedVerdict = await Verdict.create({
        ...finalVerdict,
        disputeId: job.disputeId,
        analysisRunId: job.analysisRunId,
        versionNumber: job.versionNumber,
        isSuperseded: false,
      });

      // Update AnalysisRun with final recommendation summary
      const finRec = finalVerdict.structuredReport?.financialRecommendation;
      await AnalysisRun.findByIdAndUpdate(job.runDbId, {
        $set: {
          status: "COMPLETED",
          completedAt: now,
          resultVerdictId: savedVerdict._id,
          graphCheckpoints: graphResult.checkpoints,
          finalRecommendation: {
            financialStatus: finRec?.status || "NO_FINANCIAL_RECOMMENDATION",
            freelancerReleasePercent: finRec?.freelancerReleasePercent ?? null,
            clientRefundPercent: finRec?.clientRefundPercent ?? null,
            confidenceScore: finalVerdict.confidenceScore,
            escalatedToHuman: Boolean(finalVerdict.escalatedToHuman),
            awardHash: finalVerdict.awardHash,
          },
        },
      });

      // Update Dispute status (never automatically moves escrow)
      const nextStatus = finalVerdict.escalatedToHuman ? "ESCALATED" : "VERDICT_READY";
      await Dispute.findByIdAndUpdate(job.disputeId, {
        $set: { status: nextStatus },
        $push: {
          auditTrail: {
            action: nextStatus === "ESCALATED" ? "ANALYSIS_ESCALATED_TO_HUMAN" : "ANALYSIS_VERDICT_READY",
            timestamp: now,
            details: {
              analysisRunId: job.analysisRunId,
              versionNumber: job.versionNumber,
              awardHash: finalVerdict.awardHash,
              confidenceScore: finalVerdict.confidenceScore,
            },
          },
        },
      });

      io?.to(`dispute:${job.disputeId}`).emit("disputeStatusChange", {
        disputeId: job.disputeId,
        status: nextStatus,
        verdictId: savedVerdict._id.toString(),
      });

      // Notify participants
      const dispute: any = await Dispute.findById(job.disputeId).populate("contract");
      if (dispute?.contract) {
        const title = nextStatus === "ESCALATED" ? "Tribunal Escalated to Human Review" : "AI Settlement Recommendation Ready";
        const message =
          nextStatus === "ESCALATED"
            ? `Dispute "${dispute.title}" (v${job.versionNumber}) requires human oversight due to unverified criteria.`
            : `Updated settlement recommendation (v${job.versionNumber}) generated for "${dispute.title}".`;

        if (dispute.contract.clientId) {
          createInAppNotification({
            recipientId: dispute.contract.clientId,
            type: "VERDICT_READY",
            title,
            message,
            relatedEntity: { entityType: "Dispute", entityId: job.disputeId },
            targetRoute: `/disputes/${job.disputeId}`,
          }).catch(console.error);
        }
        if (dispute.contract.freelancerId) {
          createInAppNotification({
            recipientId: dispute.contract.freelancerId,
            type: "VERDICT_READY",
            title,
            message,
            relatedEntity: { entityType: "Dispute", entityId: job.disputeId },
            targetRoute: `/disputes/${job.disputeId}`,
          }).catch(console.error);
        }
      }
    } catch (err: any) {
      console.error(`[AnalysisQueue] Job failed for dispute ${job.disputeId}:`, err);

      if (job.retryCount < 2) {
        console.warn(`[AnalysisQueue] Re-queuing job ${job.analysisRunId} (Attempt ${job.retryCount + 1})`);
        this.queue.push({
          ...job,
          retryCount: job.retryCount + 1,
        });
      } else {
        await AnalysisRun.findByIdAndUpdate(job.runDbId, {
          $set: {
            status: "FAILED",
            completedAt: new Date(),
            errorDetails: err?.message || String(err),
          },
        });

        await Dispute.findByIdAndUpdate(job.disputeId, {
          $set: { status: "ESCALATED" },
          $push: {
            auditTrail: {
              action: "ANALYSIS_FAILED_ESCALATED",
              timestamp: new Date(),
              details: { analysisRunId: job.analysisRunId, error: err?.message || String(err) },
            },
          },
        });

        io?.to(`dispute:${job.disputeId}`).emit("disputeStatusChange", {
          disputeId: job.disputeId,
          status: "ESCALATED",
          error: "Analysis encountered an unexpected condition and was escalated for human oversight.",
        });
      }
    } finally {
      this.activeJobs.delete(job.disputeId);
      this.processing = false;
      this.processNext();
    }
  }
}

export const analysisQueue = new DisputeAnalysisQueue();
