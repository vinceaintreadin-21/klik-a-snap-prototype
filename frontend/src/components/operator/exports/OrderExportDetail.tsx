import { useState, useEffect } from "react";
import { ChevronLeft, Package, Download, Lock, AlertTriangle, Users, Calendar, CheckCircle2, Eye, Clock, Loader2, Printer } from "lucide-react";
import {
  type ExportOrder,
  type ExportSubject,
  isExportEnabled,
  getDisabledReason,
  getOrderStatus,
  getInstitutionName,
  getSubjectTotalCount,
} from "./exportTypes";
import { fetchOrderSubjects, downloadPrintSheets, downloadPrintSheetsPdf } from "../../../utils/exportApi";
import { StudentTable } from "./StudentTable";
import { cn } from "../../../lib/utils";
import api from "../../../utils/api";

interface OrderExportDetailProps {
  order: ExportOrder;
  onBack: () => void;
  onOrderStatusChanged?: (status: string) => void;
}

const APPROVAL_CONFIG = {
  completed: { label: "Completed", color: "text-emerald-700", bg: "bg-emerald-50 border-emerald-200", icon: CheckCircle2 },
  approved: { label: "Approved", color: "text-emerald-700", bg: "bg-emerald-50 border-emerald-200", icon: CheckCircle2 },
  printing: { label: "Printing", color: "text-orange-700", bg: "bg-orange-50 border-orange-200", icon: Printer },
  proofing: { label: "Proofing", color: "text-violet-700", bg: "bg-violet-50 border-violet-200", icon: Eye },
  processing: { label: "Processing", color: "text-blue-700", bg: "bg-blue-50 border-blue-200", icon: Loader2 },
  awaiting_approval: { label: "Awaiting Approval", color: "text-amber-700", bg: "bg-amber-50 border-amber-200", icon: Clock },
  reviewing: { label: "Reviewing", color: "text-gray-600", bg: "bg-gray-50 border-gray-200", icon: Eye },
};

export function OrderExportDetail({ order, onBack, onOrderStatusChanged }: OrderExportDetailProps) {
  const [subjects, setSubjects] = useState<ExportSubject[]>(order.students || []);
  const [loadingSubjects, setLoadingSubjects] = useState<boolean>(!order.students?.length);
  const [subjectError, setSubjectError] = useState<string | null>(null);

  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const [isDownloadingSheets, setIsDownloadingSheets] = useState(false);
  const [sheetDownloadError, setSheetDownloadError] = useState<string | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);

  const [status, setStatus] = useState(() => getOrderStatus(order));
  const enabled = isExportEnabled(status);
  const cfg = APPROVAL_CONFIG[status as keyof typeof APPROVAL_CONFIG] || APPROVAL_CONFIG.reviewing;

  const schoolName = getInstitutionName(order);
  const totalSubjects = getSubjectTotalCount(order);

  useEffect(() => {
    setStatus(getOrderStatus(order));
  }, [order.id, order.status]);

  const updateStatus = (nextStatus: string) => {
    setStatus(nextStatus.toLowerCase());
    onOrderStatusChanged?.(nextStatus);
  };

  const handleCompleteOrder = async () => {
    setIsCompleting(true);
    setCompleteError(null);
    try {
      const response = await api.post(`/orders/${order.id}/complete/`, { expected_status: "PRINTING" });
      updateStatus(response.data.status || "COMPLETED");
    } catch (error: any) {
      setCompleteError(error.response?.data?.error || "Could not mark this order complete.");
    } finally {
      setIsCompleting(false);
    }
  };

  // Fetch subjects from backend on component mount
  useEffect(() => {
    if (order.id) {
      setLoadingSubjects(true);
      fetchOrderSubjects(order.id)
        .then((data) => {
          setSubjects(data);
          setSubjectError(null);
        })
        .catch((err: any) => {
          setSubjectError(err.message || "Failed to load subjects");
        })
        .finally(() => setLoadingSubjects(false));
    }
  }, [order.id]);

  const processed = subjects.filter((s) => s.photo_status === "PROCESSED");
  const printSheetCount = Math.ceil(processed.length / 5);
  const manualCount = subjects.filter((s) => s.photo_status === "MANUAL_REVIEW").length;
  const approvedBy = order.approved_by || order.approvedBy;

  const handleDownloadPngSheets = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      await downloadPrintSheets(String(order.id));
      if (status === "approved") updateStatus("PRINTING");
    } catch (err: any) {
      setDownloadError(err.message || "Failed to download ZIP archive");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleDownloadPrintSheets = async () => {
    setIsDownloadingSheets(true);
    setSheetDownloadError(null);
    try {
      await downloadPrintSheetsPdf(String(order.id));
      if (status === "approved") updateStatus("PRINTING");
    } catch (err: any) {
      setSheetDownloadError(err.message || "Failed to download print sheets");
    } finally {
      setIsDownloadingSheets(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-60px)] flex-col bg-[#f5f3ff]">
      <header className="sticky top-0 z-10 bg-white border-b border-gray-100 shadow-sm">
        <div className="flex items-center gap-3 px-6 py-3">
          <button
            onClick={onBack}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 transition-colors"
          >
            <ChevronLeft size={18} />
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-[15px] font-semibold text-gray-900">{schoolName}</h1>
              <span className="text-[11px] font-medium text-gray-400">#{order.id}</span>
              <span className={cn("flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border", cfg.color, cfg.bg)}>
                <cfg.icon size={9} />
                {cfg.label}
              </span>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-gray-400 mt-0.5">
              <span className="flex items-center gap-1"><Users size={10} />{totalSubjects} subjects</span>
              {order.deadline && <span className="flex items-center gap-1"><Calendar size={10} />Due {order.deadline}</span>}
              {approvedBy && (
                <span className="flex items-center gap-1 text-emerald-600">
                  <CheckCircle2 size={10} />Approved by {approvedBy}
                </span>
              )}
            </div>
          </div>
          {status === "printing" && (
            <button type="button" onClick={handleCompleteOrder} disabled={isCompleting}
              className="flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-[10px] font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60">
              {isCompleting ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
              {isCompleting ? "Completing…" : "Complete Order"}
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-5 py-4 lg:px-7">
        <div className="mx-auto max-w-6xl space-y-3">
          {completeError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[10px] text-red-700">{completeError}</div>}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className={cn("rounded-xl border p-3 flex items-start gap-3", enabled ? "bg-white border-purple-200 shadow-sm" : "bg-slate-50 border-slate-200")}>
            <div className={cn("w-9 h-9 rounded-lg flex items-center justify-center shrink-0", enabled ? "bg-purple-50" : "bg-gray-100")}>
              <Package size={18} className={enabled ? "text-purple-600" : "text-gray-400"} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className={cn("text-[12px] font-semibold", enabled ? "text-slate-900" : "text-gray-500")}>Print Sheets · ZIP of PNGs</h2>
                  <p className={cn("text-[9px] mt-0.5", enabled ? "text-slate-500" : "text-gray-400")}>
                    {enabled ? `${printSheetCount} PNG sheet${printSheetCount === 1 ? "" : "s"} · up to 5 IDs front and back per image` : getDisabledReason(status)}
                  </p>
                </div>
                <button
                  disabled={!enabled || isDownloading}
                  onClick={handleDownloadPngSheets}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-2 rounded-lg text-[10px] font-semibold transition-all shrink-0",
                    enabled && !isDownloading
                      ? "bg-purple-600 hover:bg-purple-700 text-white active:scale-95"
                      : "bg-gray-100 text-gray-400 cursor-not-allowed"
                  )}
                >
                  {enabled ? <Download size={12} /> : <Lock size={12} />}
                  {isDownloading ? "Preparing PNG ZIP..." : "Download PNG ZIP"}
                </button>
              </div>

              {downloadError && (
                <div className="mt-2 p-2 bg-red-50 border border-red-100 text-red-700 text-[9px] rounded-lg">
                  {downloadError}
                </div>
              )}

              {enabled && manualCount > 0 && (
                <div className="mt-2 flex items-start gap-2 p-2 bg-amber-50 border border-amber-100 rounded-lg">
                  <AlertTriangle size={12} className="text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-[9px] text-amber-800">
                    <strong>{manualCount} subject{manualCount > 1 ? "s" : ""}</strong> {manualCount > 1 ? "are" : "is"} in Manual Review and will not be included in the ZIP.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Print Sheets Download */}
          <div className={cn("rounded-xl border p-3 flex items-start gap-3", enabled ? "bg-white border-purple-200 shadow-sm" : "bg-slate-50 border-slate-200")}>
            <div className={cn("w-9 h-9 rounded-lg flex items-center justify-center shrink-0", enabled ? "bg-violet-50" : "bg-gray-100")}>
              <Printer size={18} className={enabled ? "text-violet-600" : "text-gray-400"} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className={cn("text-[12px] font-semibold", enabled ? "text-slate-900" : "text-gray-500")}>Print-Ready Sheets · PDF</h2>
                  <p className={cn("text-[9px] mt-0.5", enabled ? "text-slate-500" : "text-gray-400")}>
                    {enabled
                      ? "One page per 5 IDs · front and back rows for duplex printing"
                      : getDisabledReason(status)}
                  </p>
                </div>
                <button
                  disabled={!enabled || isDownloadingSheets}
                  onClick={handleDownloadPrintSheets}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-2 rounded-lg text-[10px] font-semibold transition-all shrink-0",
                    enabled && !isDownloadingSheets
                      ? "bg-violet-600 hover:bg-violet-700 text-white active:scale-95"
                      : "bg-gray-100 text-gray-400 cursor-not-allowed"
                  )}
                >
                  {enabled ? <Download size={12} /> : <Lock size={12} />}
                  {isDownloadingSheets ? "Preparing PDF..." : "Download PDF"}
                </button>
              </div>
              {sheetDownloadError && (
                <div className="mt-2 p-2 bg-red-50 border border-red-100 text-red-700 text-[9px] rounded-lg">
                  {sheetDownloadError}
                </div>
              )}
            </div>
          </div>
          </div>


          {loadingSubjects ? (
            <div className="rounded-xl border border-purple-100 bg-white py-16 flex flex-col items-center justify-center gap-2 text-sm text-gray-400">
              <Loader2 size={20} className="animate-spin text-blue-600" />
              Loading subject records...
            </div>
          ) : subjectError ? (
            <div className="py-16 text-center text-sm text-red-500">{subjectError}</div>
          ) : (
            <StudentTable subjects={subjects} />
          )}
      </div>
      </main>
    </div>
  );
}
