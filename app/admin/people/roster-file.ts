// Browser helpers shared by the student and teacher Excel imports.
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const XLSX_ACCEPT = `.xlsx,${XLSX_TYPE}`;
const MAX_FILE_BYTES = 200_000;

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

// Reads the chosen file as base64, or explains why it can't be used.
export async function readRosterFile(file: File, noun: string): Promise<{ fileBase64: string } | { error: string }> {
  if (!file.name.toLowerCase().endsWith(".xlsx")) return { error: "Upload an Excel (.xlsx) file. Using Numbers on a Mac? Choose File → Export To → Excel first." };
  if (file.size > MAX_FILE_BYTES) return { error: `Use an Excel file under 200 KB with at most 100 ${noun}.` };
  try { return { fileBase64: toBase64(await file.arrayBuffer()) }; }
  catch { return { error: "File could not be read." }; }
}

export function downloadWorkbook(base64: string, fileName: string) {
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_TYPE }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = fileName; anchor.click(); URL.revokeObjectURL(url);
}
