import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aboutWords,
  boxWords,
  checkWords,
  formState,
  groupForms,
  sizeWords,
  waitingCount,
  whyNotAddable,
  type FormVersion,
} from "./permit-forms.ts";

const base = { place: "Cape Coral, FL", name: "Notice of Commencement", source_url: "https://www.capecoral.gov/noc.pdf", sha256: "a", bytes: 280567 };
const version = (patch: Partial<FormVersion>): FormVersion => ({ id: "1", status: "pending", ...base, ...patch });

test("versions of one form are shown together: the one in use, what waits, and the older ones", () => {
  const rows = [
    version({ id: "old", status: "replaced", created_at: "2026-10-26T00:00:00Z" }),
    version({ id: "now", status: "approved", created_at: "2026-12-14T10:00:00Z" }),
    version({ id: "next", status: "pending", created_at: "2026-12-14T11:00:00Z" }),
    version({ id: "owl", name: "Burrowing Owl Gopher Tortoise Affidavit", status: "approved" }),
    version({ id: "lee", place: "Lee County, FL", status: "pending" }),
  ];
  const groups = groupForms(rows);
  assert.deepEqual(groups.map((g) => `${g.place}: ${g.name}`), [
    "Cape Coral, FL: Burrowing Owl Gopher Tortoise Affidavit",
    "Cape Coral, FL: Notice of Commencement",
    "Lee County, FL: Notice of Commencement",
  ]);
  const noc = groups[1];
  assert.equal(noc.current?.id, "now");
  assert.deepEqual(noc.waiting.map((v) => v.id), ["next"]);
  assert.deepEqual(noc.older.map((v) => v.id), ["old"]);
  assert.deepEqual(groups.map(formState), ["current", "new_version", "waiting"]);
  assert.equal(waitingCount(rows), 2);
});

test("the last comparison with the official file is said plainly", () => {
  assert.equal(checkWords(version({})), "Not compared with the official file yet");
  assert.equal(checkWords(version({ check_result: "same", checked_at: "2026-12-14T15:00:00Z" })), "Same as the official file, checked 14 Dec 2026");
  assert.equal(checkWords(version({ check_result: "changed", checked_at: "2026-12-14T15:00:00Z" })), "The official site has a different file, seen 14 Dec 2026");
  assert.equal(checkWords(version({ check_result: "unreachable", checked_at: "2026-12-14T15:00:00Z" })), "The official site could not be reached on 14 Dec 2026");
});

test("a form is described by what the file says about itself", () => {
  assert.equal(aboutWords(version({ revision: "Revised 09/15/2026", pages: 1, fillable_fields: 38 })), "Revised 09/15/2026 · 1 page · 38 boxes to fill in · 274 KB");
  assert.equal(aboutWords(version({ bytes: 1497801, pages: 2 })), "No revision printed on the form · 2 pages · 1.4 MB");
  assert.equal(sizeWords(0), "");
});

test("a waiting version says what it means for Ant's prefill", () => {
  assert.equal(boxWords(version({})), null);
  assert.equal(boxWords(version({ status: "approved", boxes: { added: [], removed: [] } })), null);
  assert.deepEqual(boxWords(version({ boxes: { added: [], removed: [] } })), {
    text: "Same boxes as the version in use. Ant's prefill works with it as it is.",
    warn: false,
  });
  assert.equal(boxWords(version({ boxes: { added: ["Amount of bond"], removed: [] } }))?.warn, false);
  const renamed = boxWords(version({ boxes: { added: ["Owner information Name"], removed: ["Owners Phone", "Email 1"] } }));
  assert.equal(renamed?.warn, true);
  assert.match(renamed?.text ?? "", /^2 boxes of the version in use are gone or renamed\. Ant's prefill must be matched/);
});

test("a form needs its place, its name and an https link before it is fetched", () => {
  const ok = { place: "Cape Coral, FL", name: "Notice of Commencement", source_url: "https://www.capecoral.gov/noc.pdf", source_page: "" };
  assert.equal(whyNotAddable(ok), "");
  assert.match(whyNotAddable({ ...ok, place: " " }), /place/);
  assert.match(whyNotAddable({ ...ok, name: "x" }), /name/);
  assert.match(whyNotAddable({ ...ok, source_url: "http://www.capecoral.gov/noc.pdf" }), /https/);
});
