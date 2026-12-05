import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeText, extractIndicators, normalize, scoredText, verdictFor } from "../src/lib/rules.ts";
import { DEMO } from "../src/lib/demo.ts";
import { readFileSync } from "node:fs";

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

test("repeating a tactic does not raise the score; a request outranks a mention", () => {
  const once = analyzeText("Share the OTP.").risk;
  assert.equal(analyzeText("Share the OTP. Share the OTP. Share the OTP, the OTP").risk, once);
  assert.ok(analyzeText("otp").risk < once);
});

test("negation: safety advice never counts (English and Hindi word order)", () => {
  assert.deepEqual(analyzeText("We will never ask for your OTP, PIN or CVV on a call.").tactics, []);
  assert.deepEqual(analyzeText("phone pe koi details ya OTP mat dijiye").tactics, []);
  assert.equal(analyzeText("OTP batao, nahi to arrest ho jaoge").verdict !== "LOW", true, "'nahi to' means otherwise, not a negation");
});

test("reported or hypothetical scam talk is not a live scam", () => {
  assert.equal(analyzeText("Koi bolega main CBI se hoon, aap giraftaar ho, kisi ko mat batana. Sab jhooth hai.").risk, 0);
  assert.equal(analyzeText("किसी ने सीबीआई बनकर कहा कि आप गिरफ्तार हैं").risk, 0);
});

test("Devanagari and Hinglish scripts are scored", () => {
  const hi = analyzeText("मैं सीबीआई से बोल रहा हूँ। आपके खिलाफ गिरफ्तारी वारंट है। किसी को मत बताना। पैसे आरबीआई खाते में ट्रांसफर कीजिए।");
  assert.equal(hi.verdict, "SCAM");
  assert.equal(analyzeText("main crime branch se, aap giraftaar honge, ghar walon ko mat batana, saara paisa is account mein transfer karo").verdict, "SCAM");
});

test("script order: stages seen in order score higher than the same stages reversed", () => {
  const inOrder = analyzeText("Your parcel was seized with drugs.\nThis is officer Rao from CBI.\nAn arrest warrant is issued.");
  const reversed = analyzeText("An arrest warrant is issued.\nThis is officer Rao from CBI.\nYour parcel was seized with drugs.");
  assert.deepEqual(inOrder.stages, ["hook", "authority", "accusation"]);
  assert.ok(inOrder.risk > reversed.risk, `${inOrder.risk} > ${reversed.risk}`);
});

test("labelled corpus: no legit call is called a scam; at least 90% of scams are caught", () => {
  const corpus: { label: string; lines: string[] }[] = JSON.parse(readFileSync(new URL("./fixtures/scam-corpus.json", import.meta.url), "utf8"));
  const scams = corpus.filter((c) => c.label === "SCAM");
  const caught = scams.filter((c) => analyzeText(scoredText(c.lines)).verdict === "SCAM").length;
  assert.equal(corpus.filter((c) => c.label === "BENIGN" && analyzeText(scoredText(c.lines)).verdict === "SCAM").length, 0);
  assert.ok(caught / scams.length >= 0.9, `recall ${caught}/${scams.length}`);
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
