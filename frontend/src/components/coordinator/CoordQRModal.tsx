import { X, QrCode, Printer } from 'lucide-react'
import { getInitials, getHue } from './coordinatorTypes'

interface QRSubject {
    id: number
    full_name: string
    student_id: string
    grade_level: string
    qr_code_url?: string
}

interface CoordQRModalProps {
    subject: QRSubject
    onClose: () => void
}

function Avatar({ name, id, size = 36 }: { name: string; id: number; size?: number }) {
    const hue = getHue(id)
    return (
        <div
            className="rounded-full flex items-center justify-center text-white font-bold shrink-0"
            style={{
                width: size,
                height: size,
                fontSize: size * 0.33,
                background: `hsl(${hue}, 55%, 48%)`,
            }}>
            {getInitials(name)}
        </div>
    )
}

export default function CoordQRModal({ subject, onClose }: CoordQRModalProps) {
    const printQR = () => {
        if (!subject.qr_code_url) return
        const printWindow = window.open('', '_blank')
        if (!printWindow) return
        printWindow.opener = null

        const print = () => {
            printWindow.focus()
            printWindow.print()
        }
        const image = printWindow.document.createElement('img')
        image.alt = `QR code for ${subject.full_name}`
        image.style.width = '280px'
        image.style.height = '280px'
        image.style.objectFit = 'contain'
        image.onload = print

        const title = printWindow.document.createElement('h1')
        title.textContent = subject.full_name
        title.style.font = '600 20px system-ui, sans-serif'
        title.style.textAlign = 'center'

        const studentId = printWindow.document.createElement('p')
        studentId.textContent = subject.student_id
        studentId.style.font = '14px system-ui, sans-serif'
        studentId.style.textAlign = 'center'

        printWindow.document.title = `QR Code · ${subject.full_name}`
        printWindow.document.body.style.cssText = 'min-height:100vh;margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:system-ui,sans-serif;'
        printWindow.document.body.append(title, image, studentId)
        image.src = subject.qr_code_url
        if (image.complete && image.naturalWidth > 0) print()
    }

    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
            <div className="absolute inset-0 bg-[rgba(15,23,42,0.5)] backdrop-blur-[3px]" onClick={onClose} />
            <div className="relative bg-white w-full sm:w-[360px] sm:rounded-2xl rounded-t-2xl shadow-[0_20px_60px_rgba(0,0,0,0.2)] overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-[#f1f5f9]">
                    <div className="flex items-center gap-2">
                        <div className="flex size-8 items-center justify-center rounded-lg bg-blue-100">
                            <QrCode size={14} className="text-blue-700" />
                        </div>
                        <h3 className="text-sm font-bold text-[var(--text-h)]">Subject QR Code</h3>
                    </div>
                    <button type="button" aria-label="Close QR code" onClick={onClose} className="flex size-9 items-center justify-center rounded-lg transition-colors hover:bg-blue-50">
                        <X size={16} className="text-[var(--text)]" />
                    </button>
                </div>

                <div className="flex flex-col items-center gap-5 px-6 py-7">
                    {/* Subject info strip */}
                    <div className="flex w-full items-center gap-3 self-start rounded-xl border border-blue-100 bg-blue-50 px-4 py-3">
                        <Avatar name={subject.full_name} id={subject.id} size={44} />
                        <div>
                            <div className="text-sm font-bold text-[var(--text-h)]">{subject.full_name}</div>
                            <div className="text-xs text-[var(--text)]">{subject.student_id} · {subject.grade_level}</div>
                        </div>
                    </div>

                    {/* QR code */}
                    <div className="flex items-center justify-center rounded-2xl border-[3px] border-blue-300 bg-white p-4 shadow-sm">
                        {subject.qr_code_url ? (
                            <img
                                src={subject.qr_code_url}
                                alt={`QR code for ${subject.full_name}`}
                                className="size-48 object-contain"
                            />
                        ) : (
                            <div className="flex size-48 flex-col items-center justify-center gap-2">
                                <QrCode size={48} className="text-blue-300" />
                                <p className="text-center text-xs text-[var(--text)]">QR code not yet generated</p>
                            </div>
                        )}
                    </div>

                    <div className="flex flex-col items-center gap-1">
                        <p className="text-sm font-semibold text-[var(--text-h)]">Show this screen to the photographer</p>
                        <p className="text-xs text-[var(--text)]">Scan QR to auto-attach subject record</p>
                    </div>

                    <div className="grid w-full grid-cols-2 gap-2">
                    <button type="button" onClick={printQR} disabled={!subject.qr_code_url}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-blue-200 bg-white px-3 text-sm font-semibold text-blue-800 transition-colors hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50">
                        <Printer size={15} /> Print QR
                    </button>
                    <button type="button" onClick={onClose}
                        className="min-h-11 rounded-lg bg-blue-700 px-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800">
                        Done
                    </button>
                    </div>
                </div>
            </div>
        </div>
    )
}
