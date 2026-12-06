import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { Dispute, Contract, EscrowWallet, User, Verdict, Milestone, AnalysisRun } from "../models";
import { requireAuthWithUser, requireAdmin } from "../middleware/firebaseAuth";
import { validate } from "../middleware/validate";
import { getIO } from "../lib/socket";
import { runMediationEngine } from "../services/mediationEngine";
import { executeTribunalGraph } from "../services/tribunalGraph";
import { analysisQueue } from "../services/analysisQueue";
import { cloudinary } from "../lib/cloudinary";
import { createInAppNotification } from "../services/notificationService";

const router: any = Router();

// All admin routes require authentication + admin role
router.use(requireAuthWithUser, requireAdmin);

// GET /api/admin/stats — Admin dashboard comprehensive stats
router.get(
  "/stats",
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [
        totalUsers,
        totalClients,
        totalFreelancers,
        totalContracts,
        activeContracts,
        totalDisputes,
        escalated,
        openDisputes,
        resolved,
        awaitingAI,
        challenged,
        recentDisputes,
        recentUsers,
      ] = await Promise.all([
        User.countDocuments(),
        User.countDocuments({ role: "CLIENT" }),
        User.countDocuments({ role: "FREELANCER" }),
        Contract.countDocuments(),
        Contract.countDocuments({ status: "ACTIVE" }),
        Dispute.countDocuments(),
        Dispute.countDocuments({ status: "ESCALATED" }),
        Dispute.countDocuments({
          status: { $in: ["OPEN", "EVIDENCE_COLLECTION", "AI_ANALYZING", "VERDICT_READY"] },
        }),
        Dispute.countDocuments({ status: "RESOLVED" }),
        Dispute.countDocuments({ status: "AWAITING_AI" }),
        Dispute.countDocuments({ status: "CHALLENGED" }),
        Dispute.find()
          .sort({ createdAt: -1 })
          .limit(5)
          .populate("contract", "title totalBudget")
          .populate("raisedBy", "name email role"),
        User.find()
          .sort({ createdAt: -1 })
          .limit(5)
          .select("name email role createdAt avatarUrl"),
      ]);

      const casesRequiringReview = escalated + challenged;

      res.json({
        success: true,
        data: {
          users: {
            total: totalUsers,
            clients: totalClients,
            freelancers: totalFreelancers,
          },
          contracts: {
            total: totalContracts,
            active: activeContracts,
          },
          disputes: {
            total: totalDisputes,
            escalated,
            openDisputes,
            resolved,
            awaitingAI,
            challenged,
            casesRequiringReview,
          },
          distribution: {
            ESCALATED: escalated,
            CHALLENGED: challenged,
            OPEN: openDisputes,
            RESOLVED: resolved,
            AWAITING_AI: awaitingAI,
          },
          recentDisputes,
          recentUsers,
          // Legacy properties for backwards compatibility
          totalDisputes,
          escalated,
          openDisputes,
          resolved,
          awaitingAI,
          challenged,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/admin/disputes — List all disputes (escalated first)
router.get(
  "/disputes",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const statusFilter = req.query.status as string | undefined;
      const where: any = statusFilter ? { status: statusFilter } : {};

      const disputes = await Dispute.find(where)
        .populate({
          path: "contract",
          populate: [{ path: "client" }, { path: "freelancer" }, { path: "escrowWallet" }],
        })
        .populate("raisedBy")
        .populate("evidence")
        .populate("verdict")
        .sort({ createdAt: -1 });

      // Sort: ESCALATED first, then by createdAt desc
      const sorted = disputes.sort((a, b) => {
        if (a.status === "ESCALATED" && b.status !== "ESCALATED") return -1;
        if (a.status !== "ESCALATED" && b.status === "ESCALATED") return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      res.json({ success: true, data: sorted });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/admin/disputes/:id — Get full dispute details for admin review
router.get(
  "/disputes/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dispute = await Dispute.findById(req.params.id)
        .populate({
          path: "contract",
          populate: [
            { path: "client" },
            { path: "freelancer" },
            { path: "milestones", options: { sort: { dueDate: 1 } } },
            { path: "escrowWallet" },
          ],
        })
        .populate("raisedBy")
        .populate({
          path: "evidence",
          populate: { path: "uploadedBy" },
          options: { sort: { createdAt: -1 } },
        })
        .populate("verdict");

      if (!dispute) {
        res.status(404).json({ success: false, error: "Dispute not found" });
        return;
      }

      res.json({ success: true, data: dispute });
    } catch (error) {
      next(error);
    }
  }
);

const resolveSchema = z.object({
  clientRefundPercent: z.number().min(0).max(100),
  freelancerReleasePercent: z.number().min(0).max(100),
  reasoning: z.string().min(10),
});

// POST /api/admin/disputes/:id/resolve — Admin manually resolves a dispute
router.post(
  "/disputes/:id/resolve",
  validate(resolveSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const adminUser = (req as any).dbUser;
      const { clientRefundPercent, freelancerReleasePercent, reasoning } = req.body;

      // Validate percentages sum to 100
      if (clientRefundPercent + freelancerReleasePercent !== 100) {
        res.status(400).json({
          success: false,
          error: "clientRefundPercent + freelancerReleasePercent must equal 100",
        });
        return;
      }

      const dispute: any = await Dispute.findById(req.params.id)
        .populate({
          path: "contract",
          populate: { path: "escrowWallet" },
        })
        .populate("verdict");

      if (!dispute) {
        res.status(404).json({ success: false, error: "Dispute not found" });
        return;
      }

      if (dispute.status === "RESOLVED") {
        res.status(400).json({ success: false, error: "Dispute is already resolved" });
        return;
      }

      const wallet = dispute.contract?.escrowWallet;
      if (!wallet) {
        res.status(400).json({ success: false, error: "No escrow wallet found" });
        return;
      }

      // Calculate amounts
      const freelancerAmount = (wallet.heldAmount * freelancerReleasePercent) / 100;
      const clientRefund = (wallet.heldAmount * clientRefundPercent) / 100;

      // Create or update the verdict (admin override)
      await Verdict.findOneAndUpdate(
        { disputeId: dispute._id },
        {
          $set: {
            disputeId: dispute._id,
            clientFaultPercent: clientRefundPercent,
            freelancerFaultPercent: freelancerReleasePercent,
            clientRefundPercent,
            freelancerReleasePercent,
            reasoning,
            contractAnalysis: "Resolved by platform administrator.",
            evidenceSummary: "Admin manual review.",
            confidenceScore: 1.0,
            escalatedToHuman: false,
            modelUsed: `admin:${adminUser.email}`,
            acceptedAt: new Date(),
          },
        },
        { upsert: true, new: true }
      );

      // Execute escrow split
      await EscrowWallet.findByIdAndUpdate(wallet._id || wallet.id, {
        $set: {
          heldAmount: 0,
          status: "FULLY_RELEASED",
        },
        $inc: {
          releasedToFreelancer: freelancerAmount,
          refundedToClient: clientRefund,
        },
      });

      // Credit user wallets
      if (dispute.contract?.freelancerId) {
        await User.findByIdAndUpdate(dispute.contract.freelancerId, {
          $inc: { walletBalance: freelancerAmount },
        });
      }

      if (dispute.contract?.clientId) {
        await User.findByIdAndUpdate(dispute.contract.clientId, {
          $inc: { walletBalance: clientRefund },
        });
      }

      // Update dispute + contract status
      await Dispute.findByIdAndUpdate(req.params.id, {
        $set: { status: "RESOLVED", resolvedAt: new Date() },
      });

      if (dispute.contractId) {
        await Contract.findByIdAndUpdate(dispute.contractId, {
          $set: { status: "COMPLETED" },
        });
      }

      // Emit realtime update
      const io = getIO();
      const disputeIdStr = (dispute._id || dispute.id).toString();
      io.to(`dispute:${disputeIdStr}`).emit("disputeStatusChange", {
        disputeId: disputeIdStr,
        status: "RESOLVED",
      });

      res.json({
        success: true,
        data: {
          freelancerAmount,
          clientRefund,
          message: "Dispute resolved by admin. Escrow funds distributed.",
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/admin/users — List all platform users (clients & freelancers)
router.get(
  "/users",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const roleFilter = req.query.role as string | undefined;

      const where: any = { role: { $ne: "ADMIN" } };
      if (roleFilter && ["CLIENT", "FREELANCER"].includes(roleFilter)) {
        where.role = roleFilter;
      }

      const users = await User.find(where).sort({ createdAt: -1 });
      const userIds = users.map((u) => u._id);

      const [clientContractCounts, freelancerContractCounts, disputeCounts] = await Promise.all([
        Contract.aggregate([
          { $match: { clientId: { $in: userIds } } },
          { $group: { _id: "$clientId", count: { $sum: 1 } } },
        ]),
        Contract.aggregate([
          { $match: { freelancerId: { $in: userIds } } },
          { $group: { _id: "$freelancerId", count: { $sum: 1 } } },
        ]),
        Dispute.aggregate([
          { $match: { raisedById: { $in: userIds } } },
          { $group: { _id: "$raisedById", count: { $sum: 1 } } },
        ]),
      ]);

      const ccMap = Object.fromEntries(clientContractCounts.map((c) => [c._id.toString(), c.count]));
      const fcMap = Object.fromEntries(freelancerContractCounts.map((c) => [c._id.toString(), c.count]));
      const dMap = Object.fromEntries(disputeCounts.map((c) => [c._id.toString(), c.count]));

      const formattedUsers = users.map((u) => {
        const uObj: any = u.toJSON();
        uObj._count = {
          clientContracts: ccMap[u._id.toString()] || 0,
          freelancerContracts: fcMap[u._id.toString()] || 0,
          raisedDisputes: dMap[u._id.toString()] || 0,
        };
        return uObj;
      });

      res.json({ success: true, data: formattedUsers });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/admin/disputes/:id/analyze — Admin triggers AI mediation
router.post(
  "/disputes/:id/analyze",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dispute: any = await Dispute.findById(req.params.id)
        .populate({
          path: "contract",
          populate: { path: "milestones" },
        })
        .populate("evidence");

      if (!dispute) {
        res.status(404).json({ success: false, error: "Dispute not found" });
        return;
      }

      if (!dispute.freelancerStatement) {
        res.status(400).json({
          success: false,
          error: "Both parties must submit statements before analysis",
        });
        return;
      }

      // Cannot analyze if already analyzing
      if (dispute.status === "AI_ANALYZING") {
        res.status(400).json({
          success: false,
          error: "AI analysis is already in progress",
        });
        return;
      }

      // Update status to analyzing
      await Dispute.findByIdAndUpdate(req.params.id, {
        $set: { status: "AI_ANALYZING" },
      });

      const io = getIO();
      const disputeIdStr = (dispute._id || dispute.id).toString();
      io.to(`dispute:${disputeIdStr}`).emit("disputeStatusChange", {
        disputeId: disputeIdStr,
        status: "AI_ANALYZING",
      });

      // Delete any existing verdict (re-analysis or seeded data)
      await Verdict.findOneAndDelete({ disputeId: dispute._id });

      // Build challenge context if re-analyzing after a challenge
      const challengeCtx = dispute.challengeCount > 0 && dispute.challengeReason
        ? { reason: dispute.challengeReason, count: dispute.challengeCount }
        : undefined;

      // Run AI mediation
      try {
        const runId = `ADMIN-RUN-${dispute._id}-${Date.now()}`;
        const graphResult = await executeTribunalGraph({
          disputeId: dispute._id.toString(),
          analysisRunId: runId,
          disputeVersion: dispute.version || 1,
        });

        const verdict = graphResult.finalVerdict;
        if (!verdict) {
          throw new Error("Tribunal graph did not yield a valid final verdict");
        }

        // Save verdict
        const savedVerdict = await Verdict.create({
          ...verdict,
          disputeId: dispute._id,
        });

        // Update dispute status
        const nextStatus = verdict.escalatedToHuman ? "ESCALATED" : "VERDICT_READY";
        await Dispute.findByIdAndUpdate(req.params.id, {
          $set: { status: nextStatus },
        });

        io.to(`dispute:${disputeIdStr}`).emit("disputeStatusChange", {
          disputeId: disputeIdStr,
          status: nextStatus,
        });

        res.json({ success: true, data: savedVerdict });
      } catch (mediationError: any) {
        console.error("AI Mediation Engine failed:", mediationError);

        // Fallback to ESCALATED status
        await Dispute.findByIdAndUpdate(req.params.id, {
          $set: { status: "ESCALATED" },
        });

        io.to(`dispute:${disputeIdStr}`).emit("disputeStatusChange", {
          disputeId: disputeIdStr,
          status: "ESCALATED",
        });

        res.status(500).json({
          success: false,
          error: "AI Mediation failed. The dispute has been escalated for human review.",
          details: mediationError.message,
        });
      }
    } catch (error) {
      next(error);
    }
  }
);

const regenerateVerdictSchema = z.object({
  reason: z.string().trim().min(3, "Reason must be at least 3 characters").max(500),
  includeLatestEvidence: z.boolean().default(true),
});

// POST /api/admin/disputes/:disputeId/regenerate-verdict — Trigger a new versioned AI tribunal run
router.post(
  "/disputes/:disputeId/regenerate-verdict",
  validate(regenerateVerdictSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const adminUser = (req as any).dbUser;
      const disputeId = req.params.disputeId as string;
      const { reason, includeLatestEvidence } = req.body;

      const result = await analysisQueue.enqueueAdminRegeneration({
        disputeId,
        adminUser,
        reason,
        includeLatestEvidence,
      });

      if (!result.queued) {
        res.status(result.statusCode || 400).json({
          success: false,
          error: result.reason || "Unable to regenerate verdict",
        });
        return;
      }

      res.status(202).json({
        success: true,
        data: {
          runId: result.runId,
          versionNumber: result.versionNumber,
          status: result.status || "PENDING",
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/admin/disputes/:disputeId/analysis-history — Retrieve all immutable analysis versions
router.get(
  "/disputes/:disputeId/analysis-history",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const disputeId = req.params.disputeId as string;
      const dispute = await Dispute.findById(disputeId).select("_id title status version");
      if (!dispute) {
        res.status(404).json({ success: false, error: "Dispute not found" });
        return;
      }

      const runs = await AnalysisRun.find({ disputeId: dispute._id })
        .populate("resultVerdictId")
        .sort({ versionNumber: -1, createdAt: -1 });

      // Include any legacy Verdict that was created without an AnalysisRun record
      const runVerdictIds = new Set(
        runs.map((r: any) => r.resultVerdictId?._id?.toString()).filter(Boolean)
      );
      const orphanVerdicts = await Verdict.find({
        disputeId: dispute._id,
        _id: { $nin: Array.from(runVerdictIds) },
      }).sort({ createdAt: -1 });

      const legacyEntries = orphanVerdicts.map((v: any, idx: number) => ({
        id: `legacy-${v._id}`,
        disputeId: dispute._id.toString(),
        analysisRunId: v.analysisRunId || `LEGACY-${v._id.toString().slice(-6)}`,
        versionNumber: v.versionNumber || idx + 1,
        status: "COMPLETED",
        triggerType: "LEGACY_ANALYSIS",
        triggeredBy: { name: "System Legacy", role: "SYSTEM" },
        regenerationReason: "Initial tribunal analysis",
        modelId: v.modelUsed || "Verdiqt Legacy Engine",
        graphVersion: "v1.0",
        rubricVersion: v.valuationResult?.calculationVersion || "v1.0",
        startedAt: v.createdAt,
        completedAt: v.createdAt,
        isSuperseded: Boolean(v.isSuperseded),
        resultVerdictId: v,
        evidenceSnapshot: [],
        finalRecommendation: {
          financialStatus: v.structuredReport?.financialRecommendation?.status || "PROVISIONAL",
          freelancerReleasePercent: v.freelancerReleasePercent,
          clientRefundPercent: v.clientRefundPercent,
          confidenceScore: v.confidenceScore,
          escalatedToHuman: v.escalatedToHuman,
          awardHash: v.awardHash,
        },
      }));

      res.json({
        success: true,
        data: [...runs, ...legacyEntries].sort((a: any, b: any) => (b.versionNumber || 0) - (a.versionNumber || 0)),
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/admin/verifications — List verification submissions
router.get(
  "/verifications",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const statusFilter = req.query.status as string | undefined;
      const query: any = { role: { $in: ["CLIENT", "FREELANCER"] } };

      if (statusFilter && ["UNVERIFIED", "PENDING", "VERIFIED", "REJECTED"].includes(statusFilter)) {
        query["verification.status"] = statusFilter;
      } else {
        query["verification.status"] = { $in: ["PENDING", "VERIFIED", "REJECTED"] };
      }

      const users = await User.find(query)
        .select("name email role avatarUrl company professionalTitle city country verification createdAt")
        .sort({ "verification.submittedAt": -1, createdAt: -1 });

      res.json({ success: true, data: users });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/admin/verifications/:id — Inspect single verification submission with authorized signed document URLs
router.get(
  "/verifications/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user: any = await User.findById(req.params.id).select(
        "name email role avatarUrl company professionalTitle city country verification createdAt"
      );

      if (!user) {
        res.status(404).json({ success: false, error: "User not found" });
        return;
      }

      const docs = (user.verification?.documents || []).map((doc: any) => {
        let signedUrl = doc.url;
        if (doc.publicId) {
          try {
            const isPdf = doc.fileName?.toLowerCase().endsWith(".pdf") || doc.url?.includes("/raw/");
            signedUrl = cloudinary.url(doc.publicId, {
              resource_type: isPdf ? "raw" : "image",
              type: "authenticated",
              sign_url: true,
              secure: true,
            });
          } catch {
            signedUrl = doc.url;
          }
        }
        return {
          type: doc.type,
          fileName: doc.fileName,
          uploadedAt: doc.uploadedAt,
          url: signedUrl,
        };
      });

      const data = user.toJSON();
      if (data.verification) {
        data.verification.documents = docs;
      }

      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/admin/verifications/:id/approve — Approve a user's profile verification
router.patch(
  "/verifications/:id/approve",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const adminUser = (req as any).dbUser;
      const targetUser: any = await User.findById(req.params.id);

      if (!targetUser) {
        res.status(404).json({ success: false, error: "User not found" });
        return;
      }

      const updated = await User.findByIdAndUpdate(
        req.params.id,
        {
          $set: {
            "verification.isVerified": true,
            "verification.status": "VERIFIED",
            "verification.reviewedAt": new Date(),
            "verification.reviewedBy": (adminUser._id || adminUser.id).toString(),
            "verification.rejectionReason": null,
          },
        },
        { new: true }
      );

      console.log(`[AdminVerification] APPROVED user=${req.params.id} by admin=${adminUser.email}`);

      createInAppNotification({
        recipientId: targetUser._id,
        type: "VERIFICATION_APPROVED",
        title: "Profile Verified on Verdiqt",
        message: "Your identity verification has been approved. Your verified badge is now active on your profile.",
        targetRoute: "/dashboard",
      }).catch(console.error);

      res.json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  }
);

const rejectVerificationSchema = z.object({
  reason: z.string().trim().min(5, "Please provide a clear rejection reason (at least 5 characters)").max(500),
});

// PATCH /api/admin/verifications/:id/reject — Reject a user's profile verification
router.patch(
  "/verifications/:id/reject",
  validate(rejectVerificationSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const adminUser = (req as any).dbUser;
      const { reason } = req.body;
      const targetUser: any = await User.findById(req.params.id);

      if (!targetUser) {
        res.status(404).json({ success: false, error: "User not found" });
        return;
      }

      const updated = await User.findByIdAndUpdate(
        req.params.id,
        {
          $set: {
            "verification.isVerified": false,
            "verification.status": "REJECTED",
            "verification.reviewedAt": new Date(),
            "verification.reviewedBy": (adminUser._id || adminUser.id).toString(),
            "verification.rejectionReason": reason,
          },
        },
        { new: true }
      );

      console.log(`[AdminVerification] REJECTED user=${req.params.id} by admin=${adminUser.email} reason="${reason}"`);

      createInAppNotification({
        recipientId: targetUser._id,
        type: "VERIFICATION_REJECTED",
        title: "Verification Update",
        message: `Your verification submission requires attention: ${reason}`,
        targetRoute: "/dashboard",
      }).catch(console.error);

      res.json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
