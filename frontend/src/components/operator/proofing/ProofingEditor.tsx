import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Crop,
  Expand,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Upload,
  UserRoundSearch,
  X,
} from "lucide-react";
import api from "../../../utils/api";
import { cn } from "../../../lib/utils";
import type { DetailStudent, ReviewStatus } from "./proofingTypes";
import { CropOverlay } from "../manual-review/CropOverlay";
import type { CropBox } from "../manual-review/types";

interface ProofingEditorProps {
  orderId: number;
  student: DetailStudent | null;
  status: ReviewStatus | null;
  onRefresh: () => Promise<void>;
}

const initialCrop: CropBox = { x: 20, y: 8, w: 60, h: 72 };

export default function ProofingEditor({ orderId, student, status, onRefresh }: ProofingEditorProps) {
  const [crop, setCrop] = useState<CropBox>(initialCrop);
  const [side, setSide] = useState<"front" | "back">("front");
  const [zoom, setZoom] = useState(100);
  const [editorOpen, setEditorOpen] = useState(false);
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSide("front");
    setZoom(100);
    setCrop(initialCrop);
    setEditorOpen(false);
    setError(null);
    setMessage(null);
  }, [student?.id]);

  useEffect(() => {
    if (!editorOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loadingAction) setEditorOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editorOpen, loadingAction]);

  if (!student || !status) {
    return (
      <aside className="flex w-[340px] shrink-0 flex-col border-l border-purple-100 bg-white">
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          <UserRoundSearch size={22} className="text-purple-300" />
          <p className="text-xs font-semibold text-slate-700">Select an ID to review</p>
          <p className="text-[10px] text-slate-400">The rendered ID and review actions will appear here.</p>
        </div>
      </aside>
    );
  }

  const backPhotoUrl = student.processed_photo_back_url ?? student.processed_photo_back ?? null;
  const displayPhotoUrl = side === "back" ? backPhotoUrl : student.processed_photo_url;

  const runAction = async (key: string, action: () => Promise<void>, successMessage: string) => {
    setLoadingAction(key);
    setError(null);
    setMessage(null);
    try {
      await action();
      await onRefresh();
      setMessage(successMessage);
    } catch (actionError: any) {
      setError(actionError.response?.data?.error || actionError.message || "Could not update this ID.");
    } finally {
      setLoadingAction(null);
    }
  };

  const applyCrop = async () => {
    if (!student.original_photo_url) {
      setError("This ID does not have an original photo to crop.");
      return;
    }
    await runAction("crop", async () => {
      const image = new Image();
      image.src = student.original_photo_url!;
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("The original photo could not be loaded."));
      });
      const body = new FormData();
      body.append("crop_x", String(Math.round((crop.x / 100) * image.naturalWidth)));
      body.append("crop_y", String(Math.round((crop.y / 100) * image.naturalHeight)));
      body.append("crop_width", String(Math.round((crop.w / 100) * image.naturalWidth)));
      body.append("crop_height", String(Math.round((crop.h / 100) * image.naturalHeight)));
      await api.post(`/orders/${orderId}/students/${student.id}/manual-crop/`, body);
    }, "Crop saved. Review the rendered ID, then mark it reviewed.");
  };

  const replacePhoto = async (file: File) => {
    await runAction("replace", async () => {
      const body = new FormData();
      body.append("student_id", String(student.id));
      body.append("photo", file);
      await api.post(`/orders/${orderId}/students/manual-link/`, body, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      await api.post(`/students/${student.id}/process-linked/`);
    }, "Replacement photo uploaded and queued for processing.");
  };

  const retryProcessing = () => runAction("retry", async () => {
    await api.post(`/students/${student.id}/reprocess/`);
  }, "Processing restarted. The rendered ID will update when the new proof is ready.");

  const sendToManualReview = () => runAction("manual", async () => {
    await api.post(`/students/${student.id}/send-to-manual-review/`);
  }, "Sent to Manual Review.");

  const markReviewed = () => runAction("reviewed", async () => {
    await api.post(`/students/${student.id}/mark-reviewed/`);
  }, "Marked as reviewed.");

  const statusStyle: Record<ReviewStatus, string> = {
    awaiting_review: "border-slate-200 bg-slate-50 text-slate-600",
    revision_requested: "border-red-200 bg-red-50 text-red-700",
    reviewed: "border-blue-200 bg-blue-50 text-blue-700",
    approved: "border-green-200 bg-green-50 text-green-700",
  };
  const statusLabel: Record<ReviewStatus, string> = {
    awaiting_review: "Awaiting review",
    revision_requested: "Revision requested",
    reviewed: "Reviewed",
    approved: "Approved by client",
  };
  const busy = loadingAction !== null;

  return (
    <>
      <aside className="flex w-[340px] shrink-0 flex-col overflow-hidden border-l border-purple-100 bg-white">
        <div className="border-b border-purple-100 px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="truncate text-xs font-bold text-slate-900">{student.full_name}</h2>
              <p className="mt-0.5 truncate text-[9px] text-slate-500">{student.student_id} · {student.grade_level}{student.section ? ` · ${student.section}` : ""}</p>
            </div>
            <span className={cn("shrink-0 rounded-full border px-2 py-1 text-[8px] font-semibold", statusStyle[status])}>{statusLabel[status]}</span>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center rounded-lg border border-purple-100 bg-purple-50 p-0.5">
              <button type="button" onClick={() => setSide("front")} className={cn("rounded-md px-3 py-1.5 text-[9px] font-semibold", side === "front" ? "bg-purple-600 text-white shadow-sm" : "text-purple-700 hover:bg-white")}>Front</button>
              <button type="button" onClick={() => setSide("back")} title="Show back side" className={cn("rounded-md px-3 py-1.5 text-[9px] font-semibold", side === "back" ? "bg-purple-600 text-white shadow-sm" : "text-purple-700 hover:bg-white")}>Back</button>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-purple-100 bg-white p-0.5">
              <button type="button" aria-label="Zoom out" onClick={() => setZoom(value => Math.max(60, value - 10))} className="grid size-7 place-items-center rounded-md text-slate-600 hover:bg-purple-50"><Minus size={12} /></button>
              <span className="min-w-9 text-center text-[8px] text-slate-500">{zoom}%</span>
              <button type="button" aria-label="Zoom in" onClick={() => setZoom(value => Math.min(150, value + 10))} className="grid size-7 place-items-center rounded-md text-slate-600 hover:bg-purple-50"><Plus size={12} /></button>
              <button type="button" aria-label="Fit ID to preview" onClick={() => setZoom(100)} className="grid size-7 place-items-center rounded-md text-slate-600 hover:bg-purple-50"><Expand size={12} /></button>
            </div>
          </div>

          <div className="flex min-h-64 flex-1 items-center justify-center overflow-hidden rounded-xl border border-purple-100 bg-[#f5f3ff] p-4">
            {displayPhotoUrl ? (
              <div className="w-full max-w-[220px] aspect-[638/1012] overflow-hidden rounded-md bg-white shadow-md">
                <img src={displayPhotoUrl} alt={`${student.full_name} ${side} ID`} className="h-full w-full object-contain transition-transform" style={{ transform: `scale(${zoom / 100})` }} />
              </div>
            ) : (
              <div className="flex max-w-56 flex-col items-center gap-2 rounded-lg border border-dashed border-purple-200 bg-white p-5 text-center">
                <AlertTriangle size={20} className="text-amber-500" />
                <p className="text-[10px] font-semibold text-slate-700">{side === "back" ? "No back side rendered" : "ID preview is not available"}</p>
                <p className="text-[9px] text-slate-500">{student.fail_reason || "Retry processing or replace the photo from the editor."}</p>
              </div>
            )}
          </div>

          {student.client_revision_reason && (
            <div className={cn("rounded-lg border p-2.5", student.client_revision_active ? "border-red-100 bg-red-50" : "border-slate-100 bg-slate-50")}>
              <div className={cn("mb-1 flex items-center gap-1 text-[8px] font-bold uppercase tracking-wide", student.client_revision_active ? "text-red-700" : "text-slate-500")}><AlertTriangle size={10} /> Client revision note</div>
              <p className="whitespace-pre-wrap text-[9px] leading-snug text-slate-700">{student.client_revision_reason}</p>
            </div>
          )}

          <button type="button" onClick={() => { setError(null); setEditorOpen(true); }} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-purple-200 bg-white py-2 text-[9px] font-semibold text-purple-700 hover:bg-purple-50">
            <Crop size={11} /> Edit Photo
          </button>
          {error && <p role="alert" className="rounded-md border border-red-100 bg-red-50 p-2 text-[9px] text-red-700">{error}</p>}
          {message && <p role="status" className="rounded-md border border-green-100 bg-green-50 p-2 text-[9px] text-green-700">{message}</p>}
        </div>

        <div className="border-t border-purple-100 p-3">
          <button type="button" onClick={markReviewed} disabled={busy || student.photo_status !== "PROCESSED" || !student.processed_photo_url}
            className="flex w-full items-center justify-center gap-1.5 rounded-md bg-purple-600 py-2.5 text-[9px] font-bold text-white hover:bg-purple-700 disabled:cursor-not-allowed disabled:bg-purple-200">
            {loadingAction === "reviewed" ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />}
            {student.client_revision_active ? "Fix and Mark Reviewed" : "Mark Reviewed"}
          </button>
          {student.photo_status !== "PROCESSED" && <p className="mt-1.5 text-center text-[8px] text-slate-400">A processed proof is required before this can be marked reviewed.</p>}
        </div>
      </aside>

      {editorOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setEditorOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="proofing-editor-title" className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-purple-100 bg-white shadow-2xl">
            <header className="flex shrink-0 items-center justify-between border-b border-purple-100 px-4 py-3">
              <div className="min-w-0">
                <h2 id="proofing-editor-title" className="text-xs font-bold text-slate-900">Edit photo · {student.full_name}</h2>
                <p className="text-[9px] text-slate-500">Adjust the source photo or run a processing action for this ID.</p>
              </div>
              <button type="button" aria-label="Close editor" onClick={() => setEditorOpen(false)} disabled={busy} className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-purple-50 disabled:opacity-40"><X size={15} /></button>
            </header>

            <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_300px]">
              <div className="flex min-h-64 items-center justify-center bg-slate-950 p-4 sm:p-6">
                {student.original_photo_url ? (
                  <div className="relative h-[min(58vh,560px)] w-full max-w-[420px] overflow-hidden rounded-md bg-slate-800">
                    <img src={student.original_photo_url} alt={`${student.full_name} source photo`} className="h-full w-full object-contain" />
                    <CropOverlay crop={crop} onChange={setCrop} />
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-600 px-6 py-12 text-center text-[10px] text-slate-300">No original photo is available to crop.</div>
                )}
              </div>

              <div className="space-y-3 p-3 sm:p-4">
                <section className="rounded-lg border border-purple-100 p-3">
                  <h3 className="mb-2 flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-700"><Crop size={11} className="text-purple-600" /> Adjust photo crop</h3>
                  <div className="grid grid-cols-2 gap-2">
                    {([ ["X", "x"], ["Y", "y"], ["Width", "w"], ["Height", "h"] ] as const).map(([label, field]) => (
                      <label key={field} className="text-[8px] font-medium text-slate-500">{label}
                        <input type="number" min={0} max={100} value={crop[field]} onChange={event => setCrop(current => ({ ...current, [field]: Math.max(0, Math.min(100, Number(event.target.value) || 0)) }))} className="mt-1 w-full rounded-md border border-purple-100 px-2 py-1.5 text-[9px] text-slate-800 outline-none focus:border-purple-400" />
                      </label>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[8px] text-slate-400">Coordinates are percentages of the source photo.</p>
                  <button type="button" onClick={applyCrop} disabled={busy || !student.original_photo_url} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md bg-purple-600 py-2 text-[9px] font-semibold text-white hover:bg-purple-700 disabled:opacity-50">
                    {loadingAction === "crop" ? <Loader2 size={11} className="animate-spin" /> : <Crop size={11} />} Save Crop
                  </button>
                </section>

                <section className="rounded-lg border border-purple-100 p-3">
                  <h3 className="mb-2 text-[9px] font-bold uppercase tracking-wide text-slate-700">Photo actions</h3>
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void replacePhoto(file);
                  }} />
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="flex items-center justify-center gap-1 rounded-md border border-purple-200 py-2 text-[8px] font-semibold text-purple-700 hover:bg-purple-50 disabled:opacity-50">
                      {loadingAction === "replace" ? <Loader2 size={10} className="animate-spin" /> : <Upload size={10} />} Replace photo
                    </button>
                    <button type="button" onClick={retryProcessing} disabled={busy || !student.original_photo_url} className="flex items-center justify-center gap-1 rounded-md border border-purple-200 py-2 text-[8px] font-semibold text-purple-700 hover:bg-purple-50 disabled:opacity-50">
                      {loadingAction === "retry" ? <Loader2 size={10} className="animate-spin" /> : <RefreshCw size={10} />} Retry
                    </button>
                  </div>
                  <button type="button" onClick={sendToManualReview} disabled={busy} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-amber-200 py-2 text-[8px] font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50">
                    {loadingAction === "manual" ? <Loader2 size={10} className="animate-spin" /> : <UserRoundSearch size={10} />} Send to Manual Review
                  </button>
                </section>
                {error && <p role="alert" className="rounded-md border border-red-100 bg-red-50 p-2 text-[9px] text-red-700">{error}</p>}
                {message && <p role="status" className="rounded-md border border-green-100 bg-green-50 p-2 text-[9px] text-green-700">{message}</p>}
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
