import { attendanceStatusPresentation, type ChipStatus } from "@/lib/design/status";
import { cn } from "@/lib/utils";

export function StatusChip({
  status,
  compact = false,
  className,
}: {
  status: ChipStatus;
  compact?: boolean;
  className?: string;
}) {
  const presentation = attendanceStatusPresentation[status];
  const Icon = presentation.icon;

  return (
    <span className={cn("status-chip", presentation.tone, className)}>
      <Icon aria-hidden="true" size={14} strokeWidth={2.2} />
      {compact ? presentation.shortLabel : presentation.label}
    </span>
  );
}
