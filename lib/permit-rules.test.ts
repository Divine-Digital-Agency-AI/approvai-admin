import assert from "node:assert/strict";
import { test } from "node:test";
import {
  approveBody,
  formFor,
  listTitle,
  originWords,
  plainDay,
  ruleState,
  verifiedCount,
  whyNotApprovable,
} from "./permit-rules.ts";

const TODAY = new Date("2026-12-14T12:00:00Z");
const FILLED = {
  name: "Site Plan",
  when: "always",
  who: "contractor",
  source_url: "https://www.capecoral.gov/guideline.pdf",
  source_title: "",
  source_date: "2026-03-01",
  note: "",
};

test("a rule cannot be approved without its official source and that source's date", () => {
  assert.equal(whyNotApprovable("add", FILLED, TODAY), "");
  assert.match(whyNotApprovable("add", { ...FILLED, source_url: "" }, TODAY), /official source/);
  assert.equal(whyNotApprovable("verify", { ...FILLED, source_url: "", source_title: "Permitting Guideline" }, TODAY), "");
  assert.match(whyNotApprovable("change", { ...FILLED, source_date: "" }, TODAY), /date of the source/);
  assert.match(whyNotApprovable("add", { ...FILLED, source_url: "capecoral.gov/page" }, TODAY), /https/);
  assert.match(whyNotApprovable("add", { ...FILLED, source_date: "2026-02-30" }, TODAY), /YYYY-MM-DD/);
  assert.equal(whyNotApprovable("add", { ...FILLED, source_date: "2026-01" }, TODAY), "", "a month-only source date");
  assert.match(whyNotApprovable("add", { ...FILLED, source_date: "2026-13" }, TODAY), /YYYY-MM-DD/);
  assert.match(whyNotApprovable("add", { ...FILLED, source_date: "2027-01" }, TODAY), /future/);
  assert.equal(whyNotApprovable("add", { ...FILLED, source_date: "2026-12" }, TODAY), "", "this month is not the future");
  assert.match(whyNotApprovable("add", { ...FILLED, source_date: "2027-01-01" }, TODAY), /future/);
  assert.match(whyNotApprovable("add", { ...FILLED, name: " " }, TODAY), /name/);
});

test("a removal needs a source or a reason; confirming the whole list needs nothing typed", () => {
  const empty = { ...FILLED, source_url: "", source_date: "" };
  assert.match(whyNotApprovable("remove", empty, TODAY), /why it is removed/);
  assert.equal(whyNotApprovable("remove", { ...empty, note: "The city dropped it on 1 Mar 2026." }, TODAY), "");
  assert.equal(whyNotApprovable("confirm_list", empty, TODAY), "");
});

test("the approve box starts from the proposal and sends only what was filled in", () => {
  const form = formFor({ document: "Boundary survey", item: { when: "only for pan roofs", who: "surveyor" } });
  assert.deepEqual(form, {
    name: "Boundary survey",
    when: "only for pan roofs",
    who: "surveyor",
    source_url: "",
    source_title: "",
    source_date: "",
    note: "",
  });
  assert.deepEqual(approveBody({ ...FILLED, note: "  checked  " }), {
    rule: { name: "Site Plan", when: "always", who: "contractor", source_url: FILLED.source_url, source_date: "2026-03-01" },
    note: "checked",
  });
});

test("plain words for where a proposal came from and where a rule stands", () => {
  assert.equal(originWords({ origin: "chat", item: {} }), "Someone told Ant in chat");
  assert.equal(originWords({ origin: "chat", item: { from_expert: true } }), "Someone told Ant in chat (a permit expert)");
  assert.equal(originWords({ origin: "page_change", item: {} }), "The official page changed");
  assert.equal(listTitle({ place: "Cape Coral, FL", permit_kind: "screen enclosure" }), "Screen enclosure in Cape Coral, FL");
  assert.equal(ruleState({ is_verified: true, shown_to_customers: true }), "verified");
  assert.equal(ruleState({ is_verified: false, shown_to_customers: true }), "not_verified");
  assert.equal(ruleState({ is_verified: false, shown_to_customers: false }), "hidden");
  assert.equal(ruleState({ not_needed: true }), "removed");
});

test("the count leaves out what customers never see", () => {
  const items = [
    { is_verified: true, shown_to_customers: true },
    { is_verified: false, shown_to_customers: true },
    { is_verified: false, shown_to_customers: false },
    { not_needed: true },
  ];
  assert.equal(verifiedCount({ items }), "1 of 2 verified");
});

test("days read plainly", () => {
  assert.equal(plainDay("2026-03-01"), "1 Mar 2026");
  assert.equal(plainDay("2026-01"), "Jan 2026");
  assert.equal(plainDay("2026-12-14T09:30:00+00:00"), "14 Dec 2026");
  assert.equal(plainDay(""), "");
  assert.equal(plainDay("soon"), "");
});
