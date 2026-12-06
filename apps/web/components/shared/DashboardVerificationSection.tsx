"use client";

import { useState, useEffect, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ShieldCheck,
  Clock,
  AlertCircle,
  Upload,
  Loader2,
  X,
  FileText,
  CheckCircle2,
} from "lucide-react";
import { useAuthenticatedApi } from "@/lib/useAuthenticatedApi";
import { useUserStore } from "@/store/userStore";
import VerifiedBadge from "./VerifiedBadge";

export default function DashboardVerificationSection() {
  const api = useAuthenticatedApi();
  const { dbUser, setDbUser } = useUserStore();

  const [verification, setVerification] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [fullName, setFullName] = useState(dbUser?.name || "");
  const [documentType, setDocumentType] = useState("GOVERNMENT_ID");
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchVerification = useCallback(async () => {
    try {
      const { data } = await api.get("/verification/me");
      if (data.success) {
        setVerification(data.data);
        if (dbUser && Boolean(dbUser.isVerified) !== Boolean(data.data.isVerified)) {
          setDbUser({
            ...dbUser,
            isVerified: Boolean(data.data.isVerified),
            verification: data.data,
          });
        }
      }
    } catch (err) {
      console.error("Failed to fetch verification status:", err);
    } finally {
      setLoading(false);
    }
  }, [api, dbUser, setDbUser]);

  useEffect(() => {
    fetchVerification();
  }, [fetchVerification]);

  useEffect(() => {
    if (dbUser?.name && !fullName) {
      setFullName(dbUser.name);
    }
  }, [dbUser?.name, fullName]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    setError(null);
    if (selected.length > 3) {
      setError("You can upload up to 3 supporting documents.");
      return;
    }
    const oversized = selected.find((f) => f.size > 10 * 1024 * 1024);
    if (oversized) {
      setError(`File "${oversized.name}" exceeds the 10MB limit.`);
      return;
    }
    setFiles(selected);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (fullName.trim().length < 2) {
      setError("Please enter your full legal name.");
      return;
    }
    if (files.length === 0) {
      setError("Please attach at least one identity document (JPG, PNG, WEBP, or PDF).");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("fullName", fullName.trim());
      formData.append("documentType", documentType);
      if (notes.trim()) formData.append("notes", notes.trim());
      files.forEach((file) => formData.append("documents", file));

      await api.post("/verification/submit", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setShowForm(false);
      setFiles([]);
      setNotes("");
      setSuccessMsg("Verification documents submitted. An administrator will review your request shortly.");
      await fetchVerification();
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to submit verification documents.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return null;
  }

  const status = verification?.status || "UNVERIFIED";
  const isVerified = Boolean(verification?.isVerified);

  return (
    <Card className="glass-elevated p-5 rounded-xl border-border">
      {isVerified && status === "VERIFIED" ? (
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center">
              <VerifiedBadge isVerified={true} size="lg" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-sm text-text-primary">Your profile is verified</h3>
                <VerifiedBadge isVerified={true} size="sm" />
              </div>
              <p className="text-xs text-text-secondary mt-0.5">
                Your blue verified badge is active on your profile, marketplace listings, contracts, and disputes.
              </p>
            </div>
          </div>
        </div>
      ) : status === "PENDING" ? (
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center flex-shrink-0">
            <Clock className="w-5 h-5 text-amber-500" />
          </div>
          <div>
            <h3 className="font-semibold text-sm text-text-primary">Verification Under Review</h3>
            <p className="text-xs text-text-secondary mt-0.5">
              Your verification submission is currently being reviewed by our administrative team. You can continue using all Verdiqt features normally.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-accent-primary/10 border border-accent-primary/20 flex items-center justify-center flex-shrink-0">
                {status === "REJECTED" ? (
                  <AlertCircle className="w-5 h-5 text-rose-500" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-accent-primary" />
                )}
              </div>
              <div>
                <h3 className="font-semibold text-sm text-text-primary">
                  {status === "REJECTED" ? "Verification Not Approved" : "Get Verified"}
                </h3>
                <p className="text-xs text-text-secondary mt-0.5">
                  {status === "REJECTED"
                    ? verification?.rejectionReason || "Your previous submission could not be verified. You may resubmit updated documents."
                    : "Verify your identity to display a verified badge on your Verdiqt profile."}
                </p>
              </div>
            </div>

            {!showForm && (
              <Button
                size="sm"
                onClick={() => setShowForm(true)}
                className="bg-accent-primary hover:bg-accent-primary/90 text-white text-xs font-semibold shrink-0"
              >
                {status === "REJECTED" ? "Resubmit Verification" : "Get Verified"}
              </Button>
            )}
          </div>

          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-600 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {showForm && (
            <form onSubmit={handleSubmit} className="p-4 rounded-xl bg-bg-primary border border-border space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Optional Identity Verification
                </h4>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="text-text-secondary hover:text-text-primary"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-text-secondary block mb-1">
                    Full Legal Name
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your legal name"
                    className="w-full bg-bg-elevated border border-border rounded-lg px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-primary"
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-text-secondary block mb-1">
                    Document Type
                  </label>
                  <select
                    value={documentType}
                    onChange={(e) => setDocumentType(e.target.value)}
                    className="w-full bg-bg-elevated border border-border rounded-lg px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-primary"
                  >
                    <option value="GOVERNMENT_ID">Government ID (Aadhaar / PAN / National ID)</option>
                    <option value="PASSPORT">Passport</option>
                    <option value="DRIVERS_LICENSE">Driver&apos;s License</option>
                    <option value="BUSINESS_REGISTRATION">Business Registration</option>
                    <option value="TAX_ID">Tax / GST Registration</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-text-secondary block mb-1">
                  Supporting Documents (JPG, PNG, WEBP, or PDF — max 10MB each, up to 3 files)
                </label>
                <label className="flex items-center justify-center gap-2 p-4 border-2 border-dashed border-border rounded-xl cursor-pointer hover:border-accent-primary/50 transition-colors bg-bg-elevated/40">
                  <Upload className="w-4 h-4 text-accent-primary" />
                  <span className="text-xs text-text-secondary">
                    {files.length > 0
                      ? `${files.length} file(s) selected: ${files.map((f) => f.name).join(", ")}`
                      : "Click to select identity document(s)"}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept=".jpg,.jpeg,.png,.webp,.pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="text-xs font-medium text-text-secondary block mb-1">
                  Additional Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any helpful context for the reviewer..."
                  className="w-full bg-bg-elevated border border-border rounded-lg px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-primary"
                />
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-500 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowForm(false)}
                  className="text-xs text-text-secondary"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={submitting}
                  className="bg-accent-primary hover:bg-accent-primary/90 text-white text-xs font-semibold"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <FileText className="w-3.5 h-3.5 mr-1.5" />
                      Submit for Review
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </Card>
  );
}
