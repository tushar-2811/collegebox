"use client";

import { LoaderCircle, Plus, Save, Shuffle, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import type { LabGroupRoster } from "@/lib/data/lab-groups";
import { useConfirm } from "@/components/confirm-dialog";

type Pending = "groups" | "assign" | "split" | null;

export function LabGroupsEditor({ roster }: { roster: LabGroupRoster }) {
  const router = useRouter();
  const confirm = useConfirm();
  const toast = useToast();
  const [groups, setGroups] = useState(roster.groups.map((group) => ({ id: group.id as string | undefined, name: group.name, code: group.code })));
  const [assignments, setAssignments] = useState<Record<string, string>>(Object.fromEntries(roster.students.map((student) => [student.userId, student.labGroupId ?? ""])));
  const [pending, setPending] = useState<Pending>(null);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const unassigned = roster.students.filter((student) => !assignments[student.userId]).length;
  const changed = roster.students.filter((student) => (student.labGroupId ?? "") !== assignments[student.userId]);

  async function send(action: Exclude<Pending, null>, body: Record<string, unknown>, success: string) {
    setPending(action);
    setMessage(null);
    try {
      const response = await fetch("/api/v1/lab-groups", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...roster.key, ...body }) });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? "The change could not be saved.");
      toast.show(success);
      router.refresh();
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "The change could not be saved." });
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="form-grid">
      <section className="surface">
        <div className="surface-header"><h2>Groups for {roster.label}</h2></div>
        <div className="surface-body form-grid">
          <p className="record-note">Labs are held per group. Each student&rsquo;s lab attendance counts only the labs held for their own group.</p>
          {groups.map((group, index) => (
            <div className="two-column-fields lab-group-row" key={group.id ?? `new-${index}`}>
              <div className="field"><label htmlFor={`group-name-${index}`}>Name</label><input className="input" id={`group-name-${index}`} value={group.name} maxLength={40} onChange={(event) => setGroups(groups.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} /></div>
              <div className="field"><label htmlFor={`group-code-${index}`}>Code</label><div className="lab-group-code"><input className="input" id={`group-code-${index}`} value={group.code} maxLength={20} onChange={(event) => setGroups(groups.map((item, itemIndex) => itemIndex === index ? { ...item, code: event.target.value } : item))} /><Button size="icon" variant="ghost" aria-label={`Remove ${group.name || "group"}`} title="Remove group" onClick={() => setGroups(groups.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={17} /></Button></div></div>
            </div>
          ))}
          <div className="page-actions">
            <Button variant="secondary" onClick={() => setGroups([...groups, { id: undefined, name: `G${groups.length + 1}`, code: `G${groups.length + 1}` }])} disabled={groups.length >= 12}><Plus size={17} /> Add group</Button>
            <Button onClick={() => void send("groups", { action: "saveGroups", groups: groups.map((group) => ({ ...(group.id ? { id: group.id } : {}), name: group.name.trim(), code: group.code.trim() })) }, "Lab groups saved.")} disabled={pending !== null || groups.some((group) => !group.name.trim() || !group.code.trim())}>{pending === "groups" ? <LoaderCircle className="spin" size={17} /> : <Save size={17} />} Save groups</Button>
          </div>
        </div>
      </section>

      {roster.groups.length ? (
        <section className="surface">
          <div className="surface-header semester-report-header">
            <h2>Students · {roster.termName}</h2>
            <Button variant="secondary" onClick={async () => { if (await confirm({ title: `Split into ${roster.groups.length} groups?`, message: <p>All {roster.students.length} students are split evenly by roll number. Everyone&rsquo;s current group is replaced; you can still change individual students afterwards.</p>, confirmLabel: "Split evenly" })) void send("split", { action: "autoSplit" }, "Students split evenly by roll number."); }} disabled={pending !== null || !roster.students.length}>{pending === "split" ? <LoaderCircle className="spin" size={17} /> : <Shuffle size={17} />} Auto-split into {roster.groups.length} groups</Button>
          </div>
          {unassigned ? <p className="surface-body form-error" role="status">{unassigned} {unassigned === 1 ? "student has" : "students have"} no lab group and won&rsquo;t be on group lab rosters.</p> : null}
          <div className="data-table-wrap">
            <table className="data-table attendance-table">
              <thead><tr><th scope="col">Student</th><th scope="col">Lab group</th></tr></thead>
              <tbody>
                {roster.students.map((student) => (
                  <tr key={student.userId}>
                    <th scope="row"><span className="attendance-table-label">{student.name}</span><span className="attendance-table-detail">{student.rollNumber}</span></th>
                    <td><select className="select" aria-label={`Lab group for ${student.name}`} value={assignments[student.userId]} onChange={(event) => setAssignments({ ...assignments, [student.userId]: event.target.value })}><option value="">No group</option>{roster.groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="surface-body page-actions">
            <Button onClick={() => void send("assign", { action: "assign", assignments: changed.map((student) => ({ userId: student.userId, labGroupId: assignments[student.userId] || null })) }, `${changed.length} assignment(s) saved.`)} disabled={pending !== null || !changed.length}>{pending === "assign" ? <LoaderCircle className="spin" size={17} /> : <Save size={17} />} Save {changed.length ? `${changed.length} change${changed.length === 1 ? "" : "s"}` : "assignments"}</Button>
          </div>
        </section>
      ) : null}
      {message ? <p className={message.tone === "error" ? "form-error" : "record-note"} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p> : null}
    </div>
  );
}
