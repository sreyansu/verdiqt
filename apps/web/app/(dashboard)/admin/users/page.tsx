"use client";

import { useEffect, useState, useCallback } from "react";
import { motion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Users,
  User,
  ArrowLeft,
  Briefcase,
  Filter,
  Loader2,
  Mail,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  ExternalLink,
  X,
  FileText,
} from "lucide-react";
import { useAuthenticatedApi } from "@/lib/useAuthenticatedApi";
import { useUserStore } from "@/store/userStore";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import VerifiedBadge from "@/components/shared/VerifiedBadge";

const roleConfig: Record<string, { label: string; className: string; icon: any }> = {
  CLIENT: {
    label: "Client",
    className: "bg-accent-primary/15 text-accent-primary",
    icon: Briefcase,
  },
  FREELANCER: {
    label: "Freelancer",
    className: "bg-accent-secondary/15 text-accent-secondary",
    icon: User,
  },
};

const filterOptions = [
  { value: "", label: "All Users" },
  { value: "CLIENT", label: "Clients" },
  { value: "FREELANCER", label: "Freelancers" },
];

export default function AdminUsersPage() {
  const api = useAuthenticatedApi();
  const { dbUser } = useUserStore();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<"USERS" | "VERIFICATIONS">("USERS");
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");

  // Verification reviews state
  const [verifications, setVerifications] = useState<any[]>([]);
  const [verifStatusFilter, setVerifStatusFilter] = useState<string>("PENDING");
  const [loadingVerifs, setLoadingVerifs] = useState(false);
  const [selectedVerif, setSelectedVerif] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = filter ? `?role=${filter}` : "";
      const { data } = await api.get(`/admin/users${params}`);
      setUsers(data.data || []);
    } catch (error) {
      console.error("Failed to fetch users:", error);
    } finally {
      setLoading(false);
    }
  }, [api, filter]);

  const fetchVerifications = useCallback(async () => {
    setLoadingVerifs(true);
    try {
      const params = verifStatusFilter ? `?status=${verifStatusFilter}` : "";
      const { data } = await api.get(`/admin/verifications${params}`);
      setVerifications(data.data || []);
    } catch (error) {
      console.error("Failed to fetch verifications:", error);
    } finally {
      setLoadingVerifs(false);
    }
  }, [api, verifStatusFilter]);

  useEffect(() => {
    if (dbUser && dbUser.role !== "ADMIN") {
      router.push("/dashboard");
      return;
    }
    fetchUsers();
  }, [fetchUsers, dbUser, router]);

  useEffect(() => {
    if (activeTab === "VERIFICATIONS") {
      fetchVerifications();
    }
  }, [activeTab, fetchVerifications]);

  const handleInspectVerification = async (userId: string) => {
    setLoadingDetail(true);
    setActionError(null);
    setRejectReason("");
    try {
      const { data } = await api.get(`/admin/verifications/${userId}`);
      setSelectedVerif(data.data);
    } catch (err: any) {
      setActionError(err.response?.data?.error || "Failed to load verification details");
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleApprove = async (userId: string) => {
    setActionLoading(true);
    setActionError(null);
    try {
      await api.patch(`/admin/verifications/${userId}/approve`);
      setSelectedVerif(null);
      await fetchVerifications();
      await fetchUsers();
    } catch (err: any) {
      setActionError(err.response?.data?.error || "Failed to approve verification");
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async (userId: string) => {
    if (rejectReason.trim().length < 5) {
      setActionError("Please enter a rejection reason (at least 5 characters).");
      return;
    }
    setActionLoading(true);
    setActionError(null);
    try {
      await api.patch(`/admin/verifications/${userId}/reject`, {
        reason: rejectReason.trim(),
      });
      setSelectedVerif(null);
      setRejectReason("");
      await fetchVerifications();
      await fetchUsers();
    } catch (err: any) {
      setActionError(err.response?.data?.error || "Failed to reject verification");
    } finally {
      setActionLoading(false);
    }
  };

  const clientCount = users.filter((u) => u.role === "CLIENT").length;
  const freelancerCount = users.filter((u) => u.role === "FREELANCER").length;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          className="text-text-secondary hover:text-text-primary"
          onClick={() => router.push("/admin")}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Admin Portal
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Users className="w-6 h-6 text-accent-primary" />
            Platform Users &amp; Verification
          </h1>
          <p className="text-text-secondary mt-1 text-sm">
            {!loading && (
              <>
                {users.length} total users — {clientCount} clients, {freelancerCount} freelancers
              </>
            )}
          </p>
        </div>

        {/* Main Section Switcher */}
        <div className="inline-flex rounded-xl border border-border bg-bg-elevated p-1">
          <button
            onClick={() => setActiveTab("USERS")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === "USERS"
                ? "bg-accent-primary text-white shadow-sm"
                : "text-text-secondary hover:text-text-primary"
            }`}
          >
            All Users
          </button>
          <button
            onClick={() => setActiveTab("VERIFICATIONS")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
              activeTab === "VERIFICATIONS"
                ? "bg-accent-primary text-white shadow-sm"
                : "text-text-secondary hover:text-text-primary"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Verification Reviews
          </button>
        </div>
      </div>

      {activeTab === "USERS" ? (
        <>
          {/* Filter Tabs */}
          <div className="flex items-center gap-2 flex-wrap">
            <Filter className="w-4 h-4 text-text-secondary" />
            {filterOptions.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setFilter(opt.value)}
                className={`px-3 py-1.5 rounded-lg text-sm transition-all duration-200 ${
                  filter === opt.value
                    ? "bg-accent-primary text-white font-medium"
                    : "bg-bg-elevated text-text-secondary hover:text-text-primary hover:bg-bg-primary border border-border"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Users List */}
          {loading ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="w-6 h-6 text-accent-primary animate-spin" />
            </div>
          ) : users.length === 0 ? (
            <Card className="glass-elevated p-12 rounded-xl border-border text-center">
              <Users className="w-12 h-12 text-text-secondary mx-auto mb-4" />
              <h3 className="font-display text-lg font-semibold mb-2">No users found</h3>
              <p className="text-text-secondary">
                {filter ? `No ${filter.toLowerCase()}s registered yet.` : "No users on the platform yet."}
              </p>
            </Card>
          ) : (
            <div className="grid gap-3">
              {users.map((user, i) => {
                const role = roleConfig[user.role] || roleConfig.CLIENT;
                const contractCount =
                  user.role === "CLIENT"
                    ? user._count?.clientContracts ?? 0
                    : user._count?.freelancerContracts ?? 0;

                return (
                  <motion.div
                    key={user.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.02, 0.3) }}
                  >
                    <Card className="glass-elevated p-5 rounded-xl border-border hover:border-accent-primary/15 transition-all duration-200">
                      <div className="flex items-center gap-4">
                        <div className="w-11 h-11 rounded-full bg-accent-primary/10 flex items-center justify-center flex-shrink-0">
                          {user.avatarUrl ? (
                            <img
                              src={user.avatarUrl}
                              alt={user.name}
                              className="w-11 h-11 rounded-full object-cover"
                            />
                          ) : (
                            <User className="w-5 h-5 text-accent-primary" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <h3 className="font-medium text-sm truncate flex items-center gap-1.5">
                              <span>{user.name}</span>
                              <VerifiedBadge isVerified={user.isVerified} size="sm" />
                            </h3>
                            <Badge className={`${role.className} text-xs`}>
                              {role.label}
                            </Badge>
                          </div>
                          <p className="text-xs text-text-secondary flex items-center gap-1 truncate">
                            <Mail className="w-3 h-3" />
                            {user.email}
                          </p>
                        </div>

                        <div className="hidden md:flex items-center gap-6 text-sm">
                          <div className="text-center">
                            <p className="font-mono font-semibold text-text-primary">{contractCount}</p>
                            <p className="text-xs text-text-secondary">Contracts</p>
                          </div>
                          <div className="text-center">
                            <p className="font-mono font-semibold text-text-primary">{user._count?.raisedDisputes ?? 0}</p>
                            <p className="text-xs text-text-secondary">Disputes</p>
                          </div>
                          <div className="text-center">
                            <p className="font-mono font-semibold text-accent-success">
                              ₹{user.walletBalance?.toLocaleString("en-IN") ?? "0"}
                            </p>
                            <p className="text-xs text-text-secondary">Balance</p>
                          </div>
                        </div>

                        <div className="hidden lg:block text-right">
                          <p className="text-xs text-text-secondary">Joined</p>
                          <p className="text-xs font-medium text-text-primary">
                            {format(new Date(user.createdAt), "MMM d, yyyy")}
                          </p>
                        </div>
                      </div>
                    </Card>
                  </motion.div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* ─── VERIFICATION REVIEWS TAB ───────────────────────────────────── */
        <div className="space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            {[
              { value: "PENDING", label: "Pending Review" },
              { value: "VERIFIED", label: "Approved" },
              { value: "REJECTED", label: "Rejected" },
            ].map((opt) => (
              <button
                key={opt.value}
                onClick={() => setVerifStatusFilter(opt.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  verifStatusFilter === opt.value
                    ? "bg-accent-primary text-white"
                    : "bg-bg-elevated text-text-secondary border border-border hover:text-text-primary"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {loadingVerifs ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="w-6 h-6 text-accent-primary animate-spin" />
            </div>
          ) : verifications.length === 0 ? (
            <Card className="glass-elevated p-10 rounded-xl border-border text-center text-sm text-text-secondary">
              No {verifStatusFilter.toLowerCase()} verification submissions found.
            </Card>
          ) : (
            <div className="grid gap-3">
              {verifications.map((u) => (
                <Card key={u.id} className="glass-elevated p-4 rounded-xl border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-text-primary">{u.name}</span>
                      <VerifiedBadge isVerified={u.isVerified} size="sm" />
                      <Badge className="text-[10px] bg-bg-elevated text-text-secondary border border-border">
                        {u.role}
                      </Badge>
                      <Badge
                        className={`text-[10px] ${
                          u.verification?.status === "VERIFIED"
                            ? "bg-emerald-500/15 text-emerald-500"
                            : u.verification?.status === "REJECTED"
                            ? "bg-rose-500/15 text-rose-500"
                            : "bg-amber-500/15 text-amber-500"
                        }`}
                      >
                        {u.verification?.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-text-secondary">
                      {u.email} • Document: <strong>{u.verification?.documentType || "N/A"}</strong>
                      {u.verification?.submittedAt && (
                        <> • Submitted {format(new Date(u.verification.submittedAt), "dd MMM yyyy")}</>
                      )}
                    </p>
                    {u.verification?.rejectionReason && (
                      <p className="text-xs text-rose-500">
                        Rejection reason: {u.verification.rejectionReason}
                      </p>
                    )}
                  </div>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleInspectVerification(u.id)}
                    className="text-xs shrink-0"
                  >
                    <FileText className="w-3.5 h-3.5 mr-1.5" />
                    Inspect Submission
                  </Button>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─── INSPECT VERIFICATION MODAL ────────────────────────────────────── */}
      {(selectedVerif || loadingDetail) && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <Card className="glass-elevated w-full max-w-lg rounded-2xl border-border p-6 space-y-4 shadow-2xl">
            {loadingDetail ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 className="w-6 h-6 animate-spin text-accent-primary" />
              </div>
            ) : selectedVerif ? (
              <>
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-display text-lg font-bold text-text-primary flex items-center gap-2">
                      <span>{selectedVerif.name}</span>
                      <VerifiedBadge isVerified={selectedVerif.isVerified} size="sm" />
                    </h3>
                    <p className="text-xs text-text-secondary">{selectedVerif.email} • {selectedVerif.role}</p>
                  </div>
                  <button
                    onClick={() => setSelectedVerif(null)}
                    className="text-text-secondary hover:text-text-primary"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-bg-primary border border-border text-xs space-y-1.5">
                  <div><strong>Legal Name:</strong> {selectedVerif.verification?.fullName || selectedVerif.name}</div>
                  <div><strong>Document Type:</strong> {selectedVerif.verification?.documentType || "N/A"}</div>
                  <div><strong>Status:</strong> {selectedVerif.verification?.status}</div>
                  {selectedVerif.verification?.notes && (
                    <div><strong>Notes:</strong> {selectedVerif.verification.notes}</div>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    Submitted Identity Documents
                  </h4>
                  {(selectedVerif.verification?.documents || []).length > 0 ? (
                    <div className="space-y-1.5">
                      {selectedVerif.verification.documents.map((doc: any, idx: number) => (
                        <a
                          key={idx}
                          href={doc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between p-2.5 rounded-lg bg-bg-elevated border border-border text-xs hover:border-accent-primary/40 transition-colors"
                        >
                          <span className="truncate font-medium text-text-primary">
                            {doc.fileName || `${doc.type} #${idx + 1}`}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5 text-accent-primary flex-shrink-0 ml-2" />
                        </a>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-text-secondary italic">
                      No uploaded files attached (seeded or legacy record).
                    </p>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-border">
                  <label className="text-xs font-medium text-text-secondary block">
                    Rejection Reason (required only if rejecting)
                  </label>
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="e.g. Document image is blurry or name mismatch..."
                    className="w-full bg-bg-elevated border border-border rounded-lg px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-primary"
                  />
                </div>

                {actionError && (
                  <p className="text-xs text-rose-500">{actionError}</p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={actionLoading}
                    onClick={() => handleReject(selectedVerif.id)}
                    className="border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-xs"
                  >
                    <XCircle className="w-3.5 h-3.5 mr-1.5" />
                    Reject
                  </Button>
                  <Button
                    size="sm"
                    disabled={actionLoading}
                    onClick={() => handleApprove(selectedVerif.id)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                    Approve &amp; Verify
                  </Button>
                </div>
              </>
            ) : null}
          </Card>
        </div>
      )}
    </div>
  );
}
