/**
 * The forms library (Gus, 14 Dec 2026): the words and rules of the Forms tab. One saved copy of every official permit
 * form, with its source, the revision it prints and when the official file was last compared with it.
 */

export type FormStatus = "pending" | "approved" | "replaced" | "rejected";

export interface FormVersion {
  id: string;
  place: string;
  name: string;
  source_url: string;
  source_page?: string | null;
  revision?: string | null;
  sha256: string;
  bytes: number;
  pages?: number;
  fillable_fields?: number;
  status: FormStatus;
  origin?: "team" | "check";
  decided_by_name?: string | null;
  decided_at?: string | null;
  decision_note?: string | null;
  fetched_at?: string | null;
  checked_at?: string | null;
  check_result?: "same" | "changed" | "unreachable" | null;
  created_at?: string | null;
  /** On a waiting version when another is in use: how its boxes differ from that one's. */
  boxes?: { added: string[]; removed: string[] } | null;
}

export interface FormGroup {
  place: string;
  name: string;
  /** The approved version: the one in use. */
  current: FormVersion | null;
  /** Fetched, not yet decided. */
  waiting: FormVersion[];
  /** Replaced or rejected versions, newest first. */
  older: FormVersion[];
}

export type FormState = "current" | "new_version" | "waiting" | "none";

export const FORM_STATE_WORDS: Record<FormState, string> = {
  current: "In use",
  new_version: "New version waiting",
  waiting: "Waiting for approval",
  none: "Not in use",
};

const newest = (a: FormVersion, b: FormVersion) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));

/** One entry per form (place and name), places and names in order. */
export function groupForms(rows: FormVersion[]): FormGroup[] {
  const groups = new Map<string, FormGroup>();
  for (const row of [...rows].sort(newest)) {
    const key = `${row.place}\n${row.name}`;
    const group = groups.get(key) ?? { place: row.place, name: row.name, current: null, waiting: [], older: [] };
    if (row.status === "approved" && !group.current) group.current = row;
    else if (row.status === "pending") group.waiting.push(row);
    else group.older.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.place.localeCompare(b.place) || a.name.localeCompare(b.name));
}

export function formState(group: FormGroup): FormState {
  if (group.current) return group.waiting.length > 0 ? "new_version" : "current";
  return group.waiting.length > 0 ? "waiting" : "none";
}

export function waitingCount(rows: FormVersion[]): number {
  return rows.filter((row) => row.status === "pending").length;
}

function day(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export { day as formDay };

/** What the last comparison with the official file found, in plain words. */
export function checkWords(version: FormVersion): string {
  const when = day(version.checked_at);
  if (!version.check_result || !when) return "Not compared with the official file yet";
  if (version.check_result === "same") return `Same as the official file, checked ${when}`;
  if (version.check_result === "changed") return `The official site has a different file, seen ${when}`;
  return `The official site could not be reached on ${when}`;
}

/**
 * What a waiting version means for Ant's prefill, which writes into the boxes by name. `warn` when boxes were renamed
 * or removed: the prefill must be matched to the new form before this version is approved, or Ant keeps the old one.
 */
export function boxWords(version: FormVersion): { text: string; warn: boolean } | null {
  if (version.status !== "pending" || !version.boxes) return null;
  const { added, removed } = version.boxes;
  if (removed.length === 0 && added.length === 0) {
    return { text: "Same boxes as the version in use. Ant's prefill works with it as it is.", warn: false };
  }
  if (removed.length === 0) {
    return { text: `${added.length} new ${added.length === 1 ? "box" : "boxes"}; every box Ant fills in is still there.`, warn: false };
  }
  return {
    text: `${removed.length} ${removed.length === 1 ? "box" : "boxes"} of the version in use ${removed.length === 1 ? "is" : "are"} gone or renamed. Ant's prefill must be matched to this form first; until then Ant keeps filling in the earlier one.`,
    warn: true,
  };
}

export function sizeWords(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** What the file says about itself, for one line under the form's name. */
export function aboutWords(version: FormVersion): string {
  const parts = [
    version.revision || "No revision printed on the form",
    typeof version.pages === "number" && version.pages > 0 ? `${version.pages} ${version.pages === 1 ? "page" : "pages"}` : "",
    typeof version.fillable_fields === "number" && version.fillable_fields > 0 ? `${version.fillable_fields} boxes to fill in` : "",
    sizeWords(version.bytes),
  ];
  return parts.filter(Boolean).join(" · ");
}

export interface NewForm {
  place: string;
  name: string;
  source_url: string;
  source_page: string;
}

/** Why a form cannot be added yet, or "" when it can. The API checks the link is a government's own site. */
export function whyNotAddable(form: NewForm): string {
  if (form.place.trim().length < 3) return "Give the place, like Cape Coral, FL.";
  if (form.name.trim().length < 3) return "Give the form's name, as the document list has it.";
  if (!/^https:\/\/\S+\.\S+/i.test(form.source_url.trim())) return "Give the official link to the form's PDF, starting with https://.";
  return "";
}
