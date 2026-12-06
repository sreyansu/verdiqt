import mongoose, { Document, Schema, Model, Types } from "mongoose";

export interface IAnalysisRun extends Document {
  id: string;
  disputeId: Types.ObjectId;
  analysisRunId: string;
  versionNumber: number;
  disputeVersion: number;
  previousAnalysisId?: Types.ObjectId | null;
  threadId: string;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | "ESCALATED";
  triggerType: "AUTOMATIC_READINESS" | "ADMIN_REGENERATION" | "CHALLENGE_REANALYSIS";
  triggeredBy?: {
    userId?: string | null;
    name?: string | null;
    email?: string | null;
    role?: string | null;
  } | null;
  regenerationReason?: string | null;
  includeLatestEvidence: boolean;
  modelId: string;
  promptVersion: string;
  agentVersion: string;
  graphVersion: string;
  rubricVersion: string;
  legalCorpusVersion: string;
  readinessSnapshot?: {
    clientReady: boolean;
    freelancerReady: boolean;
    timestamp: Date;
  };
  evidenceIds?: string[];
  evidenceSnapshot?: Array<{
    id: string;
    fileName: string;
    sha256Hash?: string | null;
    fileUrl?: string;
    uploadedByRole?: string;
    isNewSincePrevious?: boolean;
  }>;
  graphCheckpoints?: Array<{
    node: string;
    timestamp: Date;
    durationMs?: number;
    error?: string | null;
  }>;
  resultVerdictId?: Types.ObjectId | null;
  finalRecommendation?: {
    financialStatus?: string;
    freelancerReleasePercent?: number | null;
    clientRefundPercent?: number | null;
    confidenceScore?: number;
    escalatedToHuman?: boolean;
    awardHash?: string | null;
  } | null;
  isSuperseded: boolean;
  supersededAt?: Date | null;
  startedAt: Date;
  completedAt?: Date | null;
  errorDetails?: string | null;
  retryCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const AnalysisRunSchema = new Schema<IAnalysisRun>(
  {
    disputeId: {
      type: Schema.Types.ObjectId,
      ref: "Dispute",
      required: true,
      index: true,
    },
    analysisRunId: { type: String, required: true, unique: true, index: true },
    versionNumber: { type: Number, required: true, default: 1 },
    disputeVersion: { type: Number, required: true, default: 1 },
    previousAnalysisId: {
      type: Schema.Types.ObjectId,
      ref: "AnalysisRun",
      default: null,
    },
    threadId: { type: String, required: true, unique: true, index: true },
    status: {
      type: String,
      enum: ["PENDING", "IN_PROGRESS", "COMPLETED", "FAILED", "ESCALATED"],
      default: "PENDING",
      index: true,
    },
    triggerType: {
      type: String,
      enum: ["AUTOMATIC_READINESS", "ADMIN_REGENERATION", "CHALLENGE_REANALYSIS"],
      default: "AUTOMATIC_READINESS",
    },
    triggeredBy: {
      userId: { type: String, default: null },
      name: { type: String, default: null },
      email: { type: String, default: null },
      role: { type: String, default: null },
    },
    regenerationReason: { type: String, default: null },
    includeLatestEvidence: { type: Boolean, default: true },
    modelId: { type: String, required: true },
    promptVersion: { type: String, default: "v2.0-qme" },
    agentVersion: { type: String, default: "v2.0-tribunal" },
    graphVersion: { type: String, default: "langgraph-dag-v2.1" },
    rubricVersion: { type: String, default: "v2.0-deterministic" },
    legalCorpusVersion: { type: String, default: "v2024-IN" },
    readinessSnapshot: {
      clientReady: { type: Boolean },
      freelancerReady: { type: Boolean },
      timestamp: { type: Date, default: Date.now },
    },
    evidenceIds: [{ type: String }],
    evidenceSnapshot: [
      {
        id: { type: String },
        fileName: { type: String },
        sha256Hash: { type: String, default: null },
        fileUrl: { type: String },
        uploadedByRole: { type: String },
        isNewSincePrevious: { type: Boolean, default: false },
      },
    ],
    graphCheckpoints: [
      {
        node: { type: String, required: true },
        timestamp: { type: Date, default: Date.now },
        durationMs: { type: Number },
        error: { type: String, default: null },
      },
    ],
    resultVerdictId: {
      type: Schema.Types.ObjectId,
      ref: "Verdict",
      default: null,
    },
    finalRecommendation: {
      financialStatus: { type: String },
      freelancerReleasePercent: { type: Number, default: null },
      clientRefundPercent: { type: Number, default: null },
      confidenceScore: { type: Number },
      escalatedToHuman: { type: Boolean },
      awardHash: { type: String, default: null },
    },
    isSuperseded: { type: Boolean, default: false },
    supersededAt: { type: Date, default: null },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
    errorDetails: { type: String, default: null },
    retryCount: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: any) => {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform: (_doc, ret: any) => {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const AnalysisRun: Model<IAnalysisRun> =
  mongoose.models.AnalysisRun || mongoose.model<IAnalysisRun>("AnalysisRun", AnalysisRunSchema);

export default AnalysisRun;

