import { cn } from "../../../lib/utils";
import type { OperatorOrderStatus } from "./proofingTypes";

interface StageBarProps {
    status: OperatorOrderStatus;
    submittedForClient?: boolean;
}

const labels = ["Operator review", "Client approval", "Printing", "Completed"];

export default function StageBar({ status, submittedForClient = false }: StageBarProps) {
    const idx = status === "COMPLETED" ? 3
        : status === "PRINTING" ? 2
            : status === "APPROVED" || submittedForClient ? 1
                : 0;
    return (
        <div className="w-full min-w-[280px] max-w-[560px]">
            <div className="flex items-center gap-1.5" aria-label={`Proofing progress: ${labels[idx]}`}>
                {labels.map((stage, i) => (
                    <div
                        key={stage}
                        className={cn("h-1.5 flex-1 rounded-full transition-colors", i <= idx ? "bg-purple-500" : "bg-slate-200")}
                    />
                ))}
            </div>
            <div className="mt-1 flex items-center justify-between gap-1">
                {labels.map((stage, i) => (
                    <span key={stage} className={cn("whitespace-nowrap text-[8px] font-medium", i <= idx ? "text-purple-700" : "text-slate-400")}>
                        {stage}
                    </span>
                ))}
            </div>
        </div>
    );
}
