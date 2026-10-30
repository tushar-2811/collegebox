// How far a student is from the college's attendance minimum: how many more classes they can miss and stay at or
// above it, or how many classes in a row they must attend to get back to it. Whole-number maths avoids rounding
// surprises at the boundary (e.g. exactly 75%).

export const DEFAULT_MINIMUM_ATTENDANCE = 75;

export type AttendanceBuffer =
  | { kind: "above"; canMiss: number }
  | { kind: "below"; mustAttend: number }
  // At a 100% minimum, one absence can never be made up.
  | { kind: "unreachable" };

export function attendanceBuffer(present: number, total: number, minimumPercent: number = DEFAULT_MINIMUM_ATTENDANCE): AttendanceBuffer | null {
  if (total <= 0 || present < 0 || present > total) return null;
  const minimum = Math.min(100, Math.max(1, Math.round(minimumPercent)));
  // present / (total + k) >= minimum / 100  ⇔  k <= (100·present − minimum·total) / minimum
  const slack = 100 * present - minimum * total;
  if (slack >= 0) return { kind: "above", canMiss: Math.floor(slack / minimum) };
  if (minimum === 100) return { kind: "unreachable" };
  // (present + x) / (total + x) >= minimum / 100  ⇔  x >= (minimum·total − 100·present) / (100 − minimum)
  return { kind: "below", mustAttend: Math.ceil(-slack / (100 - minimum)) };
}

// One short line for the student, e.g. "You can miss 2 more" or "Attend the next 4 to reach 75%".
export function bufferText(buffer: AttendanceBuffer | null, minimumPercent: number = DEFAULT_MINIMUM_ATTENDANCE) {
  if (!buffer) return null;
  if (buffer.kind === "unreachable") return `Can't reach ${minimumPercent}% this semester`;
  if (buffer.kind === "below") return `Attend the next ${buffer.mustAttend} ${buffer.mustAttend === 1 ? "class" : "classes"} to reach ${minimumPercent}%`;
  if (buffer.canMiss === 0) return "At the limit: don't miss the next class";
  return `You can miss ${buffer.canMiss} more and stay at ${minimumPercent}% or above`;
}

export type GoalTone = "ok" | "warning" | "danger";

// The goal card's two lines and colour, e.g. "3 classes to spare" / "You can miss 3 and stay at 75% or above.".
export function goalSummary(buffer: AttendanceBuffer | null, minimumPercent: number = DEFAULT_MINIMUM_ATTENDANCE): { headline: string; sub: string; tone: GoalTone } | null {
  if (!buffer) return null;
  const classes = (count: number) => `${count} ${count === 1 ? "class" : "classes"}`;
  if (buffer.kind === "unreachable") return { headline: `${minimumPercent}% is out of reach`, sub: "Talk to your teacher about this semester.", tone: "danger" };
  if (buffer.kind === "below") return { headline: `Attend the next ${buffer.mustAttend}`, sub: `${buffer.mustAttend === 1 ? "class" : "classes in a row"} to get back to ${minimumPercent}%.`, tone: "danger" };
  if (buffer.canMiss === 0) return { headline: "No classes to spare", sub: `Don't miss the next one to stay at ${minimumPercent}%.`, tone: "warning" };
  return { headline: `${classes(buffer.canMiss)} to spare`, sub: `You can miss ${buffer.canMiss} and stay at ${minimumPercent}% or above.`, tone: buffer.canMiss === 1 ? "warning" : "ok" };
}

// A few words for a subject in the goal card's watch list.
export function goalShortText(buffer: AttendanceBuffer, minimumPercent: number = DEFAULT_MINIMUM_ATTENDANCE) {
  if (buffer.kind === "unreachable") return `Can't reach ${minimumPercent}%`;
  if (buffer.kind === "below") return `Attend next ${buffer.mustAttend}`;
  return buffer.canMiss === 0 ? "At the limit" : `Can miss ${buffer.canMiss}`;
}
