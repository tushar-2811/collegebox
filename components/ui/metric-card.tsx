import { ChevronRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function MetricCard({
  label,
  value,
  detail,
  accent,
  icon: Icon,
  href,
}: {
  label: string;
  value: string;
  detail: string;
  accent?: "berry" | "indigo" | "mint" | "sun";
  icon?: LucideIcon;
  // Makes the whole card a link, e.g. to the classes behind the number.
  href?: string;
}) {
  const body = (
    <>
      <div className="metric-label">
        <span>{label}</span>
        {Icon ? <Icon aria-hidden="true" size={18} strokeWidth={1.9} /> : null}
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-detail">{detail}{href ? <ChevronRight className="metric-arrow" aria-hidden size={16} /> : null}</div>
    </>
  );
  if (href) return <Link className={cn("metric-card metric-link", accent)} href={href}>{body}</Link>;
  return <article className={cn("metric-card", accent)}>{body}</article>;
}
