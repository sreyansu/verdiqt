"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Scale,
  Brain,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Clock,
  FileText,
  User,
  ArrowLeft,
  Loader2,
  ShieldAlert,
  Gavel,
  Send,
  Eye,
  Download,
  Fingerprint,
  FileCode,
  ExternalLink,
} from "lucide-react";
import { useAuthenticatedApi } from "@/lib/useAuthenticatedApi";
import { useDisputeRealtime } from "@/hooks/useRealtime";
import { useUserStore } from "@/store/userStore";
import { format } from "date-fns";
import ConfidenceMeter from "@/components/shared/ConfidenceMeter";
import VerdictPanel from "@/components/disputes/VerdictPanel";
import EvidenceUploader from "@/components/disputes/EvidenceUploader";
import VerifiedBadge from "@/components/shared/VerifiedBadge";

const stageConfig: Record<string, { icon: any; color: string; label: string }> = {
  OPEN: { icon: Clock, color: "text-accent-primary", label: "Open" },
  EVIDENCE_COLLECTION: { icon: Upload, color: "text-accent-secondary", label: "Evidence Collection" },
  AWAITING_AI: { icon: Send, color: "text-accent-primary", label: "Awaiting AI" },
  AI_ANALYZING: { icon: Brain, color: "text-accent-warning", label: "AI Analyzing" },
  VERDICT_READY: { icon: CheckCircle2, color: "text-accent-success", label: "Verdict Ready" },
  CHALLENGED: { icon: ShieldAlert, color: "text-accent-warning", label: "Challenged" },
  ESCALATED: { icon: AlertTriangle, color: "text-accent-danger", label: "Escalated" },
  RESOLVED: { icon: Scale, color: "text-text-secondary", label: "Resolved" },
};

const stages = ["OPEN", "EVIDENCE_COLLECTION", "AWAITING_AI", "AI_ANALYZING", "VERDICT_READY", "RESOLVED"];

export default function DisputeDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const api = useAuthenticatedApi();
  const { dbUser } = useUserStore();
  const [dispute, setDispute] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [respondText, setRespondText] = useState("");
  const [responding, setResponding] = useState(false);
  const [markingReady, setMarkingReady] = useState(false);

  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const fetchDispute = useCallback(async () => {
    try {
      const { data } = await api.get(`/disputes/${id}`);
      setDispute(data.data);
    } catch (error) {
      console.error("Failed to fetch dispute:", error);
    } finally {
      setLoading(false);
    }
  }, [api, id]);

  useEffect(() => {
    fetchDispute();
  }, [fetchDispute]);

  // Realtime status updates
  useDisputeRealtime(id as string, (newStatus) => {
    setDispute((prev: any) => (prev ? { ...prev, status: newStatus } : prev));
    if (["VERDICT_READY", "RESOLVED", "CHALLENGED", "ESCALATED", "AWAITING_AI", "AI_ANALYZING"].includes(newStatus)) {
      fetchDispute(); // Refetch to get updated data
    }
  });

  const handleRespond = async () => {
    setResponding(true);
    try {
      await api.patch(`/disputes/${id}/respond`, {
        statement: respondText,
      });
      await fetchDispute();
      setRespondText("");
    } catch (error) {
      console.error("Response failed:", error);
    } finally {
      setResponding(false);
    }
  };

  const handleMarkReady = async () => {
    setMarkingReady(true);
    try {
      await api.patch(`/disputes/${id}/ready`);
      await fetchDispute();
    } catch (error) {
      console.error("Failed to mark ready:", error);
    } finally {
      setMarkingReady(false);
    }
  };

  const handlePreviewEvidence = async (evidenceId: string, fileName: string) => {
    setPreviewingId(evidenceId);
    try {
      const res = await api.get(`/evidence/${evidenceId}/preview`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], {
        type: res.headers["content-type"] || "application/octet-stream",
      });
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, "_blank");
    } catch (err) {
      console.error("Preview failed:", err);
    } finally {
      setPreviewingId(null);
    }
  };

  const handleDownloadEvidence = async (evidenceId: string, fileName: string) => {
    setDownloadingId(evidenceId);
    try {
      const res = await api.get(`/evidence/${evidenceId}/download`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], {
        type: res.headers["content-type"] || "application/octet-stream",
      });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error("Download failed:", err);
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 text-accent-primary animate-spin" />
      </div>
    );
  }

  if (!dispute) {
    return (
      <Card className="glass-elevated p-12 rounded-xl border-border text-center">
        <p className="text-text-secondary">Dispute not found</p>
      </Card>
    );
  }

  const currentStageIndex = stages.indexOf(dispute.status);
  const isFreelancer = dispute.contract?.freelancerId === dbUser?.id;
  const isClient = dispute.contract?.clientId === dbUser?.id;
  
  const canRespond = dispute.status === "OPEN" && (
    (isClient && !dispute.clientStatement) ||
    (isFreelancer && !dispute.freelancerStatement)
  );
  const myReadyStatus = isClient ? dispute.clientReady : dispute.freelancerReady;
  const otherReadyStatus = isClient ? dispute.freelancerReady : dispute.clientReady;

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Back button */}
      <Button
        variant="ghost"
        className="text-text-secondary hover:text-text-primary"
        onClick={() => router.push("/disputes")}
      >
        <ArrowLeft className="w-4 h-4 mr-2" />
        Back to Disputes
      </Button>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl sm:text-2xl font-bold truncate">{dispute.title}</h1>
            <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-accent-primary/10 text-accent-primary border border-accent-primary/20">
              v{dispute.version || 1}
            </span>
          </div>
          <p className="text-text-secondary mt-1 text-sm sm:text-base truncate">
            Contract: {dispute.contract?.title}
          </p>
        </div>
        <Badge className={`flex-shrink-0 ${stageConfig[dispute.status]?.color || ""}`}>
          {stageConfig[dispute.status]?.label || dispute.status}
        </Badge>
      </div>

      {/* Stage Timeline */}
      <Card className="glass-elevated p-4 sm:p-6 rounded-xl border-border">
        <h3 className="font-display font-semibold mb-4">Dispute Progress</h3>
        <div className="overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0 pb-2">
          <div className="flex items-center gap-2 min-w-[500px]">
            {stages.map((stage, i) => {
              const isCompleted = i <= currentStageIndex;
              const isCurrent = stage === dispute.status;
              const config = stageConfig[stage];
              return (
                <div key={stage} className="flex items-center flex-1">
                  <div className="flex flex-col items-center flex-1">
                    <motion.div
                      initial={false}
                      animate={{
                        scale: isCurrent ? 1.2 : 1,
                        backgroundColor: isCompleted ? "var(--accent-primary)" : "var(--bg-elevated)",
                      }}
                      className={`w-8 h-8 rounded-full flex items-center justify-center border ${
                        isCompleted ? "border-accent-primary" : "border-border"
                      } ${isCurrent ? "animate-pulse-ring" : ""}`}
                    >
                      <config.icon className={`w-4 h-4 ${isCompleted ? "text-white" : "text-text-secondary"}`} />
                    </motion.div>
                    <span className={`text-xs mt-2 text-center whitespace-nowrap ${isCurrent ? "text-accent-primary font-medium" : "text-text-secondary"}`}>
                      {config.label}
                    </span>
                  </div>
                  {i < stages.length - 1 && (
                    <div
                      className={`h-0.5 flex-1 mx-1 rounded ${
                        i < currentStageIndex ? "bg-accent-primary" : "bg-border"
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Status Banners */}
      {dispute.status === "AI_ANALYZING" && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Card className="glass-elevated p-6 rounded-xl border-accent-warning/30 text-center">
            <Brain className="w-10 h-10 text-accent-warning mx-auto mb-3 animate-pulse" />
            <h3 className="font-display text-lg font-bold mb-1">AI Arbitration Tribunal Deliberating</h3>
            <p className="text-text-secondary text-sm max-w-lg mx-auto">
              The multi-agent tribunal pipeline is currently running. Digital forensic evidence is being audited, contractual obligations verified, and adversarial legal arguments synthesized.
            </p>
          </Card>
        </motion.div>
      )}

      {dispute.status === "CHALLENGED" && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Card className="glass-elevated p-6 rounded-xl border-accent-warning/30">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-6 h-6 text-accent-warning flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display font-semibold mb-1">Award Under Re-Deliberation</h3>
                <p className="text-text-secondary text-sm mb-2">
                  The previous arbitral award has been challenged. The tribunal pipeline is re-examining the dispute taking into account the formal legal challenge.
                </p>
                {dispute.challengeReason && (
                  <div className="p-3 bg-bg-primary rounded-lg border border-border mt-2">
                    <p className="text-xs text-text-secondary mb-1">Challenge Grounds:</p>
                    <p className="text-sm text-text-primary">&ldquo;{dispute.challengeReason}&rdquo;</p>
                  </div>
                )}
                <p className="text-xs text-text-secondary mt-2">
                  Challenges used: {dispute.challengeCount} / 2
                </p>
              </div>
            </div>
          </Card>
        </motion.div>
      )}

      {(dispute.status === "ESCALATED" || dispute.humanReviewRequested) && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Card className="glass-elevated p-6 rounded-xl border-accent-danger/40 bg-accent-danger/5">
            <div className="flex items-start gap-3">
              <Gavel className="w-6 h-6 text-accent-danger flex-shrink-0 mt-0.5" />
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-display font-bold text-accent-danger text-base">
                    Escalated to Independent Human Arbitral Review
                  </h3>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-accent-danger/20 text-accent-danger border border-accent-danger/30">
                    Settlement Frozen
                  </span>
                </div>
                <p className="text-text-secondary text-sm">
                  This dispute has been escalated for independent human arbitration. All automated settlement releases and escrow disbursements are frozen until the appointed human reviewer certifies a final decision.
                </p>
                <div className="flex flex-wrap items-center gap-4 text-xs text-text-secondary pt-1">
                  <span>Dispute Version: <strong className="text-text-primary">v{dispute.version || 1}</strong></span>
                  <span>Review Status: <strong className="text-accent-warning">PENDING HUMAN ASSIGNMENT</strong></span>
                </div>
              </div>
            </div>
          </Card>
        </motion.div>
      )}

      {/* Statements */}
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Client Statement Card */}
        <Card className="glass-elevated p-6 rounded-xl border-border">
          <div className="flex items-center gap-2 mb-3">
            <User className="w-4 h-4 text-accent-primary" />
            <h3 className="font-display font-semibold">Client&apos;s Statement</h3>
          </div>
          {dispute.clientStatement ? (
            <>
              <p className="text-text-secondary text-sm leading-relaxed">
                &ldquo;{dispute.clientStatement}&rdquo;
              </p>
              <p className="text-xs text-text-secondary mt-3">
                — {dispute.contract?.client?.name}{" "}
                <VerifiedBadge isVerified={dispute.contract?.client?.isVerified} size="sm" />
              </p>
            </>
          ) : canRespond && isClient ? (
            <div className="space-y-3">
              <textarea
                value={respondText}
                onChange={(e) => setRespondText(e.target.value)}
                placeholder="Write your response to this dispute..."
                className="w-full h-32 bg-bg-primary border border-border rounded-lg p-3 text-sm text-text-primary placeholder:text-text-secondary resize-none focus:border-accent-primary focus:outline-none"
              />
              <Button
                onClick={handleRespond}
                disabled={respondText.length < 20 || responding}
                className="bg-accent-primary hover:bg-accent-primary/90 text-white"
              >
                {responding ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Submit Statement
              </Button>
            </div>
          ) : (
            <p className="text-text-secondary text-sm italic">
              No statement submitted.
            </p>
          )}
        </Card>

        {/* Freelancer Statement Card */}
        <Card className="glass-elevated p-6 rounded-xl border-border">
          <div className="flex items-center gap-2 mb-3">
            <User className="w-4 h-4 text-accent-secondary" />
            <h3 className="font-display font-semibold">Freelancer&apos;s Statement</h3>
          </div>
          {dispute.freelancerStatement ? (
            <>
              <p className="text-text-secondary text-sm leading-relaxed">
                &ldquo;{dispute.freelancerStatement}&rdquo;
              </p>
              <p className="text-xs text-text-secondary mt-3">
                — {dispute.contract?.freelancer?.name}{" "}
                <VerifiedBadge isVerified={dispute.contract?.freelancer?.isVerified} size="sm" />
              </p>
            </>
          ) : canRespond && isFreelancer ? (
            <div className="space-y-3">
              <textarea
                value={respondText}
                onChange={(e) => setRespondText(e.target.value)}
                placeholder="Write your response to this dispute..."
                className="w-full h-32 bg-bg-primary border border-border rounded-lg p-3 text-sm text-text-primary placeholder:text-text-secondary resize-none focus:border-accent-primary focus:outline-none"
              />
              <Button
                onClick={handleRespond}
                disabled={respondText.length < 20 || responding}
                className="bg-accent-secondary hover:bg-accent-secondary/90 text-white"
              >
                {responding ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Submit Statement
              </Button>
            </div>
          ) : (
            <p className="text-text-secondary text-sm italic">
              No statement submitted.
            </p>
          )}
        </Card>
      </div>

      {/* Evidence */}
      <Card className="glass-elevated p-6 rounded-xl border-border">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display font-semibold flex items-center gap-2">
            <FileText className="w-4 h-4 text-accent-primary" />
            Digital Evidence &amp; Chain of Custody ({dispute.evidence?.length || 0})
          </h3>
          <span className="text-xs text-text-secondary">
            Section 63 BSA 2023 Compliant
          </span>
        </div>

        {dispute.evidence && dispute.evidence.length > 0 && (
          <div className="grid gap-3 mb-4">
            {dispute.evidence.map((ev: any) => {
              const evId = ev._id || ev.id;
              const hasSha256 = !!ev.sha256Hash;
              const category = ev.metadata?.category || "DOCUMENT";

              return (
                <div
                  key={evId}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-bg-primary rounded-lg border border-border"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <FileText className="w-4 h-4 text-text-secondary flex-shrink-0 mt-1" />
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-text-primary truncate max-w-xs sm:max-w-md">
                          {ev.fileName}
                        </p>
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-medium uppercase bg-bg-elevated border border-border text-text-secondary">
                          {category}
                        </span>
                      </div>
                      <p className="text-xs text-text-secondary">
                        by {ev.uploadedBy?.name || "Participant"} • {ev.fileType}
                      </p>
                      {hasSha256 && (
                        <div className="flex items-center gap-1 text-[11px] font-mono text-text-secondary">
                          <Fingerprint className="w-3 h-3 text-accent-primary flex-shrink-0" />
                          <span>SHA-256: {ev.sha256Hash.slice(0, 10)}...{ev.sha256Hash.slice(-8)}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    {/* Authenticated Preview */}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handlePreviewEvidence(evId, ev.fileName)}
                      disabled={previewingId === evId}
                      className="text-xs h-8 border-accent-primary/40 text-accent-primary hover:bg-accent-primary/10"
                    >
                      {previewingId === evId ? (
                        <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                      ) : (
                        <Eye className="w-3 h-3 mr-1" />
                      )}
                      Preview
                    </Button>

                    {/* Authenticated Download */}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDownloadEvidence(evId, ev.fileName)}
                      disabled={downloadingId === evId}
                      className="text-xs h-8 border-border text-text-secondary hover:text-text-primary"
                    >
                      {downloadingId === evId ? (
                        <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                      ) : (
                        <Download className="w-3 h-3 mr-1" />
                      )}
                      Download
                    </Button>

                    {/* Direct external link fallback */}
                    {ev.fileUrl && (
                      <a
                        href={ev.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg border border-border hover:bg-bg-elevated text-text-secondary hover:text-text-primary"
                        title="Direct Link"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {["OPEN", "EVIDENCE_COLLECTION"].includes(dispute.status) && (
          <EvidenceUploader disputeId={dispute.id} onUpload={fetchDispute} />
        )}
      </Card>

      {/* Ready for Review / Awaiting AI Section */}
      {dispute.freelancerStatement &&
        !dispute.verdict &&
        ["OPEN", "EVIDENCE_COLLECTION"].includes(dispute.status) && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <Card className="glass-elevated p-8 rounded-xl border-border">
            <div className="text-center mb-6">
              <Send className="w-10 h-10 text-accent-primary mx-auto mb-3" />
              <h3 className="font-display text-lg font-bold mb-2">
                Ready for AI Arbitration Tribunal?
              </h3>
              <p className="text-text-secondary text-sm max-w-lg mx-auto">
                Once both parties mark &ldquo;Ready for Review&rdquo;, the autonomous AI arbitration tribunal will immediately analyze the dispute, evaluate forensic evidence, and generate an arbitral settlement recommendation.
              </p>
            </div>

            {/* Readiness Status */}
            <div className="flex flex-col sm:flex-row justify-center gap-3 sm:gap-6 mb-6">
              <div className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${
                dispute.clientReady
                  ? "border-accent-success/30 bg-accent-success/10"
                  : "border-border bg-bg-primary"
              }`}>
                {dispute.clientReady ? (
                  <CheckCircle2 className="w-4 h-4 text-accent-success" />
                ) : (
                  <Clock className="w-4 h-4 text-text-secondary" />
                )}
                <span className={`text-sm font-medium ${
                  dispute.clientReady ? "text-accent-success" : "text-text-secondary"
                }`}>
                  Client {dispute.clientReady ? "Ready" : "Pending"}
                </span>
              </div>
              <div className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${
                dispute.freelancerReady
                  ? "border-accent-success/30 bg-accent-success/10"
                  : "border-border bg-bg-primary"
              }`}>
                {dispute.freelancerReady ? (
                  <CheckCircle2 className="w-4 h-4 text-accent-success" />
                ) : (
                  <Clock className="w-4 h-4 text-text-secondary" />
                )}
                <span className={`text-sm font-medium ${
                  dispute.freelancerReady ? "text-accent-success" : "text-text-secondary"
                }`}>
                  Freelancer {dispute.freelancerReady ? "Ready" : "Pending"}
                </span>
              </div>
            </div>

            {/* Action Button */}
            {(isClient || isFreelancer) && !myReadyStatus && (
              <div className="text-center">
                <Button
                  onClick={handleMarkReady}
                  disabled={markingReady}
                  className="bg-accent-primary hover:bg-accent-primary/90"
                >
                  {markingReady ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 mr-2" />
                  )}
                  Mark Ready for Review
                </Button>
                <p className="text-xs text-text-secondary mt-2">
                  Make sure you&apos;ve uploaded all your evidence before marking ready. Adding new evidence later will automatically reopen readiness verification.
                </p>
              </div>
            )}

            {myReadyStatus && !otherReadyStatus && (
              <div className="text-center">
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent-success/10 border border-accent-success/20">
                  <CheckCircle2 className="w-4 h-4 text-accent-success" />
                  <span className="text-sm text-accent-success font-medium">
                    You&apos;re ready! Waiting for the other party...
                  </span>
                </div>
              </div>
            )}
          </Card>
        </motion.div>
      )}

      {/* AWAITING_AI Status Banner */}
      {dispute.status === "AWAITING_AI" && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Card className="glass-elevated p-6 rounded-xl border-accent-primary/30 text-center">
            <Send className="w-10 h-10 text-accent-primary mx-auto mb-3" />
            <h3 className="font-display text-lg font-bold mb-1">Autonomous AI Analysis Initiating</h3>
            <p className="text-text-secondary text-sm max-w-lg mx-auto">
              Both parties have certified readiness. The autonomous tribunal engine has queued this dispute for multi-agent deliberation and forensic evaluation.
            </p>
          </Card>
        </motion.div>
      )}

      {/* Verdict Panel */}
      {dispute.verdict && (
        <VerdictPanel
          verdict={dispute.verdict}
          contract={dispute.contract}
          dispute={dispute}
          onUpdate={fetchDispute}
          disputeStatus={dispute.status}
          disputeId={dispute.id}
          challengeCount={dispute.challengeCount || 0}
        />
      )}
    </div>
  );
}
