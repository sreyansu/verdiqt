import "../env";
import mongoose from "mongoose";
import { connectDB } from "../lib/db";
import { Dispute, Contract, EscrowWallet, User, Verdict, AnalysisRun, Evidence, HumanReview } from "../models";
import { analysisQueue } from "../services/analysisQueue";
import { requireAdmin } from "../middleware/firebaseAuth";

interface TestResult {
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, name: string, details: string) {
  if (condition) {
    results.push({ name, passed: true, details });
    console.log(`  ✅ [PASS] ${name}: ${details}`);
  } else {
    results.push({ name, passed: false, details });
    console.error(`  ❌ [FAIL] ${name}: ${details}`);
  }
}

async function runTests() {
  await connectDB();
  console.log("\n========================================================");
  console.log("  VERDIQT ADMIN REGENERATE AI VERDICT — TEST SUITE");
  console.log("========================================================\n");

  const suffix = Date.now().toString();
  const createdIds: any = {};

  try {
    // Setup isolated synthetic records
    const client = await User.create({
      clerkId: `test-client-${suffix}`,
      email: `client-${suffix}@test.local`,
      name: "Test Client",
      role: "CLIENT",
    });
    const freelancer = await User.create({
      clerkId: `test-freelancer-${suffix}`,
      email: `freelancer-${suffix}@test.local`,
      name: "Test Freelancer",
      role: "FREELANCER",
    });
    const adminUser = await User.create({
      clerkId: `test-admin-${suffix}`,
      email: `admin-${suffix}@test.local`,
      name: "Test Admin",
      role: "ADMIN",
    });
    createdIds.users = [client._id, freelancer._id, adminUser._id];

    const contract = await Contract.create({
      title: "Regeneration Test Contract",
      description: "Test scope for verdict regeneration",
      totalAmount: 30000,
      currency: "INR",
      status: "DISPUTED",
      startDate: new Date(),
      endDate: new Date(Date.now() + 86400000),
      clientId: client._id,
      freelancerId: freelancer._id,
    });
    createdIds.contract = contract._id;

    const wallet = await EscrowWallet.create({
      contractId: contract._id,
      totalAmount: 30000,
      heldAmount: 30000,
      status: "FROZEN",
    });
    createdIds.wallet = wallet._id;

    const dispute = await Dispute.create({
      contractId: contract._id,
      raisedById: client._id,
      title: "Regeneration Test Dispute",
      clientStatement: "Deliverable requires verification.",
      freelancerStatement: "Prototype submitted.",
      status: "VERDICT_READY",
      clientReady: true,
      freelancerReady: true,
      version: 1,
    });
    createdIds.dispute = dispute._id;

    const ev1 = await Evidence.create({
      disputeId: dispute._id,
      uploadedById: freelancer._id,
      fileName: "prototype-v1.png",
      fileUrl: "https://example.com/prototype-v1.png",
      fileType: "image/png",
      sha256Hash: "hash1",
    });
    createdIds.evidence = [ev1._id];

    const v1Run = await AnalysisRun.create({
      disputeId: dispute._id,
      analysisRunId: `RUN-INIT-${suffix}`,
      versionNumber: 1,
      disputeVersion: 1,
      threadId: `THREAD-INIT-${suffix}`,
      status: "COMPLETED",
      triggerType: "AUTOMATIC_READINESS",
      modelId: "gemini-4-hydrogen",
      evidenceIds: [ev1._id.toString()],
      evidenceSnapshot: [{ id: ev1._id.toString(), fileName: ev1.fileName, sha256Hash: "hash1" }],
    });

    const v1Verdict = await Verdict.create({
      disputeId: dispute._id,
      clientFaultPercent: 0,
      freelancerFaultPercent: 0,
      clientRefundPercent: 0,
      freelancerReleasePercent: 0,
      reasoning: "Initial verdict v1",
      contractAnalysis: "Scope v1",
      evidenceSummary: "1 file",
      confidenceScore: 0.6,
      escalatedToHuman: true,
      modelUsed: "gemini-4-hydrogen",
      analysisRunId: v1Run.analysisRunId,
      versionNumber: 1,
    });
    await AnalysisRun.findByIdAndUpdate(v1Run._id, { resultVerdictId: v1Verdict._id });

    // 1. Test requireAdmin authorization guard
    let unauthorizedBlocked = false;
    requireAdmin(
      { dbUser: { role: "CLIENT" } } as any,
      {
        status: (code: number) => ({
          json: () => {
            if (code === 403) unauthorizedBlocked = true;
          },
        }),
      } as any,
      () => {}
    );
    assert(unauthorizedBlocked, "Unauthorized Non-Admin Blocked", "requireAdmin returned 403 for CLIENT role");

    // 2. Test Invalid Dispute ID
    const invalidRes = await analysisQueue.enqueueAdminRegeneration({
      disputeId: new mongoose.Types.ObjectId().toString(),
      adminUser,
      reason: "Test invalid id",
      includeLatestEvidence: true,
    });
    assert(!invalidRes.queued && invalidRes.statusCode === 404, "Invalid Dispute ID Rejected", "Returned 404 for unknown dispute");

    // 3. Test Resolved Dispute Restriction
    await Dispute.findByIdAndUpdate(dispute._id, { status: "RESOLVED" });
    const resolvedRes = await analysisQueue.enqueueAdminRegeneration({
      disputeId: dispute._id.toString(),
      adminUser,
      reason: "Attempt on resolved",
      includeLatestEvidence: true,
    });
    assert(!resolvedRes.queued && resolvedRes.statusCode === 400, "Resolved Dispute Restricted", resolvedRes.reason || "");
    await Dispute.findByIdAndUpdate(dispute._id, { status: "VERDICT_READY" });

    // 4. Test Human Review Protection
    const hr = await HumanReview.create({
      disputeId: dispute._id,
      requestedByRole: "ADMIN",
      requestReason: "Human review active",
      reviewType: "FULL",
      status: "IN_PROGRESS",
    });
    const hrRes = await analysisQueue.enqueueAdminRegeneration({
      disputeId: dispute._id.toString(),
      adminUser,
      reason: "Attempt during human review",
      includeLatestEvidence: true,
    });
    assert(!hrRes.queued && hrRes.statusCode === 409, "Human Review Protected", hrRes.reason || "");
    await HumanReview.findByIdAndDelete(hr._id);

    // 5. Add new evidence & Test Regeneration + Concurrent Request Guard + No Escrow Movement
    const ev2 = await Evidence.create({
      disputeId: dispute._id,
      uploadedById: freelancer._id,
      fileName: "source-code.zip",
      fileUrl: "https://example.com/source-code.zip",
      fileType: "application/zip",
      sha256Hash: "hash2",
    });
    createdIds.evidence.push(ev2._id);

    const regenRes = await analysisQueue.enqueueAdminRegeneration({
      disputeId: dispute._id.toString(),
      adminUser,
      reason: "New evidence submitted",
      includeLatestEvidence: true,
    });
    assert(
      regenRes.queued === true && regenRes.versionNumber === 2,
      "Regeneration Enqueued as Version 2",
      `Run ID: ${regenRes.runId}, version: v${regenRes.versionNumber}`
    );

    // Immediate concurrent request
    const concurrentRes = await analysisQueue.enqueueAdminRegeneration({
      disputeId: dispute._id.toString(),
      adminUser,
      reason: "Duplicate concurrent trigger",
      includeLatestEvidence: true,
    });
    assert(
      !concurrentRes.queued && concurrentRes.statusCode === 409,
      "Concurrent Duplicate Run Prevented",
      concurrentRes.reason || ""
    );

    // Verify new run snapshot recorded ev2 as new, and v1 run is still intact
    const v2Run = await AnalysisRun.findOne({ analysisRunId: regenRes.runId });
    const newEvEntry = v2Run?.evidenceSnapshot?.find((e) => e.id === ev2._id.toString());
    assert(
      Boolean(newEvEntry?.isNewSincePrevious) && v2Run?.previousAnalysisId?.toString() === v1Run._id.toString(),
      "New Evidence Snapshot & Previous Link Recorded",
      `ev2 marked isNewSincePrevious=true, previousAnalysisId=${v2Run?.previousAnalysisId}`
    );

    // Verify v1 verdict was NOT deleted
    const v1Check = await Verdict.findById(v1Verdict._id);
    assert(Boolean(v1Check), "Previous Analysis Preserved", "v1 Verdict document remains intact in database");

    // Verify EscrowWallet untouched
    const walletCheck = await EscrowWallet.findById(wallet._id);
    assert(walletCheck?.heldAmount === 30000, "No Automatic Escrow Movement", `Escrow remains ₹${walletCheck?.heldAmount}`);

    // Wait briefly so background worker finishes or cleanly exits before cleanup
    await new Promise((r) => setTimeout(r, 1500));
  } finally {
    // Cleanup synthetic test records
    if (createdIds.dispute) {
      await Verdict.deleteMany({ disputeId: createdIds.dispute });
      await AnalysisRun.deleteMany({ disputeId: createdIds.dispute });
      await Evidence.deleteMany({ disputeId: createdIds.dispute });
      await HumanReview.deleteMany({ disputeId: createdIds.dispute });
      await Dispute.findByIdAndDelete(createdIds.dispute);
    }
    if (createdIds.wallet) await EscrowWallet.findByIdAndDelete(createdIds.wallet);
    if (createdIds.contract) await Contract.findByIdAndDelete(createdIds.contract);
    if (createdIds.users) await User.deleteMany({ _id: { $in: createdIds.users } });
  }

  console.log("\n========================================================");
  const passed = results.filter((r) => r.passed).length;
  console.log(`  REGENERATION TEST SUMMARY: ${passed}/${results.length} TESTS PASSED`);
  console.log("========================================================\n");

  if (passed < results.length) {
    process.exit(1);
  }
  process.exit(0);
}

runTests().catch((err) => {
  console.error("Test suite error:", err);
  process.exit(1);
});
