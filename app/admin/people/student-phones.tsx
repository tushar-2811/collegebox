import { Bell, Smartphone } from "lucide-react";
import type { StudentPhoneSummary } from "@/lib/data/device-summary";

// Which phones the college's students use and how many get attendance notifications, with what to tell those who don't.
export function StudentPhones({ summary }: { summary: StudentPhoneSummary }) {
  if (!summary.reported) return null;
  const percent = (part: number) => `${Math.round((100 * part) / summary.reported)}%`;
  return (
    <section className="surface">
      <div className="surface-header"><h2><Smartphone size={18} aria-hidden /> Student phones</h2></div>
      <div className="surface-body form-grid">
        <div className="phone-stats">
          <div><strong>{summary.android}</strong><span>Android ({percent(summary.android)})</span></div>
          <div><strong>{summary.iphone}</strong><span>iPhone ({percent(summary.iphone)})</span></div>
          {summary.other ? <div><strong>{summary.other}</strong><span>Laptop or other</span></div> : null}
          <div className="reach"><strong><Bell size={18} aria-hidden /> {summary.notificationsOn}</strong><span>get attendance notifications</span></div>
        </div>
        <p className="record-note">Based on the {summary.reported} of {summary.approvedStudents} approved students who have opened CollegeBox, by the phone each used last.{summary.iphoneNotInstalled ? ` ${summary.iphoneNotInstalled} iPhone ${summary.iphoneNotInstalled === 1 ? "user hasn't" : "users haven't"} added CollegeBox to the Home Screen yet, which iPhones need for notifications: in Safari, tap Share, then Add to Home Screen.` : ""}</p>
      </div>
    </section>
  );
}
