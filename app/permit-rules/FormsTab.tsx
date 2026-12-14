"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ExternalLink, FileText, Plus, RefreshCw, X } from "lucide-react";
import { adminFetch } from "@/lib/admin-api";
import Button from "@/components/shared/Button";
import {
  aboutWords,
  boxWords,
  checkWords,
  formDay,
  formState,
  FORM_STATE_WORDS,
  groupForms,
  waitingCount,
  whyNotAddable,
  type FormGroup,
  type FormState,
  type FormVersion,
  type NewForm,
} from "@/lib/permit-forms";

/**
 * The forms library (Gus, 14 Dec 2026). Every official form Ant uses is fetched once from the government's own link and
 * kept here with its source, the revision it prints and when the official file was last compared with our copy. A
 * version counts only after an admin approves it; when the official file changes, the new one waits here.
 */

const EMPTY: NewForm = { place: "", name: "", source_url: "", source_page: "" };

const STATE_STYLES: Record<FormState, string> = {
  current: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  new_version: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  waiting: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  none: "bg-gray-500/15 text-gray-600 dark:text-gray-400",
};

const FIELD =
  "w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary min-h-[44px]";
const LABEL = "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1";

async function readJson<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || "That did not work. Please try again.");
  return body;
}

function VersionLine({
  version,
  label,
  busy,
  onOpen,
  children,
}: {
  version: FormVersion;
  label: string;
  busy: boolean;
  onOpen: (version: FormVersion) => void;
  children?: React.ReactNode;
}) {
  const boxes = boxWords(version);
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 py-3">
      <div className="min-w-0 space-y-1">
        <p className="text-sm text-gray-900 dark:text-white">
          <span className="font-medium">{label}:</span> {aboutWords(version)}
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Fetched {formDay(version.fetched_at) || "on an unknown day"} from{" "}
          <a href={version.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline break-all">
            the official file
            <ExternalLink className="w-3 h-3 flex-shrink-0" aria-hidden />
          </a>
          {version.origin === "check" ? ", found by a check of the official file" : ""}
          {version.status === "approved" ? `. ${checkWords(version)}.` : "."}
          {version.decided_by_name && version.status !== "pending"
            ? ` ${version.status === "rejected" ? "Rejected" : "Approved"} by ${version.decided_by_name}, ${formDay(version.decided_at)}.`
            : ""}
          {version.decision_note ? ` Note: ${version.decision_note}` : ""}
        </p>
        {boxes && (
          <p className={`text-xs ${boxes.warn ? "text-amber-700 dark:text-amber-400 font-medium" : "text-gray-500 dark:text-gray-400"}`}>
            {boxes.text}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={busy} onClick={() => onOpen(version)} icon={<FileText className="w-4 h-4" aria-hidden />}>
          Open our copy
        </Button>
        {children}
      </div>
    </div>
  );
}

export default function FormsTab({ hidden, onWaiting }: { hidden: boolean; onWaiting: (count: number) => void }) {
  const [rows, setRows] = useState<FormVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<NewForm>(EMPTY);
  const [rejecting, setRejecting] = useState<{ id: string; reason: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const body = await adminFetch("/api/admin/permit-forms").then((r) => readJson<{ forms: FormVersion[] }>(r));
      setRows(body.forms || []);
      onWaiting(waitingCount(body.forms || []));
      setError("");
    } catch (err) {
      console.error("Forms library: loading the forms failed:", err);
      setError(err instanceof Error ? err.message : "The forms could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [onWaiting]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (what: string, key: string, call: () => Promise<string | void>) => {
    setBusy(key);
    setError("");
    setNote("");
    try {
      const said = await call();
      if (said) setNote(said);
      await load();
    } catch (err) {
      console.error(`Forms library: ${what} failed:`, err);
      setError(err instanceof Error ? err.message : `Could not ${what}.`);
    } finally {
      setBusy("");
    }
  };

  const post = (path: string, body: unknown = {}) =>
    adminFetch(`/api/admin/permit-forms${path}`, { method: "POST", body: JSON.stringify(body) });

  const add = () =>
    act("add the form", "add", async () => {
      const made = await post("", form).then((r) => readJson<{ form: FormVersion; new: boolean }>(r));
      setAdding(false);
      setForm(EMPTY);
      return made.new
        ? `Fetched ${made.form.name}. It waits below for your approval.`
        : `We already hold that exact file for ${made.form.name}. Nothing was added.`;
    });

  const check = () =>
    act("check the forms", "check", async () => {
      const done = await post("/check").then((r) => readJson<{ checked: { same: number; changed: number; unreachable: number } }>(r));
      const { same, changed, unreachable } = done.checked;
      return `Compared with the official files: ${same} the same, ${changed} changed, ${unreachable} could not be reached.`;
    });

  const open = (version: FormVersion) =>
    act("open the saved copy", `open-${version.id}`, async () => {
      const body = await adminFetch(`/api/admin/permit-forms/${version.id}/file`).then((r) => readJson<{ url: string }>(r));
      window.open(body.url, "_blank", "noopener,noreferrer");
    });

  const approve = (version: FormVersion) =>
    act("approve the form", `decide-${version.id}`, async () => {
      await post(`/${version.id}/approve`).then((r) => readJson(r));
      return `${version.name} (${version.revision || "no revision printed"}) is now the version in use.`;
    });

  const reject = () => {
    if (!rejecting) return;
    const { id, reason } = rejecting;
    return act("reject the form", `decide-${id}`, async () => {
      await post(`/${id}/reject`, { note: reason }).then((r) => readJson(r));
      setRejecting(null);
    });
  };

  const groups: FormGroup[] = groupForms(rows);
  const blocked = whyNotAddable(form);
  const set = (key: keyof NewForm) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  if (hidden) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600 dark:text-gray-300 max-w-3xl">
          One saved copy of every official form, fetched from the government&apos;s own link. A version is used only after
          you approve it. When the official file changes, the new one waits here and the approved copy stays as it is.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" isLoading={busy === "check"} disabled={Boolean(busy)} onClick={() => void check()} icon={<RefreshCw className="w-4 h-4" aria-hidden />}>
            Check the official files now
          </Button>
          <Button size="sm" disabled={Boolean(busy)} onClick={() => setAdding((v) => !v)} icon={<Plus className="w-4 h-4" aria-hidden />}>
            Add a form
          </Button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 bg-red-400/20 border border-red-400/50 rounded-lg text-red-500 dark:text-red-400 text-sm">
          {error}
        </div>
      )}
      {note && (
        <div role="status" className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-700 dark:text-emerald-300 text-sm">
          {note}
        </div>
      )}

      {adding && (
        <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 space-y-3">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">Add a form</h2>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="form-place" className={LABEL}>Place</label>
              <input id="form-place" className={FIELD} placeholder="Cape Coral, FL" value={form.place} onChange={set("place")} maxLength={80} />
            </div>
            <div>
              <label htmlFor="form-name" className={LABEL}>Form name, as the document list has it</label>
              <input id="form-name" className={FIELD} placeholder="Notice of Commencement" value={form.name} onChange={set("name")} maxLength={120} />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="form-link" className={LABEL}>Official link to the PDF</label>
              <input id="form-link" className={FIELD} placeholder="https://www.capecoral.gov/..." value={form.source_url} onChange={set("source_url")} maxLength={600} inputMode="url" />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="form-page" className={LABEL}>Official page that links to it (optional)</label>
              <input id="form-page" className={FIELD} placeholder="https://www.capecoral.gov/.../permit_document_center.php" value={form.source_page} onChange={set("source_page")} maxLength={600} inputMode="url" />
            </div>
          </div>
          {blocked && <p className="text-sm text-gray-500 dark:text-gray-400">{blocked}</p>}
          <div className="flex gap-2">
            <Button size="sm" isLoading={busy === "add"} disabled={Boolean(blocked) || Boolean(busy)} onClick={() => void add()}>
              Fetch and save it
            </Button>
            <Button variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {loading && <p className="text-sm text-gray-500 dark:text-gray-400">Loading the forms…</p>}
      {!loading && groups.length === 0 && !error && (
        <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
          No forms are saved yet. Add the first one with its official link.
        </div>
      )}

      {groups.map((group) => {
        const state = formState(group);
        return (
          <section key={`${group.place}-${group.name}`} className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-gray-900 dark:text-white">{group.name}</h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">{group.place}</p>
              </div>
              <span className={`inline-block rounded-full px-2 py-0.5 text-xs ${STATE_STYLES[state]}`}>{FORM_STATE_WORDS[state]}</span>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-gray-700/50">
              {group.current && <VersionLine version={group.current} label="In use" busy={Boolean(busy)} onOpen={(v) => void open(v)} />}
              {group.waiting.map((version) => (
                <div key={version.id}>
                  <VersionLine version={version} label={group.current ? "New version" : "Waiting"} busy={Boolean(busy)} onOpen={(v) => void open(v)}>
                    <Button size="sm" isLoading={busy === `decide-${version.id}`} disabled={Boolean(busy)} onClick={() => void approve(version)} icon={<Check className="w-4 h-4" aria-hidden />}>
                      Approve
                    </Button>
                    <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => setRejecting({ id: version.id, reason: "" })} icon={<X className="w-4 h-4" aria-hidden />}>
                      Reject
                    </Button>
                  </VersionLine>
                  {rejecting?.id === version.id && (
                    <div className="pb-3 space-y-2">
                      <label htmlFor={`reject-${version.id}`} className={LABEL}>Why is it rejected?</label>
                      <input id={`reject-${version.id}`} className={FIELD} value={rejecting.reason} maxLength={500} onChange={(e) => setRejecting({ id: version.id, reason: e.target.value })} />
                      <div className="flex gap-2">
                        <Button variant="danger" size="sm" disabled={!rejecting.reason.trim() || Boolean(busy)} onClick={() => void reject()}>
                          Reject this version
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setRejecting(null)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
              {group.older.map((version) => (
                <VersionLine key={version.id} version={version} label={version.status === "rejected" ? "Rejected" : "Earlier version"} busy={Boolean(busy)} onOpen={(v) => void open(v)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
