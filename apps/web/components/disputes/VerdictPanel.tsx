"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  CheckCircle2,
  AlertTriangle,
  Scale,
  Loader2,
  ShieldAlert,
  Gavel,
  Download,
  ListChecks,
  HelpCircle,
  XCircle,
  Info,
  ChevronDown,
  Clock,
  FileText,
} from "lucide-react";
import { useAuthenticatedApi } from "@/lib/useAuthenticatedApi";
import { toCanvas } from "html-to-image";
import jsPDF from "jspdf";
import { ArbitrationAwardPdf } from "./ArbitrationAwardPdf";

interface VerdictPanelProps {
  verdict: any;
  contract: any;
  dispute?: any;
  onUpdate: () => void;
  disputeStatus: string;
  disputeId: string;
  challengeCount: number;
  readOnly?: boolean;
}

function normalizeVerdictReport(verdict: any, contract: any, dispute: any, disputeStatus: string) {
  const sr = verdict?.structuredReport;
  const valuation = verdict?.valuationResult || verdict?.quantumMeruitCalculation;
  const nonApprovedMilestone = contract?.milestones?.find((m: any) => m.status !== "APPROVED") || contract?.milestones?.[0];

  const escrowAmount =
    sr?.caseSummary?.disputedEscrowAmount ??
    valuation?.disputedEscrowAmount ??
    nonApprovedMilestone?.amount ??
    contract?.escrowWallet?.heldAmount ??
    contract?.totalAmount ??
    0;

  // Determine financial recommendation status safely
  const hasExplicitValidated =
    sr?.financialRecommendation?.status === "RECOMMENDED" ||
    valuation?.financialRecommendationStatus === "RECOMMENDED" ||
    valuation?.hasFinancialRecommendation === true;

  const isExplicitNoRec =
    sr?.financialRecommendation?.status === "NO_FINANCIAL_RECOMMENDATION" ||
    valuation?.financialRecommendationStatus === "NO_FINANCIAL_RECOMMENDATION" ||
    valuation?.hasFinancialRecommendation === false;

  const hasLegacySplit =
    !hasExplicitValidated &&
    !isExplicitNoRec &&
    ((verdict?.freelancerReleasePercent || 0) > 0 || (verdict?.clientRefundPercent || 0) > 0);

  const financialStatus: "RECOMMENDED" | "NO_FINANCIAL_RECOMMENDATION" | "PROVISIONAL" =
    hasExplicitValidated
      ? "RECOMMENDED"
      : isExplicitNoRec
      ? "NO_FINANCIAL_RECOMMENDATION"
      : hasLegacySplit
      ? "PROVISIONAL"
      : "NO_FINANCIAL_RECOMMENDATION";

  const freelancerPercent =
    financialStatus === "NO_FINANCIAL_RECOMMENDATION"
      ? null
      : sr?.financialRecommendation?.freelancerReleasePercent ?? verdict?.freelancerReleasePercent ?? 0;
  const clientPercent =
    financialStatus === "NO_FINANCIAL_RECOMMENDATION"
      ? null
      : sr?.financialRecommendation?.clientRefundPercent ?? verdict?.clientRefundPercent ?? 0;

  const freelancerAmount =
    freelancerPercent !== null
      ? sr?.financialRecommendation?.freelancerReleaseAmount ?? Math.round((escrowAmount * freelancerPercent) / 100)
      : null;
  const clientRefundAmount =
    clientPercent !== null
      ? sr?.financialRecommendation?.clientRefundAmount ?? Math.round((escrowAmount * clientPercent) / 100)
      : null;

  const caseSummary = {
    projectName: sr?.caseSummary?.projectName || contract?.title || "Contract Scope",
    disputeTitle: sr?.caseSummary?.disputeTitle || dispute?.title || "Milestone Dispute",
    clientName: sr?.caseSummary?.clientName || contract?.client?.name || "Client",
    freelancerName: sr?.caseSummary?.freelancerName || contract?.freelancer?.name || "Freelancer",
    disputedMilestoneTitle:
      sr?.caseSummary?.disputedMilestoneTitle || nonApprovedMilestone?.title || "Disputed Milestone",
    disputedMilestoneAmount:
      sr?.caseSummary?.disputedMilestoneAmount || nonApprovedMilestone?.amount || escrowAmount,
    disputedEscrowAmount: escrowAmount,
    currency: sr?.caseSummary?.currency || contract?.currency || "INR",
    evidenceCount: sr?.caseSummary?.evidenceCount ?? dispute?.evidence?.length ?? 0,
  };

  const requiresHumanReview =
    sr?.reviewStatus?.requiresHumanReview ?? Boolean(verdict?.escalatedToHuman);

  const reviewStatus = {
    status:
      disputeStatus === "RESOLVED"
        ? "RESOLVED"
        : sr?.reviewStatus?.status ||
          (requiresHumanReview ? "HUMAN_REVIEW_REQUIRED" : financialStatus === "PROVISIONAL" ? "PROVISIONAL" : "ADVISORY_READY"),
    requiresHumanReview,
    reason: sr?.reviewStatus?.reason || (verdict?.escalationReason !== "N/A" ? verdict?.escalationReason : null),
    confidenceScore: sr?.reviewStatus?.confidenceScore ?? verdict?.confidenceScore ?? 0.6,
    confidenceLabel: sr?.reviewStatus?.confidenceLabel || ((verdict?.confidenceScore ?? 0.6) >= 0.8 ? "High" : "Moderate"),
  };

  const financialRecommendation = {
    status: financialStatus,
    isProvisional: sr?.financialRecommendation?.isProvisional ?? (financialStatus !== "RECOMMENDED" || requiresHumanReview),
    escrowAmount,
    freelancerReleaseAmount: freelancerAmount,
    clientRefundAmount,
    freelancerReleasePercent: freelancerPercent,
    clientRefundPercent: clientPercent,
    summary:
      sr?.financialRecommendation?.summary ||
      sr?.recommendation?.conciseSummary ||
      (financialStatus === "NO_FINANCIAL_RECOMMENDATION"
        ? "No financial recommendation — additional evidence required"
        : financialStatus === "PROVISIONAL"
        ? `Provisional split of ₹${freelancerAmount?.toLocaleString("en-IN")} (${freelancerPercent}%) to freelancer and ₹${clientRefundAmount?.toLocaleString("en-IN")} (${clientPercent}%) to client — valuation basis requires validation.`
        : `Allocate ₹${freelancerAmount?.toLocaleString("en-IN")} (${freelancerPercent}%) to freelancer and refund ₹${clientRefundAmount?.toLocaleString("en-IN")} (${clientPercent}%) to client.`),
    rationale:
      sr?.financialRecommendation?.rationale ||
      sr?.recommendation?.justification ||
      verdict?.contractAnalysis ||
      "Assessment based on submitted contractual records and evidence.",
  };

  const cleanLegacyText = (text: string) =>
    text.replace(/\*\*/g, "").replace(/^\s*\*\s+/gm, "• ").trim();

  const assessmentSummary =
    sr?.assessmentSummary ||
    sr?.tribunalAssessment ||
    (verdict?.reasoning ? cleanLegacyText(verdict.reasoning) : "Assessment completed.");

  const verifiedFindings = sr?.verifiedFindings || sr?.whatWasEstablished || [];
  const disputedFindings = sr?.disputedFindings || [];
  const unresolvedFindings = sr?.unresolvedFindings || sr?.whatRemainsUncertain || [];
  const criterionAssessments = sr?.criterionAssessments || sr?.contractualRequirements || verdict?.criterionAssessments || [];
  const requiredActions = sr?.requiredActions || sr?.nextSteps || [];
  const legalConsiderations = sr?.legalConsiderations || [];

  const limitations = {
    isAdvisory: true,
    disclaimerText:
      sr?.limitations?.disclaimerText ||
      "This report is an AI-assisted advisory recommendation and is not a binding legal award unless formally accepted by both parties or confirmed by a designated human reviewer.",
    simulatedEscrowNote:
      sr?.limitations?.simulatedEscrowNote ||
      "All wallet and escrow operations in Verdiqt are simulated for academic demonstration.",
    sha256IntegrityNote:
      sr?.limitations?.sha256IntegrityNote ||
      "A SHA-256 hash confirms binary file consistency only; it does not prove the truth or operational functionality of the file contents.",
  };

  const detailedAgentReports = sr?.detailedAgentReports || {
    contractAnalysis: verdict?.contractAnalysis || "Contract scope evaluated against milestone requirements.",
    forensicAudit: verdict?.forensicAuditReport || "No detailed forensic audit recorded.",
    clientArguments: verdict?.clientAdvocateReport || "No client arguments recorded.",
    freelancerArguments: verdict?.freelancerDefenseReport || "No freelancer arguments recorded.",
    neutralFindings: verdict?.juryPanelReport || "No neutral fact summary recorded.",
    legalAssessment: verdict?.legalBasis || "No statutory context recorded.",
    valuationMethodology: valuation?.calculationBreakdown || (valuation?.formulaExplanation ? [valuation.formulaExplanation] : []),
  };

  const auditMetadata = sr?.auditMetadata || {
    analysisRunId: verdict?.analysisRunId || "RUN-LEGACY",
    modelUsed: verdict?.modelUsed || "Verdiqt Tribunal Engine",
    rubricVersion: "NS-QME-v2.1",
    promptVersion: "v2.0",
    analyzedAt: verdict?.createdAt || new Date().toISOString(),
    awardHash: verdict?.awardHash || "Not recorded",
    checkpoints: [],
  };

  return {
    caseSummary,
    reviewStatus,
    financialRecommendation,
    assessmentSummary,
    verifiedFindings,
    disputedFindings,
    unresolvedFindings,
    criterionAssessments,
    legalConsiderations,
    requiredActions,
    limitations,
    detailedAgentReports,
    auditMetadata,
  };
}

export default function VerdictPanel({
  verdict,
  contract,
  dispute,
  onUpdate,
  disputeStatus,
  disputeId,
  challengeCount,
  readOnly = false,
}: VerdictPanelProps) {
  const api = useAuthenticatedApi();
  const [openAccordion, setOpenAccordion] = useState<string | null>(null);

  const [accepting, setAccepting] = useState(false);
  const [showChallengeForm, setShowChallengeForm] = useState(false);
  const [challengeReason, setChallengeReason] = useState("");
  const [challenging, setChallenging] = useState(false);
  const [challengeError, setChallengeError] = useState<string | null>(null);

  const [showHumanReviewForm, setShowHumanReviewForm] = useState(false);
  const [humanReviewType, setHumanReviewType] = useState<"FULL" | "TECHNICAL" | "EVIDENCE" | "LEGAL">("FULL");
  const [humanReviewReason, setHumanReviewReason] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [humanReviewError, setHumanReviewError] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const report = normalizeVerdictReport(verdict, contract, dispute, disputeStatus);
  const canChallenge = !readOnly && disputeStatus === "VERDICT_READY" && !verdict.acceptedAt && challengeCount < 2;
  const challengesRemaining = 2 - challengeCount;
  const canAcceptFinancial =
    !readOnly &&
    !verdict.acceptedAt &&
    report.financialRecommendation.status === "RECOMMENDED" &&
    !report.reviewStatus.requiresHumanReview;

  const toggleAccordion = (key: string) => {
    setOpenAccordion((prev) => (prev === key ? null : key));
  };

  const handleAccept = async () => {
    setAccepting(true);
    try {
      await api.post(`/verdicts/${verdict.id}/accept`);
      onUpdate();
    } catch (error) {
      console.error("Failed to accept verdict:", error);
    } finally {
      setAccepting(false);
    }
  };

  const handleChallenge = async () => {
    if (challengeReason.length < 20) {
      setChallengeError("Challenge reason must be at least 20 characters.");
      return;
    }
    setChallenging(true);
    setChallengeError(null);
    try {
      await api.patch(`/disputes/${disputeId}/challenge`, { challengeReason });
      setChallengeReason("");
      setShowChallengeForm(false);
      onUpdate();
    } catch (error: any) {
      setChallengeError(error.response?.data?.error || "Failed to submit challenge");
    } finally {
      setChallenging(false);
    }
  };

  const handleRequestHumanReview = async () => {
    if (humanReviewReason.length < 20) {
      setHumanReviewError("Please provide at least 20 characters explaining why human review is needed.");
      return;
    }
    setSubmittingReview(true);
    setHumanReviewError(null);
    try {
      await api.post(`/disputes/${disputeId}/human-review`, {
        reviewType: humanReviewType,
        requestReason: humanReviewReason,
      });
      setHumanReviewReason("");
      setShowHumanReviewForm(false);
      onUpdate();
    } catch (error: any) {
      setHumanReviewError(error.response?.data?.error || "Failed to submit human review request");
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleDownloadAwardPdf = async () => {
    const element = document.getElementById("arbitration-award-pdf-template");
    if (!element) return;
    setDownloadingPdf(true);

    const originalStyles = {
      display: element.style.display,
      opacity: element.style.opacity,
      visibility: element.style.visibility,
      position: element.style.position,
      zIndex: element.style.zIndex,
      left: element.style.left,
      top: element.style.top,
    };

    try {
      element.style.display = "block";
      element.style.opacity = "1";
      element.style.visibility = "visible";
      element.style.position = "relative";
      element.style.zIndex = "1000";
      element.style.left = "0px";
      element.style.top = "0px";

      await new Promise(requestAnimationFrame);

      const canvas = await toCanvas(element, {
        backgroundColor: "#ffffff",
        pixelRatio: 2,
        fontEmbedCSS: "",
      });

      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const imgData = canvas.toDataURL("image/png");

      pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, pdfHeight);
      pdf.save(`verdiqt-tribunal-report-${disputeId.slice(-6)}.pdf`);
    } catch (error) {
      console.error("Failed to export PDF:", error);
    } finally {
      element.style.display = originalStyles.display;
      element.style.opacity = originalStyles.opacity;
      element.style.visibility = originalStyles.visibility;
      element.style.position = originalStyles.position;
      element.style.zIndex = originalStyles.zIndex;
      element.style.left = originalStyles.left;
      element.style.top = originalStyles.top;
      setDownloadingPdf(false);
    }
  };

  const getCriterionBadge = (status: string) => {
    switch (status) {
      case "VERIFIED_MET":
        return {
          label: "Verified Met",
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />,
          classes: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
        };
      case "PARTIALLY_MET_WITH_DEFECTS":
        return {
          label: "Partially Met",
          icon: <AlertTriangle className="w-3.5 h-3.5 text-blue-400" />,
          classes: "bg-blue-500/10 text-blue-400 border-blue-500/20",
        };
      case "UNVERIFIED":
        return {
          label: "Unverified",
          icon: <HelpCircle className="w-3.5 h-3.5 text-amber-400" />,
          classes: "bg-amber-500/10 text-amber-400 border-amber-500/20",
        };
      case "NOT_MET":
        return {
          label: "Not Met",
          icon: <XCircle className="w-3.5 h-3.5 text-rose-400" />,
          classes: "bg-rose-500/10 text-rose-400 border-rose-500/20",
        };
      default:
        return {
          label: status,
          icon: <Info className="w-3.5 h-3.5 text-text-secondary" />,
          classes: "bg-bg-elevated text-text-secondary border-border",
        };
    }
  };

  const reviewBadgeConfig: Record<string, { label: string; classes: string }> = {
    HUMAN_REVIEW_REQUIRED: {
      label: "Human Review Required",
      classes: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    },
    PROVISIONAL: {
      label: "Provisional — Unvalidated Basis",
      classes: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    },
    ADVISORY_READY: {
      label: "Advisory Recommendation Ready",
      classes: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    },
    RESOLVED: {
      label: "Resolved",
      classes: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    },
  };

  const currentReviewBadge = reviewBadgeConfig[report.reviewStatus.status] || reviewBadgeConfig.ADVISORY_READY;

  const accordionSections = [
    {
      id: "contract",
      title: "1. Contract analysis",
      content: <p className="text-xs text-text-secondary leading-relaxed">{report.detailedAgentReports.contractAnalysis}</p>,
    },
    {
      id: "forensics",
      title: "2. Evidence and forensic assessment",
      content: (
        <div className="space-y-2.5 text-xs">
          <p className="text-text-secondary leading-relaxed">{report.detailedAgentReports.forensicAudit}</p>
          <p className="text-[11px] text-text-secondary/90 bg-bg-elevated/70 p-2.5 rounded-lg border border-border/60">
            <strong>Integrity note:</strong> {report.limitations.sha256IntegrityNote}
          </p>
        </div>
      ),
    },
    {
      id: "client",
      title: "3. Client's arguments",
      content: <p className="text-xs text-text-secondary leading-relaxed">{report.detailedAgentReports.clientArguments}</p>,
    },
    {
      id: "freelancer",
      title: "4. Freelancer's arguments",
      content: <p className="text-xs text-text-secondary leading-relaxed">{report.detailedAgentReports.freelancerArguments}</p>,
    },
    {
      id: "neutral",
      title: "5. Neutral findings",
      content: (
        <p className="text-xs text-text-secondary leading-relaxed whitespace-pre-wrap">
          {report.detailedAgentReports.neutralFindings}
        </p>
      ),
    },
    {
      id: "legal",
      title: "6. Legal assessment",
      content: (
        <div className="space-y-2.5 text-xs">
          {report.legalConsiderations.length > 0 ? (
            <div className="space-y-2">
              {report.legalConsiderations.map((lc: any, i: number) => (
                <div key={i} className="p-2.5 rounded-lg bg-bg-elevated/50 border border-border/60">
                  <div className="font-semibold text-text-primary">
                    {lc.statute} ({lc.section})
                  </div>
                  <p className="text-text-secondary mt-0.5">{lc.relevance}</p>
                  {lc.uncertaintyNote && (
                    <p className="text-[11px] text-amber-400/90 mt-1">{lc.uncertaintyNote}</p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-text-secondary leading-relaxed whitespace-pre-wrap">
              {report.detailedAgentReports.legalAssessment}
            </p>
          )}
        </div>
      ),
    },
    {
      id: "nsqme",
      title: "7. NS-QME valuation methodology",
      content: (
        <div className="space-y-1.5 font-mono text-[11px] text-text-secondary">
          {report.detailedAgentReports.valuationMethodology.length > 0 ? (
            report.detailedAgentReports.valuationMethodology.map((line: string, i: number) => (
              <div key={i} className="p-2 rounded bg-bg-elevated/50 border border-border/50">
                {line}
              </div>
            ))
          ) : (
            <p className="font-sans text-xs">Deterministic rubric evaluation applied.</p>
          )}
        </div>
      ),
    },
    {
      id: "audit",
      title: "8. Technical audit information",
      content: (
        <div className="space-y-2 text-xs">
          <div className="grid sm:grid-cols-2 gap-2 text-[11px] text-text-secondary">
            <div>Run ID: <span className="font-mono text-text-primary">{report.auditMetadata.analysisRunId}</span></div>
            <div>Rubric: <span className="font-mono text-text-primary">{report.auditMetadata.rubricVersion}</span></div>
            <div>Model: <span className="font-mono text-text-primary">{report.auditMetadata.modelUsed}</span></div>
            <div>Confidence: <span className="font-mono text-text-primary">{Math.round(report.reviewStatus.confidenceScore * 100)}% ({report.reviewStatus.confidenceLabel})</span></div>
          </div>
          <div className="pt-1">
            <span className="text-[11px] text-text-secondary block mb-1">Canonical Award Hash (SHA-256):</span>
            <code className="block p-2 rounded bg-bg-elevated border border-border text-[11px] text-accent-primary break-all">
              {report.auditMetadata.awardHash}
            </code>
          </div>
        </div>
      ),
    },
  ];

  const analyzedDate = report.auditMetadata.analyzedAt
    ? format(new Date(report.auditMetadata.analyzedAt), "dd MMM yyyy, HH:mm")
    : "N/A";

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className="space-y-6"
    >
      <Card className="glass-elevated rounded-2xl border-border overflow-hidden shadow-xl">
        {/* ─── A. REPORT HEADER ───────────────────────────────────────────── */}
        <div className="px-6 py-5 border-b border-border bg-bg-elevated/60">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-widest text-accent-primary flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5" /> VERDIQT TRIBUNAL
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${currentReviewBadge.classes}`}>
                  {currentReviewBadge.label}
                </span>
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-text-primary">
                {report.caseSummary.projectName} — {report.caseSummary.disputeTitle}
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
                <span>Milestone: <strong className="text-text-primary">{report.caseSummary.disputedMilestoneTitle}</strong></span>
                <span>Parties: <strong className="text-text-primary">{report.caseSummary.clientName}</strong> vs. <strong className="text-text-primary">{report.caseSummary.freelancerName}</strong></span>
                <span>Evidence files: <strong className="text-text-primary">{report.caseSummary.evidenceCount}</strong></span>
              </div>
            </div>

            <div className="flex flex-col sm:items-end gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={handleDownloadAwardPdf}
                disabled={downloadingPdf}
                className="border-border hover:border-accent-primary/40 text-xs"
              >
                {downloadingPdf ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-1.5" />}
                Export Report PDF
              </Button>
              <div className="text-[11px] text-text-secondary font-mono">
                {analyzedDate} • {report.auditMetadata.rubricVersion}
              </div>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-8">
          {/* ─── B. FINANCIAL RECOMMENDATION ────────────────────────────────── */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                Financial Recommendation
              </h3>
              <span className="text-xs font-mono text-text-secondary">
                Disputed Escrow: <strong className="text-text-primary">₹{report.financialRecommendation.escrowAmount.toLocaleString("en-IN")}</strong>
              </span>
            </div>

            {report.financialRecommendation.status === "NO_FINANCIAL_RECOMMENDATION" ? (
              <div className="p-4 sm:p-5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-3.5">
                <ShieldAlert className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-amber-300">
                    No financial recommendation — additional evidence required
                  </p>
                  <p className="text-xs text-amber-200/90 leading-relaxed">
                    {report.financialRecommendation.rationale} Disputed escrow funds (₹{report.financialRecommendation.escrowAmount.toLocaleString("en-IN")}) remain held until verifiable evidence or human review resolves the unverified criteria.
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-4 sm:p-5 rounded-xl bg-bg-primary border border-border space-y-4">
                {report.financialRecommendation.status === "PROVISIONAL" && (
                  <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                    <span>
                      <strong>Provisional Advisory Split:</strong> This valuation basis has not yet been validated against runnable deliverable evidence and is subject to human review.
                    </span>
                  </div>
                )}

                <div className="grid sm:grid-cols-3 gap-4 text-sm">
                  <div className="p-3 rounded-lg bg-bg-elevated/60 border border-border/60">
                    <span className="text-[11px] text-text-secondary block">Freelancer Release</span>
                    <strong className="text-lg font-mono font-bold text-emerald-400">
                      ₹{(report.financialRecommendation.freelancerReleaseAmount ?? 0).toLocaleString("en-IN")}
                    </strong>
                    <span className="text-xs text-text-secondary ml-1.5">
                      ({report.financialRecommendation.freelancerReleasePercent}%)
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-bg-elevated/60 border border-border/60">
                    <span className="text-[11px] text-text-secondary block">Client Refund</span>
                    <strong className="text-lg font-mono font-bold text-rose-400">
                      ₹{(report.financialRecommendation.clientRefundAmount ?? 0).toLocaleString("en-IN")}
                    </strong>
                    <span className="text-xs text-text-secondary ml-1.5">
                      ({report.financialRecommendation.clientRefundPercent}%)
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-bg-elevated/60 border border-border/60">
                    <span className="text-[11px] text-text-secondary block">Status</span>
                    <strong className="text-xs font-semibold text-text-primary block mt-1">
                      {report.financialRecommendation.isProvisional ? "Provisional / Advisory" : "Advisory Settlement Split"}
                    </strong>
                  </div>
                </div>

                {/* Simple Proportional Visualization */}
                <div className="h-3 rounded-full overflow-hidden bg-bg-elevated flex border border-border/60">
                  <div
                    style={{ width: `${report.financialRecommendation.freelancerReleasePercent ?? 0}%` }}
                    className="h-full bg-emerald-500 transition-all duration-500"
                    title={`Freelancer: ${report.financialRecommendation.freelancerReleasePercent}%`}
                  />
                  <div
                    style={{ width: `${report.financialRecommendation.clientRefundPercent ?? 0}%` }}
                    className="h-full bg-rose-500 transition-all duration-500"
                    title={`Client: ${report.financialRecommendation.clientRefundPercent}%`}
                  />
                </div>
              </div>
            )}
          </section>

          {/* ─── C. TRIBUNAL'S ASSESSMENT ───────────────────────────────────── */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-accent-primary" /> Tribunal&apos;s Assessment
            </h3>
            <div className="p-4 sm:p-5 rounded-xl bg-bg-primary border border-border">
              <p className="text-sm text-text-primary leading-relaxed">
                {report.assessmentSummary}
              </p>
            </div>
          </section>

          {/* ─── D. KEY FINDINGS (Verified, Disputed, Unverified) ───────────── */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Key Findings
            </h3>
            <div className="grid lg:grid-cols-3 gap-4">
              {/* Verified */}
              <div className="p-4 rounded-xl bg-bg-primary border border-border space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" /> Verified
                </div>
                {report.verifiedFindings.length > 0 ? (
                  <ul className="space-y-2 text-xs">
                    {report.verifiedFindings.map((f: any, i: number) => (
                      <li key={f.id || i} className="text-text-primary leading-relaxed">
                        {f.statement}
                        {f.evidenceReferences?.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {f.evidenceReferences.map((ref: string, idx: number) => (
                              <span key={idx} className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                                {ref}
                              </span>
                            ))}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-text-secondary">Initial prototype submission acknowledged by both parties.</p>
                )}
              </div>

              {/* Disputed */}
              <div className="p-4 rounded-xl bg-bg-primary border border-border space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-400">
                  <AlertTriangle className="w-4 h-4" /> Disputed
                </div>
                {report.disputedFindings.length > 0 ? (
                  <ul className="space-y-2 text-xs">
                    {report.disputedFindings.map((d: any, i: number) => (
                      <li key={d.id || i} className="text-text-primary leading-relaxed">
                        <span className="font-medium">{d.issue}</span>
                        {d.evidenceReferences?.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {d.evidenceReferences.map((ref: string, idx: number) => (
                              <span key={idx} className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-blue-500/10 text-blue-300 border border-blue-500/20">
                                {ref}
                              </span>
                            ))}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-text-secondary">
                    Compliance of submitted prototype with milestone acceptance criteria is contested.
                  </p>
                )}
              </div>

              {/* Unverified */}
              <div className="p-4 rounded-xl bg-bg-primary border border-border space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                  <HelpCircle className="w-4 h-4" /> Unverified
                </div>
                {report.unresolvedFindings.length > 0 ? (
                  <ul className="space-y-2 text-xs">
                    {report.unresolvedFindings.map((u: any, i: number) => (
                      <li key={u.id || i} className="text-text-primary leading-relaxed">
                        <span>{u.issue}</span>
                        {u.missingEvidence?.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {u.missingEvidence.map((m: string, idx: number) => (
                              <span key={idx} className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-300 border border-amber-500/20">
                                Missing: {m}
                              </span>
                            ))}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-text-secondary">No unverified gaps recorded.</p>
                )}
              </div>
            </div>
          </section>

          {/* ─── E. CONTRACTUAL CRITERIA ASSESSMENT ─────────────────────────── */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary flex items-center gap-2">
                <ListChecks className="w-4 h-4 text-accent-primary" /> Contractual Criteria Assessment
              </h3>
              <span className="text-xs text-text-secondary">{report.criterionAssessments.length} criteria</span>
            </div>

            <div className="rounded-xl bg-bg-primary border border-border overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-bg-elevated/60 text-text-secondary border-b border-border font-medium">
                    <th className="py-2.5 px-4">Criterion</th>
                    <th className="py-2.5 px-3">Weight</th>
                    <th className="py-2.5 px-3">Assessment status</th>
                    <th className="py-2.5 px-3">Evidence references</th>
                    <th className="py-2.5 px-4">Short explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {report.criterionAssessments.map((ca: any, index: number) => {
                    const badge = getCriterionBadge(ca.status);
                    const refs = ca.supportingEvidenceIds || [];
                    return (
                      <tr key={ca.criterionId || index} className="hover:bg-bg-elevated/30 transition-colors">
                        <td className="py-3 px-4 font-medium text-text-primary align-top max-w-[220px]">
                          {ca.description}
                        </td>
                        <td className="py-3 px-3 font-mono text-text-secondary align-top whitespace-nowrap">
                          {ca.contractualWeight ? `${ca.contractualWeight}%` : "—"}
                        </td>
                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${badge.classes}`}>
                            {badge.icon}
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 align-top">
                          {refs.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {refs.map((eid: string) => (
                                <span key={eid} className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-bg-elevated text-text-secondary border border-border">
                                  #{eid.slice(-4)}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[11px] text-text-secondary">None</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-text-secondary align-top leading-relaxed">
                          {ca.conciseExplanation || ca.reasoning}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* ─── F. REQUIRED NEXT STEPS ─────────────────────────────────────── */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary flex items-center gap-2">
              <Clock className="w-4 h-4 text-accent-primary" /> Required Next Steps
            </h3>
            <div className="grid sm:grid-cols-3 gap-3.5">
              {report.requiredActions.map((step: any, idx: number) => (
                <div key={idx} className="p-4 rounded-xl bg-bg-primary border border-border space-y-1.5 text-xs">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-bg-elevated text-text-primary border border-border inline-block">
                    {step.targetParty}
                  </span>
                  <p className="text-text-primary font-medium leading-relaxed">{step.action}</p>
                  {step.purpose && <p className="text-[11px] text-text-secondary">{step.purpose}</p>}
                </div>
              ))}
            </div>
          </section>

          {/* ─── G. DETAILED ANALYSIS (8 Expandable Accordion Sections) ──────── */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Detailed Analysis
            </h3>
            <div className="rounded-xl border border-border divide-y divide-border overflow-hidden bg-bg-primary">
              {accordionSections.map((sec) => {
                const isOpen = openAccordion === sec.id;
                return (
                  <div key={sec.id}>
                    <button
                      type="button"
                      onClick={() => toggleAccordion(sec.id)}
                      aria-expanded={isOpen}
                      className="w-full flex items-center justify-between px-4 py-3 text-left text-xs font-semibold text-text-primary hover:bg-bg-elevated/50 transition-colors"
                    >
                      <span>{sec.title}</span>
                      <ChevronDown className={`w-4 h-4 text-text-secondary transition-transform ${isOpen ? "rotate-180" : ""}`} />
                    </button>
                    {isOpen && <div className="px-4 pb-4 pt-1">{sec.content}</div>}
                  </div>
                );
              })}
            </div>
          </section>

          {/* ─── ADVISORY LIMITATIONS ───────────────────────────────────────── */}
          <div className="p-3.5 rounded-xl bg-bg-elevated/40 border border-border text-[11px] text-text-secondary space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-text-primary">
              <Info className="w-3.5 h-3.5 text-accent-primary" /> Advisory Limitations
            </div>
            <p className="leading-relaxed">{report.limitations.disclaimerText}</p>
            <p className="text-[10px] text-text-secondary/80">{report.limitations.simulatedEscrowNote}</p>
          </div>

          {/* ─── PARTY ACTIONS (Only when interactive) ──────────────────────── */}
          {!readOnly && !verdict.acceptedAt && (
            <div className="pt-2 space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                {canAcceptFinancial && (
                  <Button
                    onClick={handleAccept}
                    disabled={accepting}
                    className="flex-1 bg-accent-success hover:bg-accent-success/90 text-white font-semibold"
                  >
                    {accepting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                    Accept Advisory Split
                  </Button>
                )}

                {canChallenge && (
                  <Button
                    onClick={() => {
                      setShowChallengeForm(!showChallengeForm);
                      setShowHumanReviewForm(false);
                    }}
                    variant="outline"
                    className="flex-1 border-amber-500/40 text-amber-400 hover:bg-amber-500/10 font-semibold"
                  >
                    <ShieldAlert className="w-4 h-4 mr-2" />
                    Challenge Findings ({challengesRemaining} left)
                  </Button>
                )}

                <Button
                  onClick={() => {
                    setShowHumanReviewForm(!showHumanReviewForm);
                    setShowChallengeForm(false);
                  }}
                  variant="outline"
                  className="flex-1 border-accent-primary/50 text-accent-primary hover:bg-accent-primary/10 font-semibold"
                >
                  <Gavel className="w-4 h-4 mr-2" />
                  Request Human Review
                </Button>
              </div>

              {showChallengeForm && (
                <div className="p-4 bg-bg-primary rounded-xl border border-amber-500/40 space-y-3">
                  <h4 className="text-sm font-semibold text-text-primary">Submit Objection to Findings</h4>
                  <textarea
                    value={challengeReason}
                    onChange={(e) => setChallengeReason(e.target.value)}
                    placeholder="Describe specific factual errors or evidence omissions (minimum 20 characters)..."
                    className="w-full h-24 bg-bg-elevated border border-border rounded-lg p-3 text-xs text-text-primary resize-none focus:border-amber-500 focus:outline-none"
                  />
                  {challengeError && <p className="text-xs text-rose-400">{challengeError}</p>}
                  <div className="flex gap-2">
                    <Button onClick={handleChallenge} disabled={challenging || challengeReason.length < 20} className="bg-amber-500 hover:bg-amber-600 text-white text-xs">
                      {challenging && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                      Submit Challenge
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setShowChallengeForm(false)} className="text-xs text-text-secondary">
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {showHumanReviewForm && (
                <div className="p-4 bg-bg-primary rounded-xl border border-accent-primary/40 space-y-4">
                  <h4 className="text-sm font-bold text-text-primary">Request Human Arbitral Review</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { id: "FULL", label: "Full Review" },
                      { id: "TECHNICAL", label: "Technical / Code" },
                      { id: "EVIDENCE", label: "Forensic Evidence" },
                      { id: "LEGAL", label: "Statutory Law" },
                    ].map((type) => (
                      <button
                        key={type.id}
                        type="button"
                        onClick={() => setHumanReviewType(type.id as any)}
                        className={`px-3 py-2 rounded-lg text-xs font-medium border text-center transition-all ${
                          humanReviewType === type.id
                            ? "bg-accent-primary text-white border-accent-primary"
                            : "bg-bg-elevated text-text-secondary border-border"
                        }`}
                      >
                        {type.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={humanReviewReason}
                    onChange={(e) => setHumanReviewReason(e.target.value)}
                    placeholder="Explain what requires independent human review (minimum 20 characters)..."
                    className="w-full h-24 bg-bg-elevated border border-border rounded-lg p-3 text-xs text-text-primary resize-none focus:border-accent-primary focus:outline-none"
                  />
                  {humanReviewError && <p className="text-xs text-rose-400">{humanReviewError}</p>}
                  <div className="flex gap-2">
                    <Button onClick={handleRequestHumanReview} disabled={submittingReview || humanReviewReason.length < 20} className="bg-accent-primary hover:bg-accent-primary/90 text-white text-xs">
                      {submittingReview && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                      Confirm Escalation
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setShowHumanReviewForm(false)} className="text-xs text-text-secondary">
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {verdict.acceptedAt && (
            <div className="flex items-center gap-2.5 p-3.5 bg-emerald-500/10 rounded-xl border border-emerald-500/25">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              <span className="text-xs text-emerald-300 font-medium">
                Recommendation accepted — simulated escrow settled.
              </span>
            </div>
          )}
        </div>
      </Card>

      {/* Hidden Printable PDF Template */}
      <ArbitrationAwardPdf
        dispute={dispute || { title: contract?.title, id: disputeId }}
        verdict={verdict}
        contract={contract}
      />
    </motion.div>
  );
}
