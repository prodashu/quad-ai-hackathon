/**
 * Instant, deterministic scam-tactic detector for live call transcripts.
 * Shared by the browser (runs on every caption line) and the server (merged with Gemini).
 *
 * Approach: per-tactic regex alternation on normalised text (cheapest correct option for
 * ~100 patterns; Aho-Corasick cannot express word gaps), scored with noisy-OR over distinct
 * tactics: risk = 1 - prod(1 - p_i), so repeats never inflate the score.
 */

export type TacticId = "authority" | "threat" | "isolation" | "urgency" | "money" | "credentials" | "remote";
export type Verdict = "SCAM" | "SUSPICIOUS" | "LOW";
export type Tactic = { id: TacticId; label: string; p: number; fact: string; patterns: RegExp[] };
export type TacticHit = { id: TacticId; label: string; fact: string; evidence: string };
export type Indicators = { phones: string[]; upiIds: string[]; accounts: string[]; ifsc: string[] };
export type RuleResult = { risk: number; verdict: Verdict; tactics: TacticHit[]; indicators: Indicators };

export const TACTICS: Tactic[] = [
  {
    id: "authority",
    label: "Fake authority",
    p: 0.35,
    fact: "Scammers pose as CBI, police, customs, TRAI or RBI. Real officers never handle cases over phone or video calls.",
    patterns: [
      /\b(cbi|ncb|enforcement directorate|crime branch|cyber cell|cyber crime (department|branch)|narcotics|customs (department|officer)|trai|income tax (department|officer)|reserve bank|rbi)\b/,
      /\b(police|inspector|officer|dcp|sho|ips|investigating officer|commissioner)\b/,
      /\b(supreme court|high court|judge|magistrate|court order)\b/,
    ],
  },
  {
    id: "threat",
    label: "Threat of arrest",
    p: 0.35,
    fact: "There is no such thing as a 'digital arrest' in Indian law. Nobody can arrest you over a video call.",
    patterns: [
      /\b(digital arrest|arrest(ed)?|arrest warrant|warrant|fir|case (is )?(registered|filed)|jail|custody|legal action)\b/,
      /\b(money laundering|drugs?|narcotics|illegal (items|parcel|transactions?)|contraband|human trafficking|terror(ist)? funding)\b/,
      /\b(parcel|courier|fedex|dhl|package)\b.{0,40}\b(seized|caught|illegal|drugs?|in your name)\b/,
      /\b(aadhaar|sim|mobile number|bank account)\b.{0,30}\b(misused|linked|blocked|suspended|used in)\b/,
    ],
  },
  {
    id: "isolation",
    label: "Keep it secret",
    p: 0.6,
    fact: "Real police never tell you to hide a case from your family. Secrecy is how scammers keep you alone.",
    patterns: [
      /\b(do ?n[o']?t|never|must not|should not) (tell|inform|share (this )?with|discuss with) .{0,20}(anyone|anybody|family|relatives?|children|son|daughter|wife|husband|bank|police)\b/,
      /\b(keep (this|it) (a )?(secret|confidential)|confidential (matter|case|investigation)|national secret|official secrets? act)\b/,
      /\b(do ?n[o']?t|never) (disconnect|hang up|cut the call|end the call|leave the (call|camera|room))\b/,
      /\b(stay|remain|be) (on|in front of) (the )?(video )?(call|camera)\b/,
      /\b(lock (the|your) (door|room)|sit alone|stay alone|nobody should (enter|know))\b/,
    ],
  },
  {
    id: "urgency",
    label: "Pressure and deadline",
    p: 0.2,
    fact: "Scammers rush you so you cannot think or check. A real case gives you time and written notice.",
    patterns: [
      /\b(immediately|right now|urgent(ly)?|last (chance|warning)|within (\d+|one|two|three|24) (minutes?|hours?)|before (\d+|today|tonight|evening))\b/,
      /\b(otherwise|or else) .{0,30}\b(arrest|jail|blocked|frozen|case)\b/,
    ],
  },
  {
    id: "money",
    label: "Money for 'verification'",
    p: 0.6,
    fact: "No agency 'verifies' your money by asking you to transfer it. Any such transfer is theft.",
    patterns: [
      /\b(transfer|send|move|deposit|pay)\b.{0,40}\b(money|amount|funds?|savings|rupees|lakh|crore|balance)\b/,
      /\b(verification|safe|secure|rbi|government|escrow|supervised) account\b/,
      /\b(fund|money|asset|account) verification\b/,
      /\b(security deposit|bail (amount|money)|fine|penalty|refundable|clearance (fee|certificate))\b/,
      /\b(rtgs|neft|imps|upi|fixed deposit|break (your|the) fd|mutual funds?)\b/,
    ],
  },
  {
    id: "credentials",
    label: "Asks for OTP or bank details",
    p: 0.55,
    fact: "Never share an OTP, PIN, CVV or password. No real officer or bank will ever ask for it.",
    patterns: [
      /\b(otp|one time password|pin|cvv|password|net ?banking (login|password)|card number|bank details|account (number|details))\b/,
      /\b(aadhaar|pan) (number|card) (details|photo|copy)\b/,
    ],
  },
  {
    id: "remote",
    label: "Install an app or share screen",
    p: 0.6,
    fact: "Apps like AnyDesk or TeamViewer let scammers control your phone and empty your bank account.",
    patterns: [
      /\b(anydesk|teamviewer|quick ?support|rustdesk|airdroid|screen ?share|share (your|the) screen)\b/,
      /\b(install|download)\b.{0,30}\b(app|application|apk|skype|software)\b/,
    ],
  },
];

/** Speech-to-text spellings that should read as the canonical word. */
const STT_VARIANTS: [RegExp, string][] = [
  [/\bc\.? ?b\.? ?i\b|\bsee bee eye\b/g, "cbi"],
  [/\be\.? ?d\.? (officer|department|case)\b/g, "enforcement directorate $1"],
  [/\bany ?desk\b/g, "anydesk"],
  [/\bteam ?viewer\b/g, "teamviewer"],
  [/\bo\.? ?t\.? ?p\b/g, "otp"],
  [/\baadh?a+r\b|\badhaar\b/g, "aadhaar"],
  [/\bdigit(al)? a ?rest\b/g, "digital arrest"],
  [/\bdon'?t\b/g, "dont"],
];

/**
 * Lowercase, unify quotes and punctuation, and map common speech-to-text variants.
 */
export function normalize(text: string): string {
  let t = String(text || "").toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9@.'\s+-]/g, " ");
  for (const [re, sub] of STT_VARIANTS) t = t.replace(re, sub);
  return t.replace(/\s+/g, " ").trim();
}

/**
 * Pull the scammer's identifiers out of the transcript, for the complaint.
 */
export function extractIndicators(text: string): Indicators {
  const raw = String(text || "");
  // STT often spaces digits out ("98 765 43210"): join digit groups before matching.
  const joined = raw.replace(/(\d)[\s-]+(?=\d)/g, "$1");
  const uniq = (arr: string[]) => [...new Set(arr)];
  const phones = uniq((joined.match(/(?:\+?91)?[6-9]\d{9}\b/g) || []).map((p) => p.replace(/^\+?91/, "").slice(-10)));
  const upiIds = uniq((raw.toLowerCase().match(/\b[a-z0-9._-]{2,64}@[a-z]{2,30}\b(?!\.)/g) || []));
  const accounts = uniq((joined.match(/\b\d{9,18}\b/g) || []).filter((n) => !phones.some((p) => n.endsWith(p) && n.length <= 12)));
  const ifsc = uniq((raw.toUpperCase().match(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g) || []));
  return { phones, upiIds, accounts, ifsc };
}

/**
 * Score a transcript. Each tactic counts once (noisy-OR); a classic digital-arrest
 * combination (authority + money/credentials + secrecy/threat) is floored at 85.
 */
export function analyzeText(text: string): RuleResult {
  const norm = normalize(text);
  const tactics: TacticHit[] = [];
  for (const t of TACTICS) {
    for (const re of t.patterns) {
      const m = norm.match(re);
      if (m) {
        tactics.push({ id: t.id, label: t.label, fact: t.fact, evidence: m[0] });
        break;
      }
    }
  }
  const found = new Set(tactics.map((t) => t.id));
  let risk = 1 - TACTICS.filter((t) => found.has(t.id)).reduce((acc, t) => acc * (1 - t.p), 1);
  risk = Math.round(risk * 100);
  const classic = found.has("authority") && (found.has("money") || found.has("credentials")) && (found.has("isolation") || found.has("threat"));
  if (classic) risk = Math.max(risk, 85);
  return { risk, verdict: verdictFor(risk), tactics, indicators: extractIndicators(text) };
}

/** 70+ is a scam, 35+ is suspicious. */
// "Affirm intent" (as in Rasa/Dialogflow): a yes right after one of PauseLine's questions, with no negation later in the line.
const AFFIRM =
  /^(?:user|scammer):\s*(?:(?:uh+|um+)[\s,]*)?(?:yes|yeah|yep|yup|sure|okay|ok|correct|right|all|everything|sab|haan?|ha+|ji)\b(?!.*\b(?:no|not|nahi|na)\b)/i;

/**
 * Text to score from "SPEAKER: text" lines: every non-agent line, plus an agent question the
 * user just answered "yes" to. PauseLine's own warnings never count.
 * shortcut: one-turn yes/no matching only, upgrade to Gemini-only scoring if it misfires.
 */
export function scoredText(lines: string[]): string {
  const out: string[] = [];
  lines.forEach((line, i) => {
    const agent = /^agent:/i.test(line);
    if (!agent) out.push(line.replace(/^\w+:\s*/, ""));
    else if (line.trim().endsWith("?") && AFFIRM.test(lines[i + 1] ?? "")) out.push(line.replace(/^agent:\s*/i, ""));
  });
  return out.join("\n");
}

export function verdictFor(risk: number): Verdict {
  if (risk >= 70) return "SCAM";
  if (risk >= 35) return "SUSPICIOUS";
  return "LOW";
}
