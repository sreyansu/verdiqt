import "../env";
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import * as admin from "firebase-admin";
import { connectDB } from "../lib/db";
import { User, VerificationStatus } from "../models/User";
import { initFirebaseAdmin } from "../middleware/firebaseAuth";

interface DemoUserSeed {
  name: string;
  email: string;
  role: "CLIENT" | "FREELANCER";
  verificationStatus: VerificationStatus;
  city: string;
  state: string;
  country: string;
  bio: string;
  // Client fields
  company?: string;
  designation?: string;
  industry?: string;
  // Freelancer fields
  professionalTitle?: string;
  primaryCategory?: string;
  specialization?: string;
  skills?: string[];
  experienceLevel?: string;
  experienceYears?: number;
  hourlyRate?: number;
}

const DEMO_CLIENTS: DemoUserSeed[] = [
  // 4 Verified Clients
  {
    name: "Aarav Deshmukh",
    email: "aarav.deshmukh@verdiqt-demo.example.com",
    role: "CLIENT",
    verificationStatus: "VERIFIED",
    city: "Bengaluru",
    state: "Karnataka",
    country: "India",
    company: "KinetixFin Technologies",
    designation: "Startup Founder",
    industry: "FinTech",
    bio: "Building automated reconciliation and SME treasury tools in Bengaluru. Frequently hiring full-stack and security specialists.",
  },
  {
    name: "Meera Nair",
    email: "meera.nair@verdiqt-demo.example.com",
    role: "CLIENT",
    verificationStatus: "VERIFIED",
    city: "Kochi",
    state: "Kerala",
    country: "India",
    company: "SpiceRoute Naturals",
    designation: "E-Commerce Business Owner",
    industry: "D2C & Retail",
    bio: "Direct-to-consumer organic spice and wellness brand scaling our headless storefront and inventory dashboards.",
  },
  {
    name: "Rohan Kulkarni",
    email: "rohan.kulkarni@verdiqt-demo.example.com",
    role: "CLIENT",
    verificationStatus: "VERIFIED",
    city: "Pune",
    state: "Maharashtra",
    country: "India",
    company: "CloudPulse SaaS",
    designation: "SaaS Product Manager",
    industry: "B2B Software",
    bio: "Leading product delivery for an observability SaaS platform. Looking for React, Next.js, and DevOps contractors.",
  },
  {
    name: "Ananya Chatterjee",
    email: "ananya.chatterjee@verdiqt-demo.example.com",
    role: "CLIENT",
    verificationStatus: "VERIFIED",
    city: "Kolkata",
    state: "West Bengal",
    country: "India",
    company: "PrismCraft Digital",
    designation: "Marketing Agency Owner",
    industry: "Digital Marketing",
    bio: "Independent digital growth studio partnering with UI/UX designers, frontend developers, and technical writers.",
  },
  // 1 Pending Client
  {
    name: "Vikramaditya Joshi",
    email: "vikram.joshi@verdiqt-demo.example.com",
    role: "CLIENT",
    verificationStatus: "PENDING",
    city: "Jaipur",
    state: "Rajasthan",
    country: "India",
    company: "Joshi & Co. Advisory",
    designation: "Technology Consultant",
    industry: "IT Consulting",
    bio: "Advising mid-market logistics companies on ERP modernization and cloud migrations.",
  },
  // 3 Unverified Clients
  {
    name: "Neha Bansal",
    email: "neha.bansal@verdiqt-demo.example.com",
    role: "CLIENT",
    verificationStatus: "UNVERIFIED",
    city: "Gurugram",
    state: "Haryana",
    country: "India",
    company: "MedTrack Labs",
    designation: "Product Startup Representative",
    industry: "HealthTech",
    bio: "Coordinating mobile and backend sprints for a patient appointment and diagnostic reporting platform.",
  },
  {
    name: "Suresh Iyer",
    email: "suresh.iyer@verdiqt-demo.example.com",
    role: "CLIENT",
    verificationStatus: "UNVERIFIED",
    city: "Chennai",
    state: "Tamil Nadu",
    country: "India",
    company: "Iyer Precision Works",
    designation: "Small Business Owner",
    industry: "Manufacturing",
    bio: "Running a family-owned industrial components business expanding into B2B digital ordering.",
  },
  {
    name: "Kavita Reddy",
    email: "kavita.reddy@verdiqt-demo.example.com",
    role: "CLIENT",
    verificationStatus: "UNVERIFIED",
    city: "Hyderabad",
    state: "Telangana",
    country: "India",
    company: "Reddy Ventures",
    designation: "Independent Business Owner",
    industry: "EdTech & Media",
    bio: "Independent publisher and course creator commissioning interactive web tools and analytics dashboards.",
  },
];

const DEMO_FREELANCERS: DemoUserSeed[] = [
  // 10 Verified Freelancers
  {
    name: "Siddharth Verma",
    email: "siddharth.verma@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "VERIFIED",
    city: "Bengaluru",
    state: "Karnataka",
    country: "India",
    professionalTitle: "Senior Full-Stack Developer",
    primaryCategory: "Full-Stack Development",
    specialization: "TypeScript, Next.js & Node.js",
    skills: ["TypeScript", "Next.js", "Node.js", "PostgreSQL", "MongoDB"],
    experienceLevel: "Expert",
    experienceYears: 7,
    hourlyRate: 2800,
    bio: "Full-stack architect specializing in multi-tenant SaaS applications, payment integrations, and clean REST/GraphQL APIs.",
  },
  {
    name: "Priya Menon",
    email: "priya.menon@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "VERIFIED",
    city: "Kochi",
    state: "Kerala",
    country: "India",
    professionalTitle: "Frontend Developer",
    primaryCategory: "Frontend Development",
    specialization: "Accessible Design Systems & Web Apps",
    skills: ["React", "TypeScript", "Tailwind CSS", "HTML5", "Accessibility"],
    experienceLevel: "Experienced",
    experienceYears: 5,
    hourlyRate: 2100,
    bio: "Frontend engineer focused on responsive, accessible interfaces, Core Web Vitals optimization, and component libraries.",
  },
  {
    name: "Arjun Malhotra",
    email: "arjun.malhotra@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "VERIFIED",
    city: "Delhi",
    state: "Delhi",
    country: "India",
    professionalTitle: "Backend Developer",
    primaryCategory: "Backend Development",
    specialization: "Distributed Systems & High-Throughput APIs",
    skills: ["Node.js", "Go", "PostgreSQL", "Redis", "Docker"],
    experienceLevel: "Expert",
    experienceYears: 8,
    hourlyRate: 3000,
    bio: "Backend specialist building resilient microservices, webhook pipelines, and financial ledger systems.",
  },
  {
    name: "Divya Krishnan",
    email: "divya.krishnan@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "VERIFIED",
    city: "Chennai",
    state: "Tamil Nadu",
    country: "India",
    professionalTitle: "React Developer",
    primaryCategory: "Frontend Development",
    specialization: "Interactive Dashboards & Data Visualization",
    skills: ["React", "Redux", "TypeScript", "Recharts", "Jest"],
    experienceLevel: "Experienced",
    experienceYears: 5,
    hourlyRate: 2200,
    bio: "React specialist crafting complex analytics dashboards, real-time trading tables, and state-driven enterprise UIs.",
  },
  {
    name: "Kabir Sengupta",
    email: "kabir.sengupta@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "VERIFIED",
    city: "Kolkata",
    state: "West Bengal",
    country: "India",
    professionalTitle: "Next.js Developer",
    primaryCategory: "Full-Stack Development",
    specialization: "App Router, SSR & Edge Performance",
    skills: ["Next.js", "React", "Tailwind CSS", "Prisma", "Vercel"],
    experienceLevel: "Experienced",
    experienceYears: 4,
    hourlyRate: 2400,
    bio: "Next.js engineer delivering SEO-optimized storefronts, SaaS portals, and server-action workflows.",
  },
  {
    name: "Ishaan Tiwari",
    email: "ishaan.tiwari@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "VERIFIED",
    city: "Pune",
    state: "Maharashtra",
    country: "India",
    professionalTitle: "Node.js Developer",
    primaryCategory: "Backend Development",
    specialization: "Express, Socket.IO & Event-Driven Backends",
    skills: ["Node.js", "Express", "MongoDB", "Socket.IO", "TypeScript"],
    experienceLevel: "Experienced",
    experienceYears: 6,
    hourlyRate: 2300,
    bio: "Node.js engineer experienced in real-time collaboration backends, OAuth/Firebase auth, and MongoDB aggregations.",
  },
  {
    name: "Riya Kapoor",
    email: "riya.kapoor@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "VERIFIED",
    city: "Mumbai",
    state: "Maharashtra",
    country: "India",
    professionalTitle: "UI/UX Designer",
    primaryCategory: "UI/UX Design",
    specialization: "B2B SaaS & FinTech Product Flows",
    skills: ["Figma", "UI/UX Design", "Design Systems", "Prototyping", "User Research"],
    experienceLevel: "Expert",
    experienceYears: 6,
    hourlyRate: 2500,
    bio: "Product-focused UI/UX designer creating intuitive onboarding flows, wireframes, and developer-ready Figma systems.",
  },
  {
    name: "Pranav Kulkarni",
    email: "pranav.kulkarni@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "VERIFIED",
    city: "Bengaluru",
    state: "Karnataka",
    country: "India",
    professionalTitle: "AI/ML Engineer",
    primaryCategory: "AI & Machine Learning",
    specialization: "LLM Workflows, RAG & Evaluation Pipelines",
    skills: ["Python", "LangGraph", "PyTorch", "FastAPI", "RAG"],
    experienceLevel: "Expert",
    experienceYears: 6,
    hourlyRate: 3500,
    bio: "Applied AI engineer building structured LLM agents, document extraction pipelines, and deterministic evaluation harnesses.",
  },
  {
    name: "Tanvi Deshpande",
    email: "tanvi.deshpande@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "VERIFIED",
    city: "Hyderabad",
    state: "Telangana",
    country: "India",
    professionalTitle: "DevOps Engineer",
    primaryCategory: "Cloud & DevOps",
    specialization: "CI/CD, Kubernetes & Infrastructure as Code",
    skills: ["DevOps", "Kubernetes", "Terraform", "AWS", "GitHub Actions"],
    experienceLevel: "Expert",
    experienceYears: 7,
    hourlyRate: 2900,
    bio: "DevOps specialist automating zero-downtime deployments, container security, and observability stacks.",
  },
  {
    name: "Aditya Rao",
    email: "aditya.rao@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "VERIFIED",
    city: "Bengaluru",
    state: "Karnataka",
    country: "India",
    professionalTitle: "Cybersecurity Consultant",
    primaryCategory: "Cloud & DevOps",
    specialization: "AppSec Audits & OWASP Compliance",
    skills: ["Cybersecurity", "Penetration Testing", "OWASP", "OAuth2", "Cloud Security"],
    experienceLevel: "Expert",
    experienceYears: 9,
    hourlyRate: 3800,
    bio: "Application security consultant conducting threat modeling, API penetration tests, and compliance readiness reviews.",
  },
  // 3 Pending Freelancers
  {
    name: "Sneha Bhatia",
    email: "sneha.bhatia@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "PENDING",
    city: "Chandigarh",
    state: "Punjab",
    country: "India",
    professionalTitle: "Graphic Designer",
    primaryCategory: "UI/UX Design",
    specialization: "Brand Identity & Marketing Assets",
    skills: ["Graphic Design", "Illustrator", "Photoshop", "Branding", "Figma"],
    experienceLevel: "Intermediate",
    experienceYears: 4,
    hourlyRate: 1600,
    bio: "Visual and brand designer crafting pitch decks, product illustrations, and social campaign kits.",
  },
  {
    name: "Nikhil Sharma",
    email: "nikhil.sharma@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "PENDING",
    city: "Noida",
    state: "Uttar Pradesh",
    country: "India",
    professionalTitle: "Mobile Application Developer",
    primaryCategory: "Mobile App Development",
    specialization: "React Native & Flutter Cross-Platform Apps",
    skills: ["React Native", "Flutter", "TypeScript", "Firebase", "iOS"],
    experienceLevel: "Experienced",
    experienceYears: 5,
    hourlyRate: 2400,
    bio: "Mobile engineer shipping production Android and iOS apps with offline sync and biometric authentication.",
  },
  {
    name: "Pooja Hegde",
    email: "pooja.hegde@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "PENDING",
    city: "Mangaluru",
    state: "Karnataka",
    country: "India",
    professionalTitle: "Data Analyst",
    primaryCategory: "AI & Machine Learning",
    specialization: "SQL, BI Dashboards & Cohort Analytics",
    skills: ["SQL", "Python", "Power BI", "Tableau", "Pandas"],
    experienceLevel: "Intermediate",
    experienceYears: 3,
    hourlyRate: 1800,
    bio: "Data analyst turning raw transactional datasets into executive KPIs, churn models, and automated reports.",
  },
  // 5 Unverified Freelancers
  {
    name: "Manish Tiwari",
    email: "manish.tiwari@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "UNVERIFIED",
    city: "Indore",
    state: "Madhya Pradesh",
    country: "India",
    professionalTitle: "Cloud Engineer",
    primaryCategory: "Cloud & DevOps",
    specialization: "AWS & GCP Serverless Architectures",
    skills: ["AWS", "GCP", "Lambda", "Docker", "CloudFormation"],
    experienceLevel: "Experienced",
    experienceYears: 5,
    hourlyRate: 2600,
    bio: "Cloud infrastructure engineer designing cost-effective serverless backends and multi-region storage pipelines.",
  },
  {
    name: "Shruti Patel",
    email: "shruti.patel@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "UNVERIFIED",
    city: "Ahmedabad",
    state: "Gujarat",
    country: "India",
    professionalTitle: "QA Engineer",
    primaryCategory: "Full-Stack Development",
    specialization: "Playwright E2E & API Test Automation",
    skills: ["Playwright", "Cypress", "TypeScript", "Postman", "QA Automation"],
    experienceLevel: "Intermediate",
    experienceYears: 4,
    hourlyRate: 1700,
    bio: "Quality assurance engineer building automated end-to-end regression suites and CI test gates.",
  },
  {
    name: "Raghavendra Prasad",
    email: "raghav.prasad@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "UNVERIFIED",
    city: "Visakhapatnam",
    state: "Andhra Pradesh",
    country: "India",
    professionalTitle: "Technical Writer",
    primaryCategory: "Full-Stack Development",
    specialization: "API Docs, SDK Guides & Architecture RFCs",
    skills: ["Technical Writing", "OpenAPI", "Markdown", "Docs-as-Code", "Developer Relations"],
    experienceLevel: "Experienced",
    experienceYears: 5,
    hourlyRate: 1900,
    bio: "Technical writer translating complex developer APIs and distributed workflows into clear documentation.",
  },
  {
    name: "Deepak Choudhary",
    email: "deepak.choudhary@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "UNVERIFIED",
    city: "Jaipur",
    state: "Rajasthan",
    country: "India",
    professionalTitle: "Database Engineer",
    primaryCategory: "Backend Development",
    specialization: "MongoDB & PostgreSQL Query Optimization",
    skills: ["MongoDB", "PostgreSQL", "Indexing", "Data Modeling", "Migration"],
    experienceLevel: "Experienced",
    experienceYears: 6,
    hourlyRate: 2500,
    bio: "Database architect specializing in schema design, zero-downtime migrations, and query performance tuning.",
  },
  {
    name: "Anjali Deshmukh",
    email: "anjali.deshmukh@verdiqt-demo.example.com",
    role: "FREELANCER",
    verificationStatus: "UNVERIFIED",
    city: "Nagpur",
    state: "Maharashtra",
    country: "India",
    professionalTitle: "Product Designer",
    primaryCategory: "UI/UX Design",
    specialization: "End-to-End SaaS & Marketplace UX",
    skills: ["Product Design", "Figma", "Wireframing", "UX Strategy", "Design Systems"],
    experienceLevel: "Intermediate",
    experienceYears: 4,
    hourlyRate: 2100,
    bio: "Product designer partnering with early-stage founders from discovery interviews to polished handoff specs.",
  },
];

function generateSecurePassword(): string {
  // 16+ chars with upper, lower, digit, and symbol
  const random = crypto.randomBytes(12).toString("base64url");
  return `Vq!${random}9#`;
}

async function seedDemoUsers() {
  const isResetMode = process.argv.includes("--reset");

  // Production Safeguard
  if (process.env.NODE_ENV === "production") {
    console.error("❌ REFUSING TO RUN: NODE_ENV is set to 'production'. Demo seeding is blocked in production.");
    process.exit(1);
  }
  if (process.env.ALLOW_DEMO_SEED !== "true") {
    console.error("❌ REFUSING TO RUN: Set ALLOW_DEMO_SEED=true in your environment to authorize demo seeding.");
    process.exit(1);
  }

  initFirebaseAdmin();
  await connectDB();

  console.log(`\n🌱 Starting Verdiqt Demo User Seeding (resetMode=${isResetMode})...\n`);

  if (isResetMode) {
    console.log("🔄 Reset mode enabled: cleaning up existing demo users (isDemo: true)...");
    const existingDemoUsers = await User.find({ isDemo: true }).select("clerkId email");
    for (const u of existingDemoUsers) {
      if (u.clerkId) {
        try {
          await admin.auth().deleteUser(u.clerkId);
        } catch {
          // Ignore if already removed from Firebase
        }
      }
    }
    const deleted = await User.deleteMany({ isDemo: true });
    console.log(`   Removed ${deleted.deletedCount} existing demo MongoDB user(s).\n`);
  }

  const allSeeds = [...DEMO_CLIENTS, ...DEMO_FREELANCERS];
  const credentialsLog: Array<{
    name: string;
    role: string;
    email: string;
    password: string;
    verificationStatus: string;
  }> = [];

  let createdCount = 0;
  let syncedCount = 0;
  let failedCount = 0;

  for (const seed of allSeeds) {
    try {
      let firebaseUid: string;
      let passwordDisplay = "(existing account — password preserved)";

      try {
        const existingFb = await admin.auth().getUserByEmail(seed.email);
        firebaseUid = existingFb.uid;
      } catch (fbErr: any) {
        if (fbErr?.code === "auth/user-not-found") {
          const password = generateSecurePassword();
          const createdFb = await admin.auth().createUser({
            email: seed.email,
            password,
            displayName: seed.name,
            emailVerified: true,
          });
          firebaseUid = createdFb.uid;
          passwordDisplay = password;
          createdCount++;
        } else {
          throw fbErr;
        }
      }

      const existingMongo = await User.findOne({ email: seed.email.toLowerCase() });
      const isVerified = seed.verificationStatus === "VERIFIED";
      const verificationObj = {
        isVerified,
        status: seed.verificationStatus,
        fullName: seed.name,
        documentType: seed.verificationStatus === "UNVERIFIED" ? null : "GOVERNMENT_ID",
        submittedAt: seed.verificationStatus === "UNVERIFIED" ? null : new Date(),
        reviewedAt: isVerified ? new Date() : null,
        reviewedBy: isVerified ? "DEMO_SEED_ADMIN" : null,
        rejectionReason: null,
        documents: [],
      };

      if (!existingMongo) {
        await User.create({
          clerkId: firebaseUid,
          email: seed.email.toLowerCase(),
          name: seed.name,
          displayName: seed.name,
          role: seed.role,
          walletBalance: seed.role === "CLIENT" ? 50000 : 12000,
          company: seed.company || null,
          designation: seed.designation || null,
          city: seed.city,
          state: seed.state,
          country: seed.country,
          bio: seed.bio,
          isDiscoverable: true,
          professionalTitle: seed.professionalTitle || null,
          primaryCategory: seed.primaryCategory || null,
          specialization: seed.specialization || null,
          skills: seed.skills || [],
          experienceLevel: seed.experienceLevel || null,
          experienceYears: seed.experienceYears || 0,
          availability: "Available",
          workPreferences:
            seed.role === "FREELANCER"
              ? {
                  availability: "Available",
                  preferredEngagement: "Both",
                  minimumBudget: seed.hourlyRate ? seed.hourlyRate * 10 : 15000,
                }
              : undefined,
          organization:
            seed.role === "CLIENT"
              ? {
                  companyName: seed.company,
                  industry: seed.industry,
                  userDesignation: seed.designation,
                  businessLocation: `${seed.city}, ${seed.country}`,
                }
              : undefined,
          accountType: seed.role === "CLIENT" ? "ORGANIZATION" : "INDIVIDUAL",
          verification: verificationObj,
          isDemo: true,
        });
        console.log(`  ✅ [CREATED] ${seed.role.padEnd(10)} | ${seed.verificationStatus.padEnd(10)} | ${seed.name} (${seed.email})`);
      } else {
        // Idempotent sync: ensure Firebase UID & demo verification state are synchronized without overwriting manual profile edits
        await User.findByIdAndUpdate(existingMongo._id, {
          $set: {
            clerkId: firebaseUid,
            isDemo: true,
          },
        });
        syncedCount++;
        console.log(`  🔁 [SYNCED]  ${seed.role.padEnd(10)} | ${existingMongo.verification?.status?.padEnd(10) || "UNVERIFIED"} | ${seed.name} (${seed.email})`);
      }

      credentialsLog.push({
        name: seed.name,
        role: seed.role,
        email: seed.email,
        password: passwordDisplay,
        verificationStatus: seed.verificationStatus,
      });
    } catch (err: any) {
      failedCount++;
      console.error(`  ❌ [FAILED] ${seed.email}:`, err?.message || err);
    }
  }

  // Write private demo-credentials.local.md at repository root (preserve existing passwords on idempotent syncs)
  const repoRoot = path.resolve(__dirname, "../../../../");
  const outPath = path.join(repoRoot, "demo-credentials.local.md");

  if (createdCount > 0 || !fs.existsSync(outPath)) {
    const mdLines = [
      "# Verdiqt Private Demo Credentials (DO NOT COMMIT)",
      "",
      `Generated at: ${new Date().toISOString()}`,
      "",
      "| Role | Name | Email | Password | Verification State |",
      "| :--- | :--- | :--- | :--- | :--- |",
      ...credentialsLog.map(
        (c) => `| ${c.role} | ${c.name} | \`${c.email}\` | \`${c.password}\` | ${c.verificationStatus} |`
      ),
      "",
    ];
    fs.writeFileSync(outPath, mdLines.join("\n"), "utf-8");
  }

  console.log("\n========================================================");
  console.log(`  DEMO SEEDING COMPLETE`);
  console.log(`  Firebase Created: ${createdCount} | Existing Synced: ${syncedCount} | Failed: ${failedCount}`);
  console.log(`  Credentials saved privately to: ${outPath}`);
  console.log("========================================================\n");

  process.exit(failedCount > 0 ? 1 : 0);
}

seedDemoUsers().catch((err) => {
  console.error("Fatal seeding error:", err);
  process.exit(1);
});
