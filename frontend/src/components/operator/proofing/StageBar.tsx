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
        <div className="w-full min-w-[360px] max-w-[620px]">
            <ol className="flex w-full items-center justify-center gap-2 whitespace-nowrap" aria-label={`Proofing progress: ${labels[idx]}`}>
                {labels.map((stage, i) => (
                    <li key={stage} className="flex shrink-0 items-center gap-2">
                        {i > 0 && (
                            <span aria-hidden="true" className={cn("h-0.5 w-7 shrink-0 transition-colors sm:w-9", i <= idx ? "bg-purple-300" : "bg-slate-200")} />
                        )}
                        <span
                            aria-current={i === idx ? "step" : undefined}
                            className={cn(
                                "rounded-full px-2.5 py-1 text-[10px] transition-colors sm:text-[11px]",
                                i === idx
                                    ? "bg-purple-100 font-bold text-purple-700"
                                    : i < idx
                                        ? "font-medium text-purple-700"
                                        : "font-medium text-slate-600",
                            )}
                        >
                            {stage}
                        </span>
                    </li>
                ))}
            </ol>
        </div>
    );
}
