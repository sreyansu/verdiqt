import { z } from "zod";

export const CriterionStatusSchema = z.enum([
  "VERIFIED_MET",
  "PARTIALLY_MET_WITH_DEFECTS",
  "UNVERIFIED",
  "NOT_MET",
]);

export const CriterionAssessmentSchema = z.object({
  criterionId: z.string(),
  contractualObligationId: z.string(),
  milestoneId: z.string().optional(),
  description: z.string(),
  importance: z.enum(["MANDATORY", "OPTIONAL", "TECHNICAL_SPEC"]).optional(),
  contractualWeight: z.number().optional(),
  preAgreedWeight: z.number().optional(),
  status: CriterionStatusSchema,
  supportingEvidenceIds: z.array(z.string()),
  contradictingEvidenceIds: z.array(z.string()),
  evidenceIdsReferenced: z.array(z.string()).optional(),
  conciseExplanation: z.string().optional(),
  uncertaintyReason: z.string().optional(),
  defectSeverity: z.enum(["CRITICAL", "MAJOR", "MINOR", "NONE"]).optional(),
  evaluatorNotes: z.string().optional(),
  reasoning: z.string(),
  confidenceScore: z.number().optional(),
  reviewerRequired: z.boolean(),
  requiresHumanReview: z.boolean().optional(),
  rubricVersion: z.string(),
});

export const FinalTribunalReportDTOSchema = z.object({
  caseSummary: z.object({
    projectName: z.string(),
    disputeTitle: z.string(),
    clientName: z.string(),
    freelancerName: z.string(),
    disputedMilestoneTitle: z.string(),
    disputedMilestoneAmount: z.number(),
    disputedEscrowAmount: z.number(),
    currency: z.string(),
    evidenceCount: z.number(),
  }),
  reviewStatus: z.object({
    status: z.enum(["HUMAN_REVIEW_REQUIRED", "ADVISORY_READY", "PROVISIONAL", "RESOLVED"]),
    requiresHumanReview: z.boolean(),
    reason: z.string().nullable().optional(),
    confidenceScore: z.number(),
    confidenceLabel: z.string(),
  }),
  financialRecommendation: z.object({
    status: z.enum(["RECOMMENDED", "NO_FINANCIAL_RECOMMENDATION", "PROVISIONAL"]),
    isProvisional: z.boolean(),
    escrowAmount: z.number(),
    freelancerReleaseAmount: z.number().nullable(),
    clientRefundAmount: z.number().nullable(),
    freelancerReleasePercent: z.number().nullable(),
    clientRefundPercent: z.number().nullable(),
    summary: z.string(),
    rationale: z.string(),
  }),
  assessmentSummary: z.string(),
  verifiedFindings: z.array(
    z.object({
      id: z.string(),
      statement: z.string(),
      evidenceReferences: z.array(z.string()),
    })
  ),
  disputedFindings: z.array(
    z.object({
      id: z.string(),
      issue: z.string(),
      clientPosition: z.string().optional(),
      freelancerPosition: z.string().optional(),
      evidenceReferences: z.array(z.string()),
    })
  ),
  unresolvedFindings: z.array(
    z.object({
      id: z.string(),
      issue: z.string(),
      impact: z.string(),
      missingEvidence: z.array(z.string()),
    })
  ),
  criterionAssessments: z.array(CriterionAssessmentSchema),
  legalConsiderations: z.array(
    z.object({
      statute: z.string(),
      section: z.string(),
      relevance: z.string(),
      uncertaintyNote: z.string().optional(),
    })
  ),
  requiredActions: z.array(
    z.object({
      targetParty: z.enum(["CLIENT", "FREELANCER", "HUMAN_REVIEWER", "BOTH"]),
      action: z.string(),
      purpose: z.string(),
    })
  ),
  limitations: z.object({
    isAdvisory: z.boolean(),
    disclaimerText: z.string(),
    simulatedEscrowNote: z.string(),
    sha256IntegrityNote: z.string(),
  }),
  detailedAgentReports: z.object({
    contractAnalysis: z.string(),
    forensicAudit: z.string(),
    clientArguments: z.string(),
    freelancerArguments: z.string(),
    neutralFindings: z.string(),
    legalAssessment: z.string(),
    valuationMethodology: z.array(z.string()),
  }),
  auditMetadata: z.object({
    analysisRunId: z.string(),
    modelUsed: z.string(),
    rubricVersion: z.string(),
    promptVersion: z.string(),
    analyzedAt: z.string(),
    awardHash: z.string(),
    checkpoints: z.array(
      z.object({
        node: z.string(),
        durationMs: z.number(),
      })
    ),
  }),
});

export type FinalTribunalReportDTO = z.infer<typeof FinalTribunalReportDTOSchema>;
