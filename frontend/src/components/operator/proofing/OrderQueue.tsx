import { useEffect, useMemo, useState } from "react";
import { Calendar, ChevronRight, Search, Users } from "lucide-react";
import ViewModeToggle, { type ViewMode } from "../../shared/ViewModeToggle";
import OperatorOrderTable from "../OperatorOrderTable";
import { cn } from "../../../lib/utils";
import { useOrders } from "../../../context/OrderContext";
import type { OperatorOrder } from "./proofingTypes";

type QueueFilter = "all" | "operator_review" | "waiting_client" | "approved";
const PAGE_SIZE = 20;

interface OrderQueueProps {
  onSelect: (order: OperatorOrder) => void;
}

const getQueueFilter = (order: OperatorOrder): Exclude<QueueFilter, "all"> | null => {
  if (order.status === "PROOFING") return order.submitted_for_client_at ? "waiting_client" : "operator_review";
  if (order.status === "APPROVED") return "approved";
  return null;
};

export default function OrderQueue({ onSelect }: OrderQueueProps) {
  const { orders } = useOrders();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [view, setView] = useState<ViewMode>("grid");
  const [page, setPage] = useState(1);

  const proofingOrders = useMemo(() => (orders as OperatorOrder[]).filter(order =>
    ["PROOFING", "APPROVED", "PRINTING", "COMPLETED"].includes(order.status),
  ), [orders]);

  const counts = useMemo(() => ({
    all: proofingOrders.length,
    operator_review: proofingOrders.filter(order => getQueueFilter(order) === "operator_review").length,
    waiting_client: proofingOrders.filter(order => getQueueFilter(order) === "waiting_client").length,
    approved: proofingOrders.filter(order => getQueueFilter(order) === "approved").length,
  }), [proofingOrders]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return proofingOrders.filter(order => {
      if (filter !== "all" && getQueueFilter(order) !== filter) return false;
      return !query || order.school_name.toLowerCase().includes(query)
        || order.batch_name.toLowerCase().includes(query)
        || String(order.id).includes(query);
    });
  }, [proofingOrders, search, filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  useEffect(() => { if (page !== safePage) setPage(safePage); }, [page, safePage]);

  const tabs: { key: QueueFilter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "operator_review", label: "Operator review" },
    { key: "waiting_client", label: "Waiting for client" },
    { key: "approved", label: "Approved" },
  ];

  const actionLabel = (order: OperatorOrder) => {
    const stage = getQueueFilter(order);
    return stage === "operator_review" ? "Continue Review"
      : stage === "waiting_client" ? "View Proofs"
        : stage === "approved" ? "View Proofs"
          : "View Proofs";
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#f5f3ff]">
      <header className="shrink-0 border-b border-purple-100 bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-1 text-[13px] font-bold text-slate-900">Select an Order to Proof</h1>
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {tabs.map(tab => <button key={tab.key} type="button" onClick={() => setFilter(tab.key)} className={cn(
              "shrink-0 rounded-full border px-2 py-1 text-[8px] font-semibold",
              filter === tab.key ? "border-purple-600 bg-purple-600 text-white" : "border-purple-100 bg-white text-slate-600 hover:bg-purple-50",
            )}>{tab.label} <span className="ml-0.5 opacity-75">{counts[tab.key]}</span></button>)}
          </div>
          <div className="relative w-40 shrink-0">
            <Search size={11} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search order ID or client" className="w-full rounded-md border border-purple-100 py-1.5 pl-7 pr-2 text-[8px] outline-none focus:border-purple-400" />
          </div>
          <ViewModeToggle value={view} onChange={setView} variant="purple" />
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto p-3">
        {visible.length === 0 ? <div className="rounded-lg border border-purple-100 bg-white py-16 text-center text-xs text-slate-400">No orders match this filter.</div>
          : view === "list" ? (
            <OperatorOrderTable orders={visible} onSelect={onSelect} actionLabel={actionLabel} renderDetail={order => {
              const submitted = !!order.submitted_for_client_at;
              return submitted ? "Sent to client for approval" : `${order.revision_pending_count ?? 0} revisions need review`;
            }} statusClassName={order => {
              const stage = getQueueFilter(order);
              return stage === "waiting_client" ? "bg-amber-100 text-amber-800"
                : stage === "approved" ? "bg-green-100 text-green-800"
                  : stage === "operator_review" ? "bg-purple-100 text-purple-800"
                    : "bg-slate-100 text-slate-700";
            }} renderStatus={order => {
              const stage = getQueueFilter(order);
              return stage === "operator_review" ? "Operator review"
                : stage === "waiting_client" ? "Waiting for client"
                  : stage === "approved" ? "Approved"
                    : order.status;
            }} />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {visible.map(order => {
                const stage = getQueueFilter(order);
                const revisionCount = order.revision_pending_count ?? 0;
                const reviewedCount = order.reviewed_count ?? 0;
                const awaitingCount = order.awaiting_review_count ?? 0;
                const badge = stage === "waiting_client" ? "border-amber-200 bg-amber-50 text-amber-800"
                  : stage === "approved" ? "border-green-200 bg-green-50 text-green-700"
                    : stage === "operator_review" ? "border-purple-200 bg-purple-50 text-purple-800"
                      : "border-slate-200 bg-slate-50 text-slate-700";
                return (
                  <article key={order.id} className="flex flex-col justify-between rounded-xl border border-purple-100 bg-white p-3 shadow-sm">
                    <div>
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[8px] font-semibold text-purple-800">#{order.id}</span>
                        <span className={cn("rounded-full border px-2 py-0.5 text-[8px] font-semibold", badge)}>{stage === "operator_review" ? "Operator review" : stage === "waiting_client" ? "Waiting for client" : stage === "approved" ? "Approved" : order.status}</span>
                        {revisionCount > 0 && <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[8px] font-semibold text-red-700">{revisionCount} revision{revisionCount === 1 ? "" : "s"} requested</span>}
                      </div>
                      <h2 className="truncate text-[11px] font-bold text-slate-900">{order.school_name}</h2>
                      <p className="truncate text-[8px] text-slate-500">{order.batch_name}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[8px] text-slate-500"><span className="flex items-center gap-1"><Users size={9} />{order.student_count.toLocaleString()} IDs</span>{order.deadline && <span className="flex items-center gap-1"><Calendar size={9} />Due {new Date(`${order.deadline}T00:00:00`).toLocaleDateString()}</span>}</div>
                      {stage === "operator_review" && <div className="mt-2 flex justify-between text-[8px] text-slate-500"><span>{reviewedCount} reviewed</span><span>{awaitingCount} awaiting review</span></div>}
                      {stage === "waiting_client" && <p className="mt-2 text-[8px] text-slate-500">Sent {new Date(order.submitted_for_client_at!).toLocaleDateString()}</p>}
                    </div>
                    <button type="button" onClick={() => onSelect(order)} className="mt-3 flex w-full items-center justify-center gap-1 rounded-md bg-purple-600 py-2 text-[9px] font-bold text-white hover:bg-purple-700">{actionLabel(order)} <ChevronRight size={11} /></button>
                  </article>
                );
              })}
            </div>
          )}
      </main>

      <footer className="flex shrink-0 items-center justify-between border-t border-purple-100 bg-white px-4 py-2 text-[8px] text-slate-500">
        <span>Showing {filtered.length ? (safePage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length.toLocaleString()} orders · 20 per page</span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setPage(Math.max(1, safePage - 1))} disabled={safePage <= 1} className="rounded border border-purple-100 px-2 py-1 disabled:opacity-40">‹ Prev</button>
          <span className="min-w-10 text-center">{safePage} / {totalPages}</span>
          <button type="button" onClick={() => setPage(Math.min(totalPages, safePage + 1))} disabled={safePage >= totalPages} className="rounded border border-purple-100 px-2 py-1 disabled:opacity-40">Next ›</button>
        </div>
      </footer>
    </div>
  );
}
