import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Search, Users, Calendar, Loader2, CheckCircle2, Eye, Printer } from "lucide-react";
import ViewModeToggle, { type ViewMode } from "../../shared/ViewModeToggle";
import { useOrders } from "../../../context/OrderContext";
import { cn } from "../../../lib/utils";
import api from "../../../utils/api";
import StageBar from "./StageBar";
import ProofingEditor from "./ProofingEditor";
import type { DetailStudent, OperatorOrder, ReviewStatus } from "./proofingTypes";

type FilterKey = "all" | ReviewStatus;
const PAGE_SIZE = 20;

const statusPresentation: Record<ReviewStatus, { label: string; border: string; badge: string; dot: string }> = {
  awaiting_review: { label: "Awaiting review", border: "border-slate-200", badge: "border-slate-200 bg-slate-50 text-slate-600", dot: "bg-slate-400" },
  revision_requested: { label: "Revision requested", border: "border-red-400", badge: "border-red-200 bg-red-50 text-red-700", dot: "bg-red-500" },
  reviewed: { label: "Reviewed", border: "border-blue-400", badge: "border-blue-200 bg-blue-50 text-blue-700", dot: "bg-blue-500" },
  approved: { label: "Approved", border: "border-green-500", badge: "border-green-200 bg-green-50 text-green-700", dot: "bg-green-500" },
};

function getReviewStatus(student: DetailStudent): ReviewStatus {
  if (student.is_approved) return "approved";
  if (student.client_revision_active) return "revision_requested";
  if (student.operator_reviewed_at) return "reviewed";
  return "awaiting_review";
}

function Card({ student, selected, onSelect }: { student: DetailStudent; selected: boolean; onSelect: () => void }) {
  const status = getReviewStatus(student);
  const config = statusPresentation[status];
  const photoUrl = student.processed_photo_url;
  return (
    <button type="button" onClick={onSelect} className={cn(
      "group relative flex min-w-0 flex-col overflow-hidden rounded-xl border-2 bg-white text-left transition-shadow hover:shadow-md",
      config.border,
      selected && "ring-2 ring-purple-500 ring-offset-1",
    )}>
      <div className="relative aspect-[638/1012] overflow-hidden bg-slate-50">
        {photoUrl ? <img src={photoUrl} alt={student.full_name} loading="lazy" className="h-full w-full object-contain" /> : (
          <div className="flex h-full flex-col items-center justify-center gap-1 p-3 text-center">
            <span className="text-lg">⚠️</span>
            <span className="text-[9px] text-slate-500">{student.fail_reason || "Proof not processed"}</span>
          </div>
        )}
        <span className={cn("absolute right-2 top-2 grid size-5 place-items-center rounded-full text-[9px] font-bold text-white", config.dot)}>
          {status === "approved" ? <CheckCircle2 size={12} /> : status === "revision_requested" ? "↩" : status === "reviewed" ? "✓" : "•"}
        </span>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-1.5 px-2.5 py-2">
        <div className="min-w-0">
          <p className="truncate text-[10px] font-semibold text-slate-800">{student.full_name}</p>
          <p className="truncate text-[8px] text-slate-400">{student.student_id} · {student.grade_level}</p>
        </div>
        <span className={cn("shrink-0 rounded-full border px-1.5 py-0.5 text-[7px] font-semibold", config.badge)}>{config.label}</span>
      </div>
    </button>
  );
}

interface Props {
  order: OperatorOrder;
  onBack: () => void;
}

export default function OrderDetail({ order, onBack }: Props) {
  const navigate = useNavigate();
  const { refreshOrders } = useOrders();
  const [students, setStudents] = useState<DetailStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [view, setView] = useState<ViewMode>("grid");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [submittedAt, setSubmittedAt] = useState<string | null>(order.submitted_for_client_at ?? null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchStudents = useCallback(async () => {
    setError(null);
    try {
      const response = await api.get<DetailStudent[]>(`/orders/${order.id}/students/`);
      setStudents(response.data.filter(student => student.id > 0));
    } catch (fetchError: any) {
      setError(fetchError.response?.data?.error || "Failed to load ID cards.");
    } finally {
      setLoading(false);
    }
  }, [order.id]);

  useEffect(() => { void fetchStudents(); }, [fetchStudents]);
  useEffect(() => { setSubmittedAt(order.submitted_for_client_at ?? null); }, [order.id, order.submitted_for_client_at]);

  useEffect(() => {
    if (order.status !== "PROOFING") return;
    const refreshReviewState = () => {
      void Promise.all([fetchStudents(), refreshOrders()]).catch(() => undefined);
    };
    const intervalId = window.setInterval(refreshReviewState, 5000);
    return () => window.clearInterval(intervalId);
  }, [fetchStudents, order.status, refreshOrders, submittedAt]);

  const refreshProofingData = useCallback(async () => {
    await Promise.all([fetchStudents(), refreshOrders()]);
  }, [fetchStudents, refreshOrders]);

  const counts = useMemo(() => {
    const result: Record<ReviewStatus, number> = { awaiting_review: 0, revision_requested: 0, reviewed: 0, approved: 0 };
    students.forEach(student => { result[getReviewStatus(student)] += 1; });
    return result;
  }, [students]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return students
      .filter(student => filter === "all" || getReviewStatus(student) === filter)
      .filter(student => !query || `${student.full_name} ${student.student_id} ${student.grade_level}`.toLowerCase().includes(query))
      .sort((a, b) => {
        const sortOrder: Record<ReviewStatus, number> = { revision_requested: 0, awaiting_review: 1, reviewed: 2, approved: 3 };
        return sortOrder[getReviewStatus(a)] - sortOrder[getReviewStatus(b)] || a.full_name.localeCompare(b.full_name);
      });
  }, [students, search, filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  useEffect(() => { if (page !== safePage) setPage(safePage); }, [page, safePage]);

  const selectedStudent = filtered.find(student => student.id === selectedId) ?? null;
  const pendingRevisionCount = counts.revision_requested;
  const isWaitingForClient = order.status === "PROOFING" && !!submittedAt;
  const isOperatorReview = order.status === "PROOFING" && !submittedAt;

  const submitForClient = async () => {
    setSubmitting(true);
    setActionError(null);
    try {
      const response = await api.post(`/orders/${order.id}/submit-for-client-approval/`);
      setSubmittedAt(response.data.submitted_for_client_at);
      await refreshOrders();
    } catch (submitError: any) {
      setActionError(submitError.response?.data?.error || "Could not send this order to the client.");
      await fetchStudents();
    } finally {
      setSubmitting(false);
    }
  };

  const openExport = () => navigate("/operator/export", { state: { orderId: order.id } });

  const tabs: { key: FilterKey; label: string; count: number }[] = [
    { key: "all", label: "All", count: students.length },
    { key: "awaiting_review", label: "Awaiting review", count: counts.awaiting_review },
    { key: "revision_requested", label: "Revision requested", count: counts.revision_requested },
    { key: "reviewed", label: "Reviewed", count: counts.reviewed },
    { key: "approved", label: "Approved", count: counts.approved },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[#f5f3ff]">
      <header className="shrink-0 border-b border-purple-100 bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" onClick={onBack} aria-label="Back to orders" className="grid size-7 shrink-0 place-items-center rounded-md border border-purple-100 text-slate-600 hover:bg-purple-50"><ChevronLeft size={14} /></button>
          <div className="min-w-[180px] flex-1 lg:max-w-[280px]">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h1 className="text-[10px] font-bold text-slate-900">#{order.id} · {order.school_name}</h1>
              <span className="text-[8px] text-slate-400">{order.batch_name}</span>
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-[8px] text-slate-400"><Users size={9} />{students.length.toLocaleString()} IDs{order.deadline && <><span>·</span><Calendar size={9} />Due {new Date(`${order.deadline}T00:00:00`).toLocaleDateString()}</>}</div>
          </div>
          <div className="min-w-0 flex-[2_1_460px] lg:max-w-none">
            <StageBar status={order.status as any} submittedForClient={!!submittedAt} />
          </div>
          <div className="ml-auto flex shrink-0 flex-col items-end">
          {isOperatorReview && (
            <button type="button" onClick={submitForClient} disabled={submitting || pendingRevisionCount > 0}
              className={cn("shrink-0 rounded-md px-3 py-2 text-[9px] font-bold transition-colors", pendingRevisionCount > 0 || submitting ? "bg-purple-100 text-purple-400" : "bg-purple-600 text-white hover:bg-purple-700")}>
              {submitting ? "Sending…" : "Send to Client for Approval"}
            </button>
          )}
          {isWaitingForClient && <button type="button" disabled className="shrink-0 rounded-md bg-slate-100 px-3 py-2 text-[9px] font-semibold text-slate-500">Awaiting Client’s Approval</button>}
          {order.status === "APPROVED" && <button type="button" onClick={openExport} className="flex shrink-0 items-center gap-1 rounded-md bg-purple-600 px-3 py-2 text-[9px] font-bold text-white hover:bg-purple-700"><Printer size={11} />Send to Print</button>}
          {(order.status === "PRINTING" || order.status === "COMPLETED") && <button type="button" onClick={openExport} className="flex shrink-0 items-center gap-1 rounded-md border border-purple-200 px-3 py-2 text-[9px] font-semibold text-purple-700 hover:bg-purple-50"><Eye size={11} />Open Export</button>}
            {isOperatorReview && pendingRevisionCount > 0 && <span className="mt-0.5 text-right text-[7px] text-slate-500">Review the {pendingRevisionCount} requested {pendingRevisionCount === 1 ? "revision" : "revisions"} first</span>}
          </div>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 overflow-hidden">
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-purple-100 bg-white px-3 py-2">
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
              {tabs.map(tab => (
                <button key={tab.key} type="button" onClick={() => { setFilter(tab.key); setSelectedId(null); }}
                  className={cn("shrink-0 rounded-full border px-2 py-1 text-[8px] font-semibold", filter === tab.key ? "border-purple-600 bg-purple-600 text-white" : "border-purple-100 bg-white text-slate-600 hover:bg-purple-50")}>
                  {tab.label} <span className="ml-0.5 opacity-75">{tab.count.toLocaleString()}</span>
                </button>
              ))}
            </div>
            <div className="relative w-40 shrink-0">
              <Search size={11} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search name or ID" className="w-full rounded-md border border-purple-100 py-1.5 pl-7 pr-2 text-[8px] outline-none focus:border-purple-400" />
            </div>
            <ViewModeToggle value={view} onChange={setView} variant="purple" />
          </div>

          {actionError && <div role="alert" className="mx-3 mt-2 rounded-md border border-red-100 bg-white px-3 py-2 text-[9px] text-red-700">{actionError}</div>}
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {loading ? <div className="flex h-full items-center justify-center"><Loader2 className="animate-spin text-purple-600" /></div>
              : error ? <div className="py-14 text-center text-xs text-red-600">{error}</div>
                : visible.length === 0 ? <div className="py-14 text-center text-xs text-slate-400">No IDs match this filter.</div>
                  : view === "grid" ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-8">
                      {visible.map(student => <Card key={student.id} student={student} selected={selectedId === student.id} onSelect={() => setSelectedId(student.id)} />)}
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-purple-100 bg-white">
                      <table className="w-full text-left text-[9px]">
                        <thead className="bg-purple-50 text-[8px] uppercase tracking-wide text-purple-800"><tr>{["ID", "Subject", "Status", "Client note", "Action"].map(label => <th key={label} className="px-3 py-2 font-semibold">{label}</th>)}</tr></thead>
                        <tbody className="divide-y divide-purple-50">
                          {visible.map(student => {
                            const status = getReviewStatus(student);
                            const config = statusPresentation[status];
                            return <tr key={student.id} onClick={() => setSelectedId(student.id)} className={cn("cursor-pointer border-l-2 hover:bg-purple-50/40", config.border, selectedId === student.id && "bg-purple-50/50 ring-1 ring-inset ring-purple-400")}>
                              <td className="px-3 py-2 font-semibold text-purple-700">#{student.student_id}</td><td className="px-3 py-2"><p className="font-semibold text-slate-800">{student.full_name}</p><p className="text-slate-400">{student.grade_level}{student.section ? ` · ${student.section}` : ""}</p></td>
                              <td className="px-3 py-2"><span className={cn("rounded-full border px-2 py-1 text-[8px] font-semibold", config.badge)}>{config.label}</span></td><td className="max-w-48 truncate px-3 py-2 text-slate-500">{student.client_revision_reason || "—"}</td><td className="px-3 py-2 text-purple-700">Review <ChevronRight className="inline" size={11} /></td>
                            </tr>;
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
          </div>
          <footer className="flex shrink-0 items-center justify-between border-t border-purple-100 bg-white px-3 py-2 text-[8px] text-slate-500">
            <span>Showing {filtered.length ? (safePage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length.toLocaleString()} IDs · 20 per page</span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setPage(Math.max(1, safePage - 1))} disabled={safePage <= 1} className="rounded border border-purple-100 px-2 py-1 disabled:opacity-40">‹ Prev</button>
              <span className="min-w-10 text-center">{safePage} / {totalPages}</span>
              <button type="button" onClick={() => setPage(Math.min(totalPages, safePage + 1))} disabled={safePage >= totalPages} className="rounded border border-purple-100 px-2 py-1 disabled:opacity-40">Next ›</button>
            </div>
          </footer>
        </section>
        <ProofingEditor orderId={order.id} student={selectedStudent} status={selectedStudent ? getReviewStatus(selectedStudent) : null} onRefresh={refreshProofingData} />
      </main>
    </div>
  );
}
