"use client";

import { useState, useEffect, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  RefreshCw,
  History,
  GitCompare,
  Eye,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  X,
  ShieldAlert,
} from "lucide-react";
import { format } from "date-fns";
import { useAuthenticatedApi } from "@/lib/useAuthenticatedApi";
import VerdictPanel from "./VerdictPanel";

interface AdminRegenerateAndHistoryProps {
  dispute: any;
  onDisputeRefresh: () => void;
}

const PRESET_REASONS = [
  "New evidence submitted",
  "Previous analysis contained errors",
  "Tribunal reasoning needs reassessment",
  "Administrative correction",
  "Other",
];

export default function AdminRegenerateAndHistory({
  dispute,
  onDisputeRefresh,
}: AdminRegenerateAndHistoryProps) {
  const api = useAuthenticatedApi();
  const [history, setHistory] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  // Regenerate modal state
  const [showModal, setShowModal] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<string>("New evidence submitted");
  const [customReason, setCustomReason] = useState<string>("New evidence submitted");
  const [includeLatestEvidence, setIncludeLatestEvidence] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [regenSuccess, setRegenSuccess] = useState<string | null>(null);
  const [regenError, setRegenError] = useState<string | null>(null);

  // View specific version modal
  const [viewingRun, setViewingRun] = useState<any | null>(null);

  // Compare two versions
  const [showCompare, setShowCompare] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState<string>("");
  const [compareRightId, setCompareRightId] = useState<string>("");

  const fetchHistory = useCallback(async () => {
    try {
      const { data } = await api.get(`/admin/disputes/${dispute.id}/analysis-history`);
      const list = data.data || [];
      setHistory(list);
      if (list.length >= 2) {
        setCompareLeftId(list[1].id || list[1].analysisRunId);
        setCompareRightId(list[0].id || list[0].analysisRunId);
      }
    } catch (err) {
      console.error("Failed to load analysis history:", err);
    } finally {
      setLoadingHistory(false);
    }
  }, [api, dispute.id]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const currentVersion =
    history[0]?.versionNumber || dispute.verdict?.versionNumber || (dispute.verdict ? 1 : 0);

  const hasActiveRun =
    dispute.status === "AI_ANALYZING" ||
    dispute.status === "AWAITING_AI" ||
    history.some((r) => r.status === "PENDING" || r.status === "IN_PROGRESS");

  const isResolvedOrAccepted =
    dispute.status === "RESOLVED" || Boolean(dispute.verdict?.acceptedAt);

  const canRegenerate = !hasActiveRun && !isResolvedOrAccepted && !regenerating;

  // Poll while a run is active
  useEffect(() => {
    if (!hasActiveRun) return;
    const timer = setInterval(() => {
      fetchHistory();
      onDisputeRefresh();
    }, 4000);
    return () => clearInterval(timer);
  }, [hasActiveRun, fetchHistory, onDisputeRefresh]);

  const handlePresetClick = (preset: string) => {
    setSelectedPreset(preset);
    if (preset !== "Other") {
      setCustomReason(preset);
    } else {
      setCustomReason("");
    }
  };

  const handleConfirmRegenerate = async () => {
    if (customReason.trim().length < 3) {
      setRegenError("Please provide a regeneration reason (at least 3 characters).");
      return;
    }

    setRegenerating(true);
    setRegenError(null);
    setRegenSuccess(null);

    try {
      const { data } = await api.post(`/admin/disputes/${dispute.id}/regenerate-verdict`, {
        reason: customReason.trim(),
        includeLatestEvidence,
      });

      setRegenSuccess(
        `Queued analysis version v${data.data?.versionNumber || currentVersion + 1} (Run ID: ${data.data?.runId}).`
      );
      setShowModal(false);
      await fetchHistory();
      onDisputeRefresh();
    } catch (err: any) {
      setRegenError(
        err.response?.data?.error || "Failed to trigger verdict regeneration."
      );
    } finally {
      setRegenerating(false);
    }
  };

  const leftRun = history.find((r) => (r.id || r.analysisRunId) === compareLeftId);
  const rightRun = history.find((r) => (r.id || r.analysisRunId) === compareRightId);

  return (
    <div className="space-y-6">
      {/* ─── Regenerate Action Bar ─────────────────────────────────────────── */}
      <Card className="glass-elevated p-5 rounded-xl border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-display font-semibold text-sm flex items-center gap-2 text-text-primary">
            <RefreshCw className={`w-4 h-4 text-accent-primary ${hasActiveRun ? "animate-spin" : ""}`} />
            AI Tribunal Versioning &amp; Regeneration
          </h3>
          <p className="text-xs text-text-secondary">
            Current Version: <strong className="text-text-primary">v{currentVersion || 0}</strong> •{" "}
            {isResolvedOrAccepted
              ? "Dispute is resolved/accepted; ordinary regeneration is locked."
              : hasActiveRun
              ? "Regeneration is currently running in the background."
              : "Trigger a fresh LangGraph analysis without overwriting prior versions."}
          </p>
        </div>

        <Button
          onClick={() => {
            setRegenError(null);
            setShowModal(true);
          }}
          disabled={!canRegenerate}
          className="bg-accent-primary hover:bg-accent-primary/90 text-white text-xs font-semibold shrink-0"
        >
          {hasActiveRun ? (
            <>
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              Analysis Active...
            </>
          ) : (
            <>
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Regenerate AI Verdict
            </>
          )}
        </Button>
      </Card>

      {regenSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{regenSuccess}</span>
        </div>
      )}

      {/* ─── Confirmation Modal ────────────────────────────────────────────── */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <Card className="glass-elevated w-full max-w-lg rounded-2xl border-border p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-text-primary">
                  Confirm AI Verdict Regeneration
                </h3>
                <p className="text-xs text-text-secondary mt-0.5">
                  A new immutable analysis version (v{currentVersion + 1}) will be created. Previous verdicts remain preserved in the audit history.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-text-secondary hover:text-text-primary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-bg-primary border border-border text-xs space-y-1.5">
              <div>
                <span className="text-text-secondary">Dispute:</span>{" "}
                <strong className="text-text-primary">{dispute.title}</strong>
              </div>
              <div className="flex items-center justify-between text-[11px] text-text-secondary">
                <span>ID: <span className="font-mono">{dispute.id}</span></span>
                <span>Current Version: <strong className="text-text-primary">v{currentVersion}</strong></span>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-text-secondary block">
                Reason for Regeneration
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_REASONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handlePresetClick(preset)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                      selectedPreset === preset
                        ? "bg-accent-primary text-white border-accent-primary"
                        : "bg-bg-elevated text-text-secondary border-border hover:text-text-primary"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="Enter reason for regenerating the AI verdict..."
                className="w-full h-20 bg-bg-elevated border border-border rounded-lg p-2.5 text-xs text-text-primary resize-none focus:border-accent-primary focus:outline-none mt-1"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-text-primary cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeLatestEvidence}
                onChange={(e) => setIncludeLatestEvidence(e.target.checked)}
                className="rounded border-border"
              />
              <span>Include latest eligible evidence files (distinguish newly added evidence)</span>
            </label>

            {regenError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span>{regenError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowModal(false)}
                disabled={regenerating}
                className="text-xs text-text-secondary"
              >
                Cancel
              </Button>
              <Button
                onClick={handleConfirmRegenerate}
                disabled={regenerating || customReason.trim().length < 3}
                className="bg-accent-primary hover:bg-accent-primary/90 text-white text-xs font-semibold"
              >
                {regenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    Starting Run...
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                    Confirm &amp; Regenerate
                  </>
                )}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* ─── Analysis History Section ──────────────────────────────────────── */}
      <Card className="glass-elevated p-6 rounded-xl border-border space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-display font-semibold flex items-center gap-2 text-text-primary">
            <History className="w-4 h-4 text-accent-primary" />
            Analysis History ({history.length})
          </h3>

          {history.length >= 2 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowCompare(!showCompare)}
              className="text-xs border-border"
            >
              <GitCompare className="w-3.5 h-3.5 mr-1.5" />
              {showCompare ? "Hide Comparison" : "Compare Versions"}
            </Button>
          )}
        </div>

        {loadingHistory ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="w-5 h-5 animate-spin text-accent-primary" />
          </div>
        ) : history.length === 0 ? (
          <p className="text-xs text-text-secondary">No analysis runs recorded yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-bg-primary">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-bg-elevated/60 text-text-secondary border-b border-border font-medium">
                  <th className="py-2.5 px-3">Version</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Initiated By</th>
                  <th className="py-2.5 px-3">Reason</th>
                  <th className="py-2.5 px-3">Model / Graph</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Confidence &amp; Escalation</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {history.map((run: any, idx: number) => {
                  const isCurrent = idx === 0 && !run.isSuperseded;
                  const verdictObj = run.resultVerdictId;
                  const conf = run.finalRecommendation?.confidenceScore ?? verdictObj?.confidenceScore;
                  const escalated = run.finalRecommendation?.escalatedToHuman ?? verdictObj?.escalatedToHuman;

                  return (
                    <tr key={run.id || run.analysisRunId} className="hover:bg-bg-elevated/30">
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-text-primary">
                            v{run.versionNumber || 1}
                          </span>
                          {run.isSuperseded ? (
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-bg-elevated text-text-secondary border border-border">
                              Superseded
                            </span>
                          ) : isCurrent ? (
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 font-semibold">
                              Current
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-text-secondary whitespace-nowrap font-mono text-[11px]">
                        {run.startedAt ? format(new Date(run.startedAt), "dd MMM, HH:mm") : "N/A"}
                      </td>
                      <td className="py-3 px-3 text-text-primary">
                        {run.triggeredBy?.name || "System"}
                      </td>
                      <td className="py-3 px-3 text-text-secondary max-w-[180px] truncate" title={run.regenerationReason || ""}>
                        {run.regenerationReason || "Initial analysis"}
                      </td>
                      <td className="py-3 px-3 text-text-secondary font-mono text-[11px]">
                        <div>{run.modelId}</div>
                        <div className="text-[10px] text-text-secondary/80">{run.graphVersion || "v2.1"}</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <Badge className="text-[10px] bg-bg-elevated text-text-primary border border-border">
                          {run.status}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="text-[11px]">
                          {conf !== undefined ? `${Math.round(conf * 100)}%` : "—"}
                        </div>
                        {escalated && (
                          <span className="text-[10px] text-amber-400 font-medium">
                            Human Review
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        {verdictObj ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setViewingRun(run)}
                            className="text-xs text-accent-primary hover:bg-accent-primary/10"
                          >
                            <Eye className="w-3.5 h-3.5 mr-1" />
                            View
                          </Button>
                        ) : (
                          <span className="text-[11px] text-text-secondary">Pending</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ─── Compare Two Versions Panel ──────────────────────────────────── */}
        {showCompare && history.length >= 2 && (
          <div className="p-4 rounded-xl bg-bg-primary border border-border space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-text-primary">Compare:</span>
              <select
                value={compareLeftId}
                onChange={(e) => setCompareLeftId(e.target.value)}
                className="bg-bg-elevated border border-border rounded-lg px-2.5 py-1.5 text-xs text-text-primary"
              >
                {history.map((r) => (
                  <option key={r.id || r.analysisRunId} value={r.id || r.analysisRunId}>
                    v{r.versionNumber} ({r.status})
                  </option>
                ))}
              </select>
              <span className="text-text-secondary">vs.</span>
              <select
                value={compareRightId}
                onChange={(e) => setCompareRightId(e.target.value)}
                className="bg-bg-elevated border border-border rounded-lg px-2.5 py-1.5 text-xs text-text-primary"
              >
                {history.map((r) => (
                  <option key={r.id || r.analysisRunId} value={r.id || r.analysisRunId}>
                    v{r.versionNumber} ({r.status})
                  </option>
                ))}
              </select>
            </div>

            {leftRun && rightRun && (
              <div className="grid md:grid-cols-2 gap-4 text-xs">
                {[leftRun, rightRun].map((r, idx) => {
                  const v = r.resultVerdictId;
                  const sr = v?.structuredReport;
                  const newFiles = (r.evidenceSnapshot || []).filter((e: any) => e.isNewSincePrevious);
                  return (
                    <div key={idx} className="p-3.5 rounded-lg bg-bg-elevated/50 border border-border space-y-2">
                      <div className="flex items-center justify-between font-semibold text-text-primary">
                        <span>Version v{r.versionNumber}</span>
                        <span className="text-[11px] font-mono text-text-secondary">{r.modelId}</span>
                      </div>
                      <div className="text-[11px] text-text-secondary">
                        <strong>Evidence files:</strong> {(r.evidenceSnapshot || []).length}
                        {newFiles.length > 0 && (
                          <span className="ml-1.5 text-emerald-400">({newFiles.length} new)</span>
                        )}
                      </div>
                      <div className="text-[11px] text-text-secondary">
                        <strong>Financial Status:</strong>{" "}
                        {sr?.financialRecommendation?.status || r.finalRecommendation?.financialStatus || "N/A"}
                      </div>
                      <div className="text-[11px] text-text-secondary">
                        <strong>Escalation:</strong>{" "}
                        {(r.finalRecommendation?.escalatedToHuman ?? v?.escalatedToHuman)
                          ? "Human Review Required"
                          : "Advisory Ready"}
                      </div>
                      <div className="text-[11px] text-text-primary leading-relaxed pt-1 border-t border-border/50">
                        {sr?.assessmentSummary || v?.reasoning || "Pending completion."}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* ─── View Historical Version Modal ─────────────────────────────────── */}
      {viewingRun && viewingRun.resultVerdictId && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm overflow-y-auto p-4 sm:p-8">
          <div className="max-w-5xl mx-auto space-y-4">
            <div className="flex items-center justify-between bg-bg-elevated p-4 rounded-xl border border-border">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-text-primary">
                <span>Viewing Analysis Version v{viewingRun.versionNumber}</span>
                {viewingRun.isSuperseded && (
                  <span className="px-2 py-0.5 rounded text-[11px] bg-amber-500/15 text-amber-400 border border-amber-500/30">
                    Superseded Recommendation
                  </span>
                )}
              </div>
              <Button variant="outline" size="sm" onClick={() => setViewingRun(null)} className="text-xs">
                <X className="w-4 h-4 mr-1" /> Close
              </Button>
            </div>

            <VerdictPanel
              verdict={viewingRun.resultVerdictId}
              contract={dispute.contract}
              dispute={dispute}
              onUpdate={() => {}}
              disputeStatus={dispute.status}
              disputeId={dispute.id}
              challengeCount={dispute.challengeCount || 0}
              readOnly={true}
            />
          </div>
        </div>
      )}
    </div>
  );
}
