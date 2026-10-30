// The words of the notifications a student gets when a teacher decides about them. Short enough for a phone's lock
// screen: the subject in the title, what happened and to which classes in the body.

export type NoticeText = { title: string; body: string; url: string; tag: string };
type Subject = { subjectName?: string | null; className: string; sessionType?: "LECTURE" | "LAB" | null; labGroupName?: string | null };

export function subjectLabel(subject: Subject) {
  const type = subject.sessionType === "LAB" ? (subject.labGroupName ? `Lab · ${subject.labGroupName}` : "Lab") : "Lecture";
  return `${subject.subjectName ?? subject.className} · ${type}`;
}

// "12 Oct", "12 Oct and 14 Oct", "12 Oct, 14 Oct and 2 more".
export function dateList(dates: Date[], timezone: string) {
  const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: timezone });
  const labels = [...dates].sort((a, b) => a.getTime() - b.getTime()).map((date) => day.format(date));
  if (labels.length <= 2) return labels.join(" and ");
  if (labels.length === 3) return `${labels[0]}, ${labels[1]} and ${labels[2]}`;
  return `${labels[0]}, ${labels[1]} and ${labels.length - 2} more`;
}

const quote = (text: string) => (text.length > 120 ? `${text.slice(0, 117)}…` : text);

// A regularization request decided: approved, declined, or some of each.
export function regularizationNotice(input: { subject: Subject; approved: Date[]; declined: Date[]; note: string | null; groupId: string; timezone: string }): NoticeText {
  const label = subjectLabel(input.subject);
  const approved = dateList(input.approved, input.timezone);
  const declined = dateList(input.declined, input.timezone);
  const note = input.note?.trim() ? quote(input.note.trim()) : null;
  const base = { url: "/student/regularize?tab=status", tag: `decision-${input.groupId}` };
  if (!input.declined.length) return { ...base, title: `${label}: request approved`, body: `${approved} now ${input.approved.length === 1 ? "counts" : "count"} as present.` };
  if (!input.approved.length) return { ...base, title: `${label}: request declined`, body: note ? `Teacher's note: ${note}` : `${declined} ${input.declined.length === 1 ? "stays" : "stay"} absent.` };
  return { ...base, title: `${label}: request partly approved`, body: `Approved: ${approved}. Declined: ${declined}${note ? ` (${note})` : ""}.` };
}

// A check-in the teacher reviewed, or attendance they changed after class.
export function reviewNotice(input: { subject: Subject; present: Date[]; absent: Date[]; reason: string | null; key: string; timezone: string }): NoticeText {
  const label = subjectLabel(input.subject);
  const present = dateList(input.present, input.timezone);
  const absent = dateList(input.absent, input.timezone);
  const reason = input.reason?.trim() ? quote(input.reason.trim()) : null;
  const base = { url: "/student/history", tag: `review-${input.key}` };
  if (!input.absent.length) return { ...base, title: `${label}: you're marked present`, body: `Your teacher confirmed your attendance for ${present}.` };
  if (!input.present.length) return { ...base, title: `${label}: marked absent`, body: `For ${absent}${reason ? `. ${reason}` : "."}` };
  return { ...base, title: `${label}: attendance reviewed`, body: `Present: ${present}. Absent: ${absent}.` };
}

// One notification per student: several decisions made together become a single summary.
export function combineNotices(notices: NoticeText[]): NoticeText {
  if (notices.length === 1) return notices[0];
  const body = notices.map((notice) => notice.title).join(" · ");
  return { title: "Your attendance was updated", body: body.length > 160 ? `${body.slice(0, 157)}…` : body, url: notices.every((notice) => notice.url === notices[0].url) ? notices[0].url : "/student", tag: `updates-${notices[0].tag}` };
}
