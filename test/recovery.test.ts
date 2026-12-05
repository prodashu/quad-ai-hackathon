import { test } from "node:test";
import assert from "node:assert/strict";
import { LOSSES, STEPS, plan } from "../src/lib/recovery.ts";

const order = { now: 0, today: 1, week: 2 };

test("money starts with 1930 and ends with the week steps", () => {
  const p = plan(["money"]);
  assert.equal(p[0].id, "call1930");
  assert.ok(p.some((s) => s.id === "fir"));
});

test("several losses merge without duplicates, most urgent first", () => {
  const p = plan(["money", "otp", "app", "account"]);
  assert.equal(new Set(p.map((s) => s.id)).size, p.length);
  assert.equal(p[0].id, "disconnect");
  for (let i = 1; i < p.length; i++) assert.ok(order[p[i - 1].when] <= order[p[i].when]);
});

test("nothing picked, nothing shown; every loss has a plan with evidence", () => {
  assert.deepEqual(plan([]), []);
  for (const l of LOSSES)
    assert.ok(
      plan([l.id]).some((s) => s.id === "evidence"),
      l.id,
    );
});

test("steps are unique, ordered by urgency, and link only to tel: or https", () => {
  assert.equal(new Set(STEPS.map((s) => s.id)).size, STEPS.length);
  for (let i = 1; i < STEPS.length; i++) assert.ok(order[STEPS[i - 1].when] <= order[STEPS[i].when]);
  for (const s of STEPS) if (s.href) assert.match(s.href, /^(tel:\d+|https:\/\/)/);
});
