"use client";

import { useState } from "react";

type Option = { value: string; key: { programId: string; batchId: string; termId: string; classId: string }; batchLabel: string; programName: string; termName: string; className: string };
type Choice = { value: string; label: string };

function unique(choices: Choice[]) {
  return [...new Map(choices.map((choice) => [choice.value, choice])).values()];
}
const natural = (first: Choice, second: Choice) => first.label.localeCompare(second.label, undefined, { numeric: true });

// Batch → Program → Semester → Class, each list narrowed by the choices above it. A level with a single choice is
// picked automatically. The chosen class is submitted as the same encoded `class` value the report page reads.
export function ClassReportPicker({ options, initial }: { options: Option[]; initial?: string }) {
  const start = options.find((option) => option.value === initial);
  const [batch, setBatch] = useState(start?.batchLabel ?? "");
  const [program, setProgram] = useState(start?.key.programId ?? "");
  const [term, setTerm] = useState(start?.key.termId ?? "");
  const [klass, setKlass] = useState(start?.key.classId ?? "");

  const batches = unique(options.map((option) => ({ value: option.batchLabel, label: option.batchLabel }))).sort((first, second) => natural(second, first));
  const pick = (choices: Choice[], current: string) => (choices.some((choice) => choice.value === current) ? current : choices.length === 1 ? choices[0].value : "");
  const batchValue = pick(batches, batch);
  const inBatch = options.filter((option) => option.batchLabel === batchValue);
  const programs = unique(inBatch.map((option) => ({ value: option.key.programId, label: option.programName }))).sort(natural);
  const programValue = pick(programs, program);
  const inProgram = inBatch.filter((option) => option.key.programId === programValue);
  const terms = unique(inProgram.map((option) => ({ value: option.key.termId, label: option.termName }))).sort(natural);
  const termValue = pick(terms, term);
  const inTerm = inProgram.filter((option) => option.key.termId === termValue);
  const classes = unique(inTerm.map((option) => ({ value: option.key.classId, label: option.className }))).sort(natural);
  const classValue = pick(classes, klass);
  const chosen = inTerm.find((option) => option.key.classId === classValue);

  const select = (id: string, label: string, value: string, choices: Choice[], onChange: (value: string) => void, placeholder: string) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select className="select" id={id} value={value} disabled={!choices.length} required onChange={(event) => onChange(event.target.value)}>
        <option value="" disabled>{placeholder}</option>
        {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select>
    </div>
  );

  return (
    <div className="report-cascade">
      {select("reportBatch", "Batch", batchValue, batches, (value) => { setBatch(value); setProgram(""); setTerm(""); setKlass(""); }, "Choose a batch")}
      {select("reportProgram", "Program", programValue, programs, (value) => { setProgram(value); setTerm(""); setKlass(""); }, batchValue ? "Choose a program" : "Choose a batch first")}
      {select("reportSemester", "Semester", termValue, terms, (value) => { setTerm(value); setKlass(""); }, programValue ? "Choose a semester" : "Choose a program first")}
      {select("reportClassOnly", "Class", classValue, classes, setKlass, termValue ? "Choose a class" : "Choose a semester first")}
      <input type="hidden" name="class" value={chosen?.value ?? ""} />
    </div>
  );
}
