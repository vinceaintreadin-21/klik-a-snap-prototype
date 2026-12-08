import ViewModeToggle, { type ViewMode } from "../../components/shared/ViewModeToggle";
import OperatorOrderTable from "../../components/operator/OperatorOrderTable";
import { useState, useEffect, useRef, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { Search } from "lucide-react";
import {
  type ExportOrder,
  isExportEnabled,
  getOrderStatus,
  getInstitutionName,
  getBatchRef,
  getSubjectTotalCount,
} from "../../components/operator/exports/exportTypes";
import { fetchExportOrders } from "../../utils/exportApi";
import { OrderExportDetail } from "../../components/operator/exports/OrderExportDetail";
import { OrderCard } from "../../components/operator/exports/OrderCard";
import { cn } from "../../lib/utils";

type FilterKey = "all" | "ready" | "not_ready" | "exported";
type SectionKey = Exclude<FilterKey, "all">;

const sections: { key: SectionKey; title: string }[] = [
  { key: "ready", title: "Ready to export" },
  { key: "not_ready", title: "Not ready yet" },
  { key: "exported", title: "Already exported" },
];

function getSection(order: ExportOrder): SectionKey {
  const status = getOrderStatus(order);
  if (status === "completed") return "exported";
  return isExportEnabled(status) ? "ready" : "not_ready";
}

const statusColors = (order: ExportOrder) => {
  const status = getOrderStatus(order);
  if (status === "completed") return "bg-green-100 text-green-800";
  if (status === "approved") return "bg-green-100 text-green-800";
  if (status === "printing") return "bg-orange-100 text-orange-800";
  if (status === "proofing" || status === "awaiting_approval") return "bg-violet-100 text-violet-800";
  return "bg-blue-100 text-blue-800";
};

function actionLabel(order: ExportOrder) {
  const status = getOrderStatus(order);
  if (status === "completed") return "Download Again";
  return isExportEnabled(status) ? "Export" : "View";
}

export function ExportView() {
  const location = useLocation();
  const [orders, setOrders] = useState<ExportOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedOrder, setSelectedOrder] = useState<ExportOrder | null>(null);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<ViewMode>("grid");
  const openedFromProofing = useRef(false);

  useEffect(() => {
    fetchExportOrders()
      .then((data) => setOrders(data || []))
      .catch((err) => setError(err.message || "Failed to fetch orders"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (openedFromProofing.current || loading) return;
    const orderId = (location.state as { orderId?: number | string } | null)?.orderId;
    if (!orderId) return;
    const match = orders.find(order => String(order.id) === String(orderId));
    if (match) {
      openedFromProofing.current = true;
      setSelectedOrder(match);
    }
  }, [location.state, orders, loading]);

  const query = search.trim().toLowerCase();
  const filteredOrders = useMemo(() => orders.filter(order => {
    if (filter !== "all" && getSection(order) !== filter) return false;
    if (!query) return true;
    return getInstitutionName(order).toLowerCase().includes(query)
      || String(order.id || "").toLowerCase().includes(query)
      || getBatchRef(order).toLowerCase().includes(query);
  }), [orders, filter, query]);

  const counts = useMemo(() => ({
    all: orders.length,
    ready: orders.filter(order => getSection(order) === "ready").length,
    not_ready: orders.filter(order => getSection(order) === "not_ready").length,
    exported: orders.filter(order => getSection(order) === "exported").length,
  }), [orders]);

  if (selectedOrder) {
    return <OrderExportDetail
      order={selectedOrder}
      onBack={() => setSelectedOrder(null)}
      onOrderStatusChanged={nextStatus => {
        setOrders(current => current.map(order => String(order.id) === String(selectedOrder.id)
          ? { ...order, status: nextStatus }
          : order));
        setSelectedOrder(current => current && String(current.id) === String(selectedOrder.id)
          ? { ...current, status: nextStatus }
          : current);
      }}
    />;
  }

  const tabs: { key: FilterKey; label: string }[] = [
    { key: "all", label: "All" },
    { key: "ready", label: "Ready to export" },
    { key: "not_ready", label: "Not ready" },
    { key: "exported", label: "Exported" },
  ];

  return (
    <div className="flex h-[calc(100vh-60px)] flex-col bg-[#f5f3ff]">
      <header className="sticky top-0 z-10 border-b border-purple-100 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-3 px-5 py-3 lg:px-8">
          <h1 className="mr-1 text-[15px] font-semibold text-slate-900">Export</h1>
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {tabs.map(tab => (
              <button key={tab.key} type="button" onClick={() => setFilter(tab.key)} className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-medium transition-colors",
                filter === tab.key ? "border-purple-600 bg-purple-600 text-white" : "border-purple-100 bg-white text-slate-600 hover:bg-purple-50",
              )}>
                {tab.label}<span className="opacity-75">{counts[tab.key]}</span>
              </button>
            ))}
          </div>
          <div className="relative w-44 shrink-0 sm:w-52">
            <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" placeholder="Search order ID or client" value={search} onChange={event => setSearch(event.target.value)} className="w-full rounded-lg border border-purple-100 bg-white py-2 pl-8 pr-3 text-[10px] outline-none transition-all placeholder:text-slate-400 focus:border-purple-300 focus:ring-2 focus:ring-purple-100" />
          </div>
          <ViewModeToggle value={view} onChange={setView} variant="purple" />
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-5 py-5 lg:px-8">
        <div className="mx-auto w-full max-w-6xl space-y-5">
          {loading && <div className="py-16 text-center text-sm text-slate-400">Loading orders...</div>}
          {error && <div className="py-16 text-center text-sm text-red-500">{error}</div>}
          {!loading && !error && filteredOrders.length === 0 && <div className="rounded-xl border border-purple-100 bg-white py-16 text-center text-sm text-slate-400">No orders match this view.</div>}

          {!loading && !error && sections.map(section => {
            const sectionOrders = filteredOrders.filter(order => getSection(order) === section.key);
            if (sectionOrders.length === 0) return null;

            return (
              <section key={section.key} aria-labelledby={`export-${section.key}`}>
                <h2 id={`export-${section.key}`} className="mb-2 text-[12px] font-semibold text-violet-900">
                  {section.title} <span className="font-normal text-slate-500">({sectionOrders.length})</span>
                </h2>
                {view === "grid" ? (
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                    {sectionOrders.map(order => <OrderCard key={order.id} order={order} onSelect={setSelectedOrder} />)}
                  </div>
                ) : (
                  <OperatorOrderTable
                    orders={sectionOrders}
                    onSelect={setSelectedOrder}
                    actionLabel={actionLabel}
                    renderDetail={order => `${getBatchRef(order)} · ${getSubjectTotalCount(order).toLocaleString()} IDs`}
                    renderStatus={order => getOrderStatus(order).replaceAll("_", " ")}
                    statusClassName={statusColors}
                    headerClassName="bg-purple-100 text-purple-800"
                  />
                )}
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}
