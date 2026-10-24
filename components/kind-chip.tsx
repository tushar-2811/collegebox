import type { SessionType } from "@/lib/db/models";
import { sessionKindLabel, sessionTypeOf } from "@/lib/domain/lab-groups";
import { cn } from "@/lib/utils";

// "Lecture" or "Lab · G1" chip; labs use a distinct colour and the text says it too (never colour alone).
export function KindChip({ sessionType, labGroupName }: { sessionType?: SessionType | null; labGroupName?: string | null }) {
  return <span className={cn("kind-chip", sessionTypeOf({ sessionType }) === "LAB" && "lab")}>{sessionKindLabel({ sessionType, labGroupName })}</span>;
}
