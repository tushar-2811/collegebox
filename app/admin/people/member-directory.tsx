"use client";

import { BarChart3, ChevronDown, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { StaffStatusButton } from "./staff-status-button";

export type MemberRow = { id: string; name: string; role: "student" | "teacher" | "admin"; contact: string; rollNumber: string | null; enrollmentNumber: string | null; email: string | null; designation: string | null; status: string };

const PAGE_SIZE = 25;
const roleLabel = { student: "Student", teacher: "Teacher", admin: "Administrator" } as const;
type RoleFilter = "all" | MemberRow["role"];

// The college's members with one search box (name, roll or enrollment number, email) and a role filter. Students link
// straight to their attendance in Reports.
export function MemberDirectory({ members }: { members: MemberRow[] }) {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<RoleFilter>("all");
  const [shown, setShown] = useState(PAGE_SIZE);
  const search = query.trim().toLowerCase();
  const matches = members.filter((member) => (role === "all" || member.role === role) && (!search || [member.name, member.rollNumber, member.enrollmentNumber, member.email].some((value) => value?.toLowerCase().includes(search))));
  const visible = matches.slice(0, shown);
  const count = (value: RoleFilter) => value === "all" ? members.length : members.filter((member) => member.role === value).length;

  return (
    <>
      <div className="roster-toolbar">
        <div className="roster-search"><Search size={16} aria-hidden /><input className="input" type="search" aria-label="Search members" placeholder="Search name, roll, enrollment no. or email" value={query} onChange={(event) => { setQuery(event.target.value); setShown(PAGE_SIZE); }} /></div>
        <div className="date-filter-chips" role="group" aria-label="Show role">
          {(["all", "student", "teacher", "admin"] as const).map((value) => <button key={value} type="button" className={`filter-chip${role === value ? " active" : ""}`} aria-pressed={role === value} onClick={() => { setRole(value); setShown(PAGE_SIZE); }}>{value === "all" ? "Everyone" : `${roleLabel[value]}s`} {count(value)}</button>)}
        </div>
      </div>
      {matches.length === 0 ? <p className="surface-body record-note">No members match &ldquo;{query}&rdquo;. Try part of a name, a roll number or an email.</p> : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead><tr><th>Name</th><th>Role</th><th>Email / roll</th><th>Designation</th><th>Status</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {visible.map((member) => (
                <tr key={member.id}>
                  <td><strong>{member.name}</strong>{member.enrollmentNumber ? <span className="record-subtitle">{member.enrollmentNumber}</span> : null}</td>
                  <td>{roleLabel[member.role]}</td>
                  <td>{member.contact}</td>
                  <td>{member.designation ?? "—"}</td>
                  <td><span className={`status-chip ${member.status === "APPROVED" ? "success" : "warning"}`}>{member.status}</span></td>
                  <td>
                    <div className="table-actions">
                      {member.role === "student" && member.rollNumber ? <Link className="button button-ghost" href={`/reports?${new URLSearchParams({ student: member.rollNumber })}`} title={`Attendance for ${member.name}`}><BarChart3 size={16} /> Attendance</Link> : null}
                      {member.role !== "admin" ? <StaffStatusButton membershipId={member.id} status={member.status} name={member.name} /> : null}
                      {member.role === "student" && member.status === "PENDING" ? <StaffStatusButton membershipId={member.id} status={member.status} name={member.name} requestedAction="reject" /> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {matches.length > PAGE_SIZE ? <div className="list-footer"><span>Showing {visible.length} of {matches.length}</span>{shown < matches.length ? <Button variant="secondary" onClick={() => setShown(shown + PAGE_SIZE)}><ChevronDown size={17} /> Show more</Button> : null}</div> : null}
    </>
  );
}
