import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeText, extractIndicators, normalize, scoredText, verdictFor } from "../src/lib/rules.ts";
import { DEMO } from "../src/lib/demo.ts";

const DIGITAL_ARREST =
  "This is officer Sharma from CBI. A parcel in your name was seized with drugs. There is an arrest warrant. " +
  "Do not tell anyone in your family. Transfer your savings to the RBI verification account.";

test("classic digital-arrest script is a SCAM", () => {
  const r = analyzeText(DIGITAL_ARREST);
  assert.equal(r.verdict, "SCAM");
  assert.ok(r.risk >= 85, `risk ${r.risk}`);
  const ids = r.tactics.map((t) => t.id);
  for (const id of ["authority", "threat", "isolation", "money"]) assert.ok(ids.includes(id as never), id);
});

test("ordinary call stays LOW", () => {
  const r = analyzeText("Hi grandma, I will come for lunch on Sunday. Mom says hello.");
  assert.equal(r.verdict, "LOW");
  assert.equal(r.risk, 0);
  assert.deepEqual(r.tactics, []);
});

test("repeating a tactic does not raise the score (noisy-OR over distinct tactics)", () => {
  const once = analyzeText("Share the OTP.").risk;
  const many = analyzeText("Share the OTP. Share the OTP. Share the OTP now, the OTP!").risk;
  assert.equal(once, analyzeText("otp").risk);
  assert.ok(many <= analyzeText("Share the OTP immediately.").risk);
});

test("speech-to-text spellings are normalised", () => {
  assert.match(normalize("I am from the C B I, install any desk"), /cbi.*anydesk/);
  assert.match(normalize("you are under digital a rest"), /digital arrest/);
  assert.equal(analyzeText("this is the c b i").tactics[0]?.id, "authority");
});

test("indicators: spaced phone numbers, UPI IDs and IFSC are extracted", () => {
  const ind = extractIndicators("Call 98765 43210 or pay cbi.verify@okaxis, IFSC SBIN0001234, account 123456789012");
  assert.deepEqual(ind.phones, ["9876543210"]);
  assert.deepEqual(ind.upiIds, ["cbi.verify@okaxis"]);
  assert.deepEqual(ind.ifsc, ["SBIN0001234"]);
  assert.ok(ind.accounts.includes("123456789012"));
});

test("verdict thresholds", () => {
  assert.equal(verdictFor(70), "SCAM");
  assert.equal(verdictFor(69), "SUSPICIOUS");
  assert.equal(verdictFor(35), "SUSPICIOUS");
  assert.equal(verdictFor(34), "LOW");
});

test("worst case: huge noisy input stays fast and bounded", () => {
  const big = "a".repeat(20_000) + " otp " + "9".repeat(5_000);
  const t0 = performance.now();
  const r = analyzeText(big);
  assert.ok(performance.now() - t0 < 500, "under 500 ms");
  assert.ok(r.risk >= 0 && r.risk <= 100);
});

test("real call: a yes to PauseLine's question counts, its warnings never do", () => {
  const r = analyzeText(scoredText(DEMO.map(([sp, t]) => `${sp}: ${t}`)));
  assert.equal(r.verdict, "SCAM");
  assert.equal(scoredText(["AGENT: Is he asking for an OTP?", "USER: No no"]), "No no");
  assert.equal(scoredText(["AGENT: Is he asking for an OTP?", "USER: yes but not money"]), "yes but not money");
  assert.equal(scoredText(["AGENT: Real police never ask for money.", "USER: yes"]), "yes");
  assert.equal(scoredText(["AGENT: Is he asking for an OTP?", "USER: uh, haan"]), "Is he asking for an OTP?\nuh, haan");
});
