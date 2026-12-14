/**
 * Permit rules (Brian, 14 Dec 2026). The shared permit document lists change only when an admin approves a proposal
 * with its official source and that source's date. This file holds the shapes the API returns and the plain words the
 * page shows; the approving itself happens in approvai-api (services/ant_requirements_proposals.py).
 */

export type ProposalChange = "add" | "change" | "remove" | "verify" | "confirm_list";
export type ProposalOrigin = "chat" | "chat_job" | "research" | "page_change" | "team";
export type ProposalStatus = "pending" | "approved" | "rejected";

export interface Rule {
  id?: string;
  name?: string;
  when?: string;
  who?: string;
  source_url?: string;
  source_title?: string;
  source_date?: string;
  quote?: string;
  read_on?: string;
  how?: string;
  needs_plans?: boolean | null;
  notary?: boolean;
  ant_can_prepare?: boolean;
  from_expert?: boolean;
  not_needed?: boolean;
  verified_by?: string;
  verified_at?: string;
  is_verified?: boolean;
  shown_to_customers?: boolean;
}

export interface Proposal {
  id: string;
  place: string;
  permit_kind: string;
  change: ProposalChange;
  document: string;
  item: Rule;
  origin: ProposalOrigin;
  note: string | null;
  proposed_by: string | null;
  project_id: string | null;
  status: ProposalStatus;
  decided_by_name: string | null;
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
}

export interface RuleList {
  place: string;
  permit_kind: string;
  items: Rule[];
  status: string;
  confirmed_by: string | null;
  confirmed_at: string | null;
  researched_at: string | null;
  updated_at: string | null;
}

/** What the admin typed in the approve box. */
export interface RuleForm {
  name: string;
  when: string;
  who: string;
  source_url: string;
  source_title: string;
  source_date: string;
  note: string;
}

const CHANGE_WORDS: Record<ProposalChange, string> = {
  add: "Add a document",
  change: "Change a document",
  remove: "Remove a document",
  verify: "Verify a document",
  confirm_list: "Confirm the whole list",
};

const ORIGIN_WORDS: Record<ProposalOrigin, string> = {
  chat: "Someone told Ant in chat",
  chat_job: "The permit office asked for it on a real job",
  research: "Ant read it on the official page",
  page_change: "The official page changed",
  team: "Added by the team",
};

export function changeWords(change: ProposalChange): string {
  return CHANGE_WORDS[change] ?? change;
}

export function originWords(proposal: Pick<Proposal, "origin" | "item">): string {
  const words = ORIGIN_WORDS[proposal.origin] ?? proposal.origin;
  return proposal.item?.from_expert ? `${words} (a permit expert)` : words;
}

/** "Screen enclosure in Cape Coral, FL". */
export function listTitle(list: Pick<RuleList, "place" | "permit_kind">): string {
  const kind = list.permit_kind ? list.permit_kind[0].toUpperCase() + list.permit_kind.slice(1) : "Permit";
  return `${kind} in ${list.place}`;
}

/** The form an approve box starts with: the proposal's own fields. */
export function formFor(proposal: Pick<Proposal, "document" | "item">): RuleForm {
  const item = proposal.item ?? {};
  return {
    name: item.name || proposal.document || "",
    when: item.when || "",
    who: item.who || "",
    source_url: item.source_url || "",
    source_title: item.source_title || "",
    source_date: item.source_date || "",
    note: "",
  };
}

function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const day = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text;
}

/** A source that prints only its month ("Revised January 2026") is kept as 2026-01; no day is made up. */
function isMonth(text: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(text);
}

/**
 * Why this cannot be approved yet, in words for the admin; "" when it can. The API checks the same things again, so this
 * only saves a round trip.
 */
export function whyNotApprovable(change: ProposalChange, form: RuleForm, today = new Date()): string {
  if (change === "confirm_list") return "";
  const link = form.source_url.trim();
  const title = form.source_title.trim();
  const day = form.source_date.trim();
  if (link && !/^https?:\/\//i.test(link)) return "The source link must start with https://.";
  if (day && !isDay(day) && !isMonth(day)) {
    return "Write the source date as YYYY-MM-DD, or YYYY-MM when the source prints only a month.";
  }
  if (day && day > today.toISOString().slice(0, day.length)) return "The source date cannot be in the future.";
  if (change === "remove") {
    return link || title || form.note.trim() ? "" : "Give the official source or a note saying why it is removed.";
  }
  if (!form.name.trim()) return "The document needs a name.";
  if (!link && !title) return "Give the official source: a link or the document's name.";
  if (!day) return "Give the date of the source (the date printed on it, or its effective date).";
  return "";
}

/** The body the approve route expects: only what was filled in. */
export function approveBody(form: RuleForm): { rule: Record<string, string>; note: string } {
  const rule: Record<string, string> = {};
  for (const key of ["name", "when", "who", "source_url", "source_title", "source_date"] as const) {
    const value = form[key].trim();
    if (value) rule[key] = value;
  }
  return { rule, note: form.note.trim() };
}

export type RuleState = "verified" | "not_verified" | "hidden" | "removed";

/** Where one item on a list stands, for the badge beside it. */
export function ruleState(rule: Rule): RuleState {
  if (rule.not_needed) return "removed";
  if (rule.is_verified) return "verified";
  return rule.shown_to_customers === false ? "hidden" : "not_verified";
}

export const RULE_STATE_WORDS: Record<RuleState, string> = {
  verified: "Verified",
  not_verified: "Not yet verified",
  hidden: "Hidden from customers",
  removed: "Removed",
};

/** "3 of 9 verified", counting only what customers can see. */
export function verifiedCount(list: Pick<RuleList, "items">): string {
  const shown = list.items.filter((i) => !i.not_needed && i.shown_to_customers !== false);
  return `${shown.filter((i) => i.is_verified).length} of ${shown.length} verified`;
}

/** A day as "14 Dec 2026", a month-only source date ("2026-01") as "Jan 2026", or "" when there is none. */
export function plainDay(value: string | null | undefined): string {
  if (!value) return "";
  if (isMonth(value)) {
    return new Date(`${value}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  }
  const day = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(day.getTime())) return "";
  return day.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
