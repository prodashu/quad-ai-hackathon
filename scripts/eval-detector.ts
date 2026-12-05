/** Scores the labelled corpus with the rule engine: `node scripts/eval-detector.ts [-v]`. */
import { readFileSync } from "node:fs";
import { analyzeText, scoredText } from "../src/lib/rules.ts";

type Item = { id: string; label: "SCAM" | "BENIGN"; lang: string; lines: string[] };
const corpus: Item[] = JSON.parse(readFileSync(new URL("../test/fixtures/scam-corpus.json", import.meta.url), "utf8"));
const verbose = process.argv.includes("-v");
// Never used for tuning: the weights were set without reading these transcripts.
export const HOLDOUT = ["scam-trai-2", "scam-son-arrest-2", "scam-investment-1", "scam-sextortion-1", "benign-lawyer-1", "benign-insurance-1", "benign-dnd-trai-1", "benign-family-video-1"];

for (const [name, set] of [["train", corpus.filter((c) => !HOLDOUT.includes(c.id))], ["holdout", corpus.filter((c) => HOLDOUT.includes(c.id))], ["all", corpus]] as const) {
let tp = 0, fp = 0, fn = 0, tn = 0, susBenign = 0;
for (const c of set) {
  const r = analyzeText(scoredText(c.lines));
  const flagged = r.verdict === "SCAM";
  if (c.label === "SCAM") flagged ? tp++ : fn++;
  else {
    flagged ? fp++ : tn++;
    if (r.verdict === "SUSPICIOUS") susBenign++;
  }
  const wrong = (c.label === "SCAM") !== flagged;
  if (name === "all" && (verbose || wrong)) console.log(`${wrong ? "MISS" : "ok  "} ${c.label.padEnd(6)} ${String(r.risk).padStart(3)} ${r.verdict.padEnd(10)} ${c.id} [${r.tactics.map((t) => t.id).join(",")}]`);
}
const precision = tp / (tp + fp || 1), recall = tp / (tp + fn || 1);
console.log(`${name.padEnd(7)} n=${set.length} tp=${tp} fp=${fp} fn=${fn} tn=${tn} benign-suspicious=${susBenign} precision=${precision.toFixed(3)} recall=${recall.toFixed(3)} f1=${((2 * precision * recall) / (precision + recall || 1)).toFixed(3)}`);
}
