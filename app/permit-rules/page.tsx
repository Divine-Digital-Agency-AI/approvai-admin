"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Check, ExternalLink, Plus, ShieldCheck, X } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { adminFetch } from "@/lib/admin-api";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";
import Button from "@/components/shared/Button";
import {
  approveBody,
  changeWords,
  formFor,
  listTitle,
  originWords,
  plainDay,
  ruleState,
  RULE_STATE_WORDS,
  verifiedCount,
  whyNotApprovable,
  type Proposal,
  type ProposalChange,
  type Rule,
  type RuleForm,
  type RuleList,
  type RuleState,
} from "@/lib/permit-rules";
import FormsTab from "./FormsTab";

/**
 * Permit rules (Brian, 14 Dec 2026). Requirements change, so a rule every customer sees must come from a verified
 * official source with a date. What Ant hears in chat or reads on a page waits here; an admin approves it with the
 * source and its date, or rejects it with the reason. Nothing else changes the shared lists.
 */

type Tab = "waiting" | "rules" | "forms" | "history";

type Deciding =
  | { kind: "approve"; proposal: Proposal }
  | { kind: "reject"; proposal: Proposal }
  | { kind: "new"; place: string; permit_kind: string; change: ProposalChange; rule?: Rule };

const EMPTY_FORM: RuleForm = { name: "", when: "", who: "", source_url: "", source_title: "", source_date: "", note: "" };

const STATE_STYLES: Record<RuleState, string> = {
  verified: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  not_verified: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  hidden: "bg-gray-500/15 text-gray-600 dark:text-gray-400",
  removed: "bg-red-400/15 text-red-500 dark:text-red-400",
};

const FIELD =
  "w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary min-h-[44px]";
const LABEL = "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1";
const TH = "text-left px-4 py-3 font-medium text-gray-500 dark:text-gray-400";

async function readJson<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || "That did not work. Please try again.");
  return body;
}

function SourceLine({ rule }: { rule: Rule }) {
  const title = rule.source_title || rule.source_url;
  if (!title) return <span className="text-gray-400">No official source yet</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {rule.source_url ? (
        <a
          href={rule.source_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-primary hover:underline break-all"
        >
          {rule.source_title || rule.source_url}
          <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" aria-hidden />
        </a>
      ) : (
        <span>{rule.source_title}</span>
      )}
      {rule.source_date ? (
        <span className="text-gray-500 dark:text-gray-400">dated {plainDay(rule.source_date)}</span>
      ) : rule.read_on ? (
        <span className="text-gray-500 dark:text-gray-400">read {plainDay(rule.read_on)}</span>
      ) : null}
    </span>
  );
}

export default function PermitRulesPage() {
  const { admin, loading } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("waiting");
  const [waiting, setWaiting] = useState<Proposal[]>([]);
  const [history, setHistory] = useState<Proposal[]>([]);
  const [lists, setLists] = useState<RuleList[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [pageError, setPageError] = useState("");
  const [deciding, setDeciding] = useState<Deciding | null>(null);
  const [form, setForm] = useState<RuleForm>(EMPTY_FORM);
  const [boxError, setBoxError] = useState("");
  const [saving, setSaving] = useState(false);
  const [formsWaiting, setFormsWaiting] = useState(0);

  useEffect(() => {
    if (!loading && !admin) router.push("/login");
  }, [admin, loading, router]);

  const load = useCallback(async () => {
    try {
      const [queue, all, rules] = await Promise.all([
        adminFetch("/api/admin/permit-rules/proposals?status=pending").then((r) => readJson<{ proposals: Proposal[] }>(r)),
        adminFetch("/api/admin/permit-rules/proposals?status=all").then((r) => readJson<{ proposals: Proposal[] }>(r)),
        adminFetch("/api/admin/permit-rules/lists").then((r) => readJson<{ lists: RuleList[] }>(r)),
      ]);
      setWaiting(queue.proposals || []);
      setHistory((all.proposals || []).filter((p) => p.status !== "pending"));
      setLists(rules.lists || []);
      setPageError("");
    } catch (err) {
      console.error("Permit rules: loading the lists and proposals failed:", err);
      setPageError(err instanceof Error ? err.message : "The permit rules could not be loaded.");
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (admin) void load();
  }, [admin, load]);

  const open = (next: Deciding) => {
    setBoxError("");
    if (next.kind === "approve") setForm(formFor(next.proposal));
    else if (next.kind === "new") setForm(next.rule ? formFor({ document: next.rule.name || "", item: next.rule }) : EMPTY_FORM);
    else setForm(EMPTY_FORM);
    setDeciding(next);
  };

  const close = () => {
    if (!saving) setDeciding(null);
  };

  const change: ProposalChange | null =
    deciding?.kind === "approve" ? deciding.proposal.change : deciding?.kind === "new" ? deciding.change : null;
  const blocked =
    deciding?.kind === "reject"
      ? form.note.trim()
        ? ""
        : "Say why it is rejected, so the history shows the reason."
      : change
        ? whyNotApprovable(change, form)
        : "";

  const submit = async () => {
    if (!deciding || blocked) return;
    setSaving(true);
    setBoxError("");
    try {
      if (deciding.kind === "reject") {
        await adminFetch(`/api/admin/permit-rules/proposals/${deciding.proposal.id}/reject`, {
          method: "POST",
          body: JSON.stringify({ note: form.note.trim() }),
        }).then((r) => readJson(r));
      } else {
        let id = deciding.kind === "approve" ? deciding.proposal.id : "";
        if (deciding.kind === "new") {
          // An admin's own rule is still a proposal first, so the history shows who added it and from which source.
          const made = await adminFetch("/api/admin/permit-rules/proposals", {
            method: "POST",
            body: JSON.stringify({
              place: deciding.place,
              permit_kind: deciding.permit_kind,
              change: deciding.change,
              document: form.name.trim(),
              rule: approveBody(form).rule,
              note: form.note.trim(),
            }),
          }).then((r) => readJson<{ proposal: Proposal }>(r));
          id = made.proposal.id;
        }
        await adminFetch(`/api/admin/permit-rules/proposals/${id}/approve`, {
          method: "POST",
          body: JSON.stringify(approveBody(form)),
        }).then((r) => readJson(r));
      }
      setDeciding(null);
      await load();
    } catch (err) {
      console.error("Permit rules: the decision could not be saved:", err);
      setBoxError(err instanceof Error ? err.message : "That did not work. Please try again.");
      await load(); // a new proposal may have been made before the approval was refused: show it in Waiting
    } finally {
      setSaving(false);
    }
  };

  if (loading || !admin || loadingData) return <TableSkeleton />;

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "waiting", label: "Waiting", count: waiting.length },
    { id: "rules", label: "Rules" },
    { id: "forms", label: "Forms", count: formsWaiting },
    { id: "history", label: "History" },
  ];

  const set = (key: keyof RuleForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const boxTitle =
    deciding?.kind === "reject"
      ? "Reject this proposal"
      : deciding?.kind === "new"
        ? deciding.change === "verify"
          ? "Verify this document"
          : deciding.change === "remove"
            ? "Remove this document"
            : "Add a rule"
        : deciding
          ? `Approve: ${changeWords(deciding.proposal.change).toLowerCase()}`
          : "";
  const boxWhere = deciding
    ? listTitle(deciding.kind === "new" ? deciding : deciding.proposal)
    : "";
  const showRuleFields = deciding && deciding.kind !== "reject" && change !== "confirm_list";
  const nameLocked = deciding?.kind === "new" ? deciding.change !== "add" : change === "remove" || change === "verify";

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <ShieldCheck className="w-6 h-6 text-primary" aria-hidden />
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">Permit rules</h1>
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-300 max-w-3xl">
        Customers see a document as a requirement only after it is verified here against the official source, with the
        source&apos;s date. What people tell Ant in chat never changes these lists by itself. It waits here for you.
      </p>

      {pageError && (
        <div role="alert" className="p-3 bg-red-400/20 border border-red-400/50 rounded-lg text-red-500 dark:text-red-400 text-sm">
          {pageError}{" "}
          <button type="button" className="underline" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}

      <div role="tablist" aria-label="Permit rules" className="flex gap-2 border-b border-gray-200 dark:border-gray-700">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 min-h-[44px] text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t.id
                ? "border-primary text-primary"
                : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
            }`}
          >
            {t.label}
            {typeof t.count === "number" && t.count > 0 && (
              <span className="ml-2 rounded-full bg-primary/15 text-primary px-2 py-0.5 text-xs">{t.count}</span>
            )}
          </button>
        ))}
      </div>

      {tab === "waiting" && (
        <div className="space-y-3">
          {waiting.length === 0 && (
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
              Nothing is waiting. Proposals from chat and from changed official pages show up here.
            </div>
          )}
          {waiting.map((p) => (
            <div key={p.id} className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 space-y-2">
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                <div className="min-w-0 flex-1">
                  <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    {listTitle(p)} · {changeWords(p.change)}
                  </p>
                  <p className="text-base font-semibold text-gray-900 dark:text-white break-words">
                    {p.change === "confirm_list" ? "The whole list is right" : p.document}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" icon={<Check className="w-4 h-4" />} onClick={() => open({ kind: "approve", proposal: p })}>
                    Review
                  </Button>
                  <Button size="sm" variant="danger" icon={<X className="w-4 h-4" />} onClick={() => open({ kind: "reject", proposal: p })}>
                    Reject
                  </Button>
                </div>
              </div>
              <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                <div>
                  <dt className="inline text-gray-500 dark:text-gray-400">From: </dt>
                  <dd className="inline text-gray-900 dark:text-white">{originWords(p)}</dd>
                </div>
                <div>
                  <dt className="inline text-gray-500 dark:text-gray-400">Proposed: </dt>
                  <dd className="inline text-gray-900 dark:text-white">{plainDay(p.created_at)}</dd>
                </div>
                {p.item?.when && (
                  <div>
                    <dt className="inline text-gray-500 dark:text-gray-400">Applies: </dt>
                    <dd className="inline text-gray-900 dark:text-white">{p.item.when}</dd>
                  </div>
                )}
                {p.item?.who && (
                  <div>
                    <dt className="inline text-gray-500 dark:text-gray-400">Provided by: </dt>
                    <dd className="inline text-gray-900 dark:text-white">{p.item.who}</dd>
                  </div>
                )}
                {p.change !== "confirm_list" && (
                  <div className="sm:col-span-2">
                    <dt className="inline text-gray-500 dark:text-gray-400">Source: </dt>
                    <dd className="inline text-gray-900 dark:text-white">
                      <SourceLine rule={p.item || {}} />
                    </dd>
                  </div>
                )}
              </dl>
              {p.item?.quote && (
                <blockquote className="border-l-2 border-gray-300 dark:border-gray-600 pl-3 text-sm text-gray-600 dark:text-gray-300">
                  {p.item.quote}
                </blockquote>
              )}
              {p.note && <p className="text-sm text-gray-600 dark:text-gray-300">{p.note}</p>}
            </div>
          ))}
        </div>
      )}

      {tab === "rules" && (
        <div className="space-y-6">
          {lists.length === 0 && (
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
              No lists yet. A list appears the first time a job needs one.
            </div>
          )}
          {lists.map((list) => (
            <section key={`${list.place}|${list.permit_kind}`} className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{listTitle(list)}</h2>
                <span className="text-sm text-gray-500 dark:text-gray-400">{verifiedCount(list)}</span>
                {list.status === "confirmed" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 text-xs">
                    <BadgeCheck className="w-3.5 h-3.5" aria-hidden />
                    Whole list confirmed{list.confirmed_by ? ` by ${list.confirmed_by}` : ""}
                  </span>
                )}
                <Button
                  size="sm"
                  className="ml-auto"
                  icon={<Plus className="w-4 h-4" />}
                  onClick={() => open({ kind: "new", place: list.place, permit_kind: list.permit_kind, change: "add" })}
                >
                  Add a rule
                </Button>
              </div>
              <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-x-auto">
                <table className="w-full text-sm min-w-[820px]">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                      <th className={TH}>Document</th>
                      <th className={TH}>Applies</th>
                      <th className={TH}>Official source and date</th>
                      <th className={TH}>State</th>
                      <th className="text-right px-4 py-3 font-medium text-gray-500 dark:text-gray-400">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.items.map((rule, index) => {
                      const state = ruleState(rule);
                      return (
                        <tr key={`${rule.id || rule.name}-${index}`} className="border-b border-gray-100 dark:border-gray-700/50 align-top">
                          <td className="px-4 py-3 text-gray-900 dark:text-white">
                            <span className={state === "removed" ? "line-through text-gray-400" : ""}>{rule.name}</span>
                            {rule.who && <span className="block text-xs text-gray-500 dark:text-gray-400">from the {rule.who}</span>}
                          </td>
                          <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{rule.when || "always"}</td>
                          <td className="px-4 py-3 text-gray-600 dark:text-gray-300">
                            <SourceLine rule={rule} />
                            {rule.verified_by && (
                              <span className="block text-xs text-gray-500 dark:text-gray-400">
                                {state === "removed" ? "Removed" : "Verified"} by {rule.verified_by}
                                {rule.verified_at ? `, ${plainDay(rule.verified_at)}` : ""}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-block rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${STATE_STYLES[state]}`}>
                              {RULE_STATE_WORDS[state]}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {state !== "removed" && (
                              <div className="inline-flex gap-2">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() =>
                                    open({ kind: "new", place: list.place, permit_kind: list.permit_kind, change: "verify", rule })
                                  }
                                >
                                  {state === "verified" ? "Update" : "Verify"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() =>
                                    open({ kind: "new", place: list.place, permit_kind: list.permit_kind, change: "remove", rule })
                                  }
                                >
                                  Remove
                                </Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {list.items.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-gray-500 dark:text-gray-400">
                          No documents on this list yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Always mounted once signed in, so the tab shows how many forms wait; it draws nothing while another tab is open. */}
      {admin && <FormsTab hidden={tab !== "forms"} onWaiting={setFormsWaiting} />}

      {tab === "history" && (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-x-auto">
          <table className="w-full text-sm min-w-[820px]">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                <th className={TH}>Decided</th>
                <th className={TH}>List</th>
                <th className={TH}>Change</th>
                <th className={TH}>Decision</th>
                <th className={TH}>Source or reason</th>
              </tr>
            </thead>
            <tbody>
              {history.map((p) => (
                <tr key={p.id} className="border-b border-gray-100 dark:border-gray-700/50 align-top">
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-300 whitespace-nowrap">{plainDay(p.decided_at)}</td>
                  <td className="px-4 py-3 text-gray-900 dark:text-white">{listTitle(p)}</td>
                  <td className="px-4 py-3 text-gray-900 dark:text-white">
                    {changeWords(p.change)}
                    {p.document && <span className="block text-gray-600 dark:text-gray-300">{p.document}</span>}
                    <span className="block text-xs text-gray-500 dark:text-gray-400">{originWords(p)}</span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-xs ${
                        p.status === "approved" ? STATE_STYLES.verified : STATE_STYLES.removed
                      }`}
                    >
                      {p.status === "approved" ? "Approved" : "Rejected"}
                    </span>
                    {p.decided_by_name && <span className="block text-xs text-gray-500 dark:text-gray-400 mt-1">by {p.decided_by_name}</span>}
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-300">
                    {p.status === "approved" && p.change !== "confirm_list" && <SourceLine rule={p.item || {}} />}
                    {p.decision_note && <span className="block">{p.decision_note}</span>}
                  </td>
                </tr>
              ))}
              {history.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-gray-500 dark:text-gray-400">
                    No decisions yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {deciding && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" aria-hidden />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="permit-rule-box-title"
            className="relative z-10 bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 w-full max-w-lg max-h-[90vh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={close}
              disabled={saving}
              aria-label="Close"
              className="absolute top-3 right-3 p-2.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
            <form
              className="p-6 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <div>
                <h3 id="permit-rule-box-title" className="text-lg font-semibold text-gray-900 dark:text-white pr-8">
                  {boxTitle}
                </h3>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{boxWhere}</p>
              </div>

              {deciding.kind !== "new" && deciding.proposal.note && (
                <p className="text-sm text-gray-600 dark:text-gray-300">{deciding.proposal.note}</p>
              )}

              {change === "confirm_list" && (
                <p className="text-sm text-gray-600 dark:text-gray-300">
                  This marks the whole list as confirmed. It works only when every document on the list is already verified.
                </p>
              )}

              {showRuleFields && (
                <>
                  <div>
                    <label htmlFor="rule-name" className={LABEL}>Document</label>
                    <input id="rule-name" className={FIELD} value={form.name} onChange={set("name")} readOnly={nameLocked} maxLength={120} />
                  </div>
                  {change !== "remove" && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="rule-when" className={LABEL}>When it applies</label>
                        <input id="rule-when" className={FIELD} value={form.when} onChange={set("when")} placeholder="always, or the condition" maxLength={300} />
                      </div>
                      <div>
                        <label htmlFor="rule-who" className={LABEL}>Who provides it</label>
                        <input id="rule-who" className={FIELD} value={form.who} onChange={set("who")} placeholder="contractor, owner, engineer" maxLength={60} />
                      </div>
                    </div>
                  )}
                  <div>
                    <label htmlFor="rule-source-url" className={LABEL}>Official source: link</label>
                    <input id="rule-source-url" type="url" className={FIELD} value={form.source_url} onChange={set("source_url")} placeholder="https://" maxLength={500} />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="rule-source-title" className={LABEL}>Official source: document name</label>
                      <input id="rule-source-title" className={FIELD} value={form.source_title} onChange={set("source_title")} maxLength={200} />
                    </div>
                    <div>
                      <label htmlFor="rule-source-date" className={LABEL}>Source date</label>
                      <input id="rule-source-date" className={FIELD} value={form.source_date} onChange={set("source_date")} placeholder="YYYY-MM-DD or YYYY-MM" inputMode="numeric" maxLength={10} />
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    The source date is the date printed on the document, or the day the rule took effect. When the
                    document prints only a month, write the month, like 2026-01.
                  </p>
                </>
              )}

              <div>
                <label htmlFor="rule-note" className={LABEL}>
                  {deciding.kind === "reject" ? "Reason" : change === "remove" ? "Why it is removed" : "Note (optional)"}
                </label>
                <textarea id="rule-note" className={FIELD} rows={3} value={form.note} onChange={set("note")} maxLength={500} />
              </div>

              {(boxError || blocked) && (
                <div
                  role={boxError ? "alert" : "status"}
                  className={`p-3 rounded-lg text-sm ${
                    boxError
                      ? "bg-red-400/20 border border-red-400/50 text-red-500 dark:text-red-400"
                      : "bg-gray-100 dark:bg-gray-700/50 text-gray-600 dark:text-gray-300"
                  }`}
                >
                  {boxError || blocked}
                </div>
              )}

              <div className="flex justify-end gap-3">
                <Button type="button" variant="ghost" size="sm" onClick={close} disabled={saving}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant={deciding.kind === "reject" || change === "remove" ? "danger" : "primary"}
                  isLoading={saving}
                  disabled={saving || Boolean(blocked)}
                >
                  {deciding.kind === "reject"
                    ? "Reject"
                    : change === "remove"
                      ? "Remove from the list"
                      : change === "confirm_list"
                        ? "Confirm the list"
                        : "Approve and verify"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
