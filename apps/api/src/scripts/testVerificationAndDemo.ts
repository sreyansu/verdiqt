import "../env";
import { connectDB } from "../lib/db";
import { User } from "../models/User";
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
  console.log("  VERDIQT VERIFICATION & DEMO SEEDING — TEST SUITE");
  console.log("========================================================\n");

  // 1. Check demo distribution in MongoDB
  const demoClients = await User.find({ isDemo: true, role: "CLIENT" });
  const demoFreelancers = await User.find({ isDemo: true, role: "FREELANCER" });

  assert(demoClients.length === 8, "Demo Clients Count", `Found ${demoClients.length} demo clients (expected 8)`);
  assert(demoFreelancers.length === 18, "Demo Freelancers Count", `Found ${demoFreelancers.length} demo freelancers (expected 18)`);

  const clientVerified = demoClients.filter((u) => u.verification?.status === "VERIFIED" && u.verification?.isVerified).length;
  const clientPending = demoClients.filter((u) => u.verification?.status === "PENDING" && !u.verification?.isVerified).length;
  const clientUnverified = demoClients.filter((u) => u.verification?.status === "UNVERIFIED" && !u.verification?.isVerified).length;

  assert(
    clientVerified === 4 && clientPending === 1 && clientUnverified === 3,
    "Demo Client Verification Distribution",
    `Verified=${clientVerified}, Pending=${clientPending}, Unverified=${clientUnverified}`
  );

  const flVerified = demoFreelancers.filter((u) => u.verification?.status === "VERIFIED" && u.verification?.isVerified).length;
  const flPending = demoFreelancers.filter((u) => u.verification?.status === "PENDING" && !u.verification?.isVerified).length;
  const flUnverified = demoFreelancers.filter((u) => u.verification?.status === "UNVERIFIED" && !u.verification?.isVerified).length;

  assert(
    flVerified === 10 && flPending === 3 && flUnverified === 5,
    "Demo Freelancer Verification Distribution",
    `Verified=${flVerified}, Pending=${flPending}, Unverified=${flUnverified}`
  );

  // 2. Check marketplace Verified Only query
  const verifiedOnlyFreelancers = await User.find({
    role: "FREELANCER",
    isDiscoverable: { $ne: false },
    "verification.isVerified": true,
  });
  assert(
    verifiedOnlyFreelancers.length >= 10 && verifiedOnlyFreelancers.every((f) => f.verification?.isVerified === true),
    "Marketplace Verified-Only Query",
    `Returned ${verifiedOnlyFreelancers.length} verified freelancers`
  );

  // 3. Check non-admin guard
  let blocked403 = false;
  requireAdmin(
    { dbUser: { role: "FREELANCER" } } as any,
    { status: (c: number) => ({ json: () => { if (c === 403) blocked403 = true; } }) } as any,
    () => {}
  );
  assert(blocked403, "Non-Admin Verification Approval Blocked", "requireAdmin returned 403 for FREELANCER");

  // 4. Test verification state transitions on temporary user
  const suffix = Date.now();
  const tempUser = await User.create({
    clerkId: `temp-verif-${suffix}`,
    email: `temp-verif-${suffix}@verdiqt-demo.example.com`,
    name: "Temp Verif User",
    role: "FREELANCER",
  });

  try {
    assert(
      tempUser.verification?.status === "UNVERIFIED" && tempUser.toJSON().isVerified === false,
      "Default Unverified State",
      "New user starts UNVERIFIED with isVerified=false"
    );

    const pendingUser = await User.findByIdAndUpdate(
      tempUser._id,
      { $set: { "verification.status": "PENDING", "verification.isVerified": false } },
      { new: true }
    );
    assert(
      pendingUser?.toJSON().isVerified === false,
      "Pending User Receives No Badge",
      "isVerified remains false when status=PENDING"
    );

    const approvedUser = await User.findByIdAndUpdate(
      tempUser._id,
      { $set: { "verification.status": "VERIFIED", "verification.isVerified": true } },
      { new: true }
    );
    assert(
      approvedUser?.toJSON().isVerified === true,
      "Approved User Receives Badge",
      "isVerified becomes true when status=VERIFIED"
    );

    const rejectedUser = await User.findByIdAndUpdate(
      tempUser._id,
      { $set: { "verification.status": "REJECTED", "verification.isVerified": false, "verification.rejectionReason": "Blurry ID" } },
      { new: true }
    );
    assert(
      rejectedUser?.toJSON().isVerified === false,
      "Rejected User Receives No Badge",
      "isVerified becomes false when status=REJECTED"
    );
  } finally {
    await User.findByIdAndDelete(tempUser._id);
  }

  console.log("\n========================================================");
  const passed = results.filter((r) => r.passed).length;
  console.log(`  VERIFICATION & DEMO TEST SUMMARY: ${passed}/${results.length} TESTS PASSED`);
  console.log("========================================================\n");

  if (passed < results.length) process.exit(1);
  process.exit(0);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
