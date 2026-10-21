import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function MetricCard({
  label,
  value,
  detail,
  accent,
  icon: Icon,
}: {
  label: string;
  value: string;
  detail: string;
  accent?: "berry" | "indigo" | "mint" | "sun";
  icon?: LucideIcon;
}) {
  return (
    <article className={cn("metric-card", accent)}>
      <div className="metric-label">
        <span>{label}</span>
        {Icon ? <Icon aria-hidden="true" size={18} strokeWidth={1.9} /> : null}
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-detail">{detail}</div>
    </article>
  );
}
