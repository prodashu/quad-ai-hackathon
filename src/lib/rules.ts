/**
 * Instant, deterministic scam detector for live call transcripts (English, Hinglish, Devanagari Hindi).
 * Shared by the browser (runs on every caption line) and the server (merged with Gemini).
 *
 * Approach (research: Shen et al. 2025 arXiv:2502.03964, PreScam "scam kill chain" arXiv:2605.12243,
 * NegEx/ConText negation and hypothetical scoping): log-odds evidence sum, not noisy-OR.
 *   z = -3 + sum over tactics of w_t * strength + 0.4 * (L - 1) [+ -1.2 for a "visit in person" cue]
 *   risk = 100 * sigmoid(z)
 * - strength: 1 for a request aimed at the listener ("transfer karo", "share the OTP"), 0.5 for a bare mention.
 * - Each tactic counts once (its strongest cue), so repeats never inflate the score.
 * - Negated cues ("never share your OTP", "OTP kisi ko mat batana") and hypothetical or reported lines
 *   ("if someone says he is CBI…") score 0.
 * - L = longest run of the 5 script stages seen in the classic order (LIS by patience sorting).
 * Weights are hand-set from the research and checked on test/fixtures/scam-corpus.json (`node scripts/eval-detector.ts`).
 */

export type TacticId = "authority" | "threat" | "isolation" | "urgency" | "money" | "credentials" | "remote";
export type StageId = "hook" | "authority" | "accusation" | "isolation" | "extraction";
export type Verdict = "SCAM" | "SUSPICIOUS" | "LOW";
export type Tactic = {
  id: TacticId;
  label: string;
  w: number;
  fact: string;
  stage?: StageId;
  /** false where the pattern itself contains the negation ("don't tell anyone"). */
  negatable: boolean;
  patterns: RegExp[];
  mentions?: RegExp[];
};
export type TacticHit = { id: TacticId; label: string; fact: string; evidence: string };
export type Indicators = { phones: string[]; upiIds: string[]; accounts: string[]; ifsc: string[] };
export type RuleResult = { risk: number; verdict: Verdict; tactics: TacticHit[]; stages: StageId[]; indicators: Indicators };

/** The digital-arrest script, in the order scammers run it. */
export const STAGES: { id: StageId; label: string }[] = [
  { id: "hook", label: "Pretext" },
  { id: "authority", label: "Fake officer" },
  { id: "accusation", label: "Accusation" },
  { id: "isolation", label: "Isolation" },
  { id: "extraction", label: "Money ask" },
];

/** Pretext openers (parcel seized, SIM/Aadhaar misused, connection cut): they count as a threat and as the "hook" stage. */
const HOOK: RegExp[] = [
  /\b(parcel|courier|fedex|dhl|blue dart|package)\b.{0,60}\b(seized|caught|illegal|drugs?|in your name|hold|pakda|mile|mila)\b|\b(aapke|your) naam (ka|se|pe) .{0,15}parcel/,
  /\b(aadhaa?r|sim|mobile number|number|account|kyc|pan)\b.{0,40}\b(misused|linked|blocked|suspended|freeze|frozen|used in|being used|used for|use hua|istemal|disconnected|band ho)/,
  /\b(connection|bijli|electricity|meter)\b.{0,40}\b(cut|kaat|disconnect|hata)|(पार्सल|कूरियर).{0,40}(जब्त|पकड|ड्रग्स|मिल)|(आधार|सिम|नंबर|खात).{0,30}(बंद|इस्तेमाल|केस में|लिंक)|(कनेक्शन|बिजली|मीटर).{0,30}(काट|हटा)/,
];

export const TACTICS: Tactic[] = [
  {
    id: "authority",
    label: "Fake authority",
    w: 1.0,
    stage: "authority",
    negatable: true,
    fact: "Scammers pose as CBI, police, customs, TRAI or RBI. Real officers never handle cases over phone or video calls.",
    patterns: [
      /\b(cbi|ncb|enforcement directorate|crime branch|cyber cell|cyber crime( department| branch| police| cell)?|narcotics( control)? bureau|customs|kyc department|head office|bank staff|trai|income tax (department|officer)|reserve bank|rbi)\b/,
      /\b(police|inspector|sub-inspector|officer|dcp|sho|ips|investigating officer|commissioner|constable)\b/,
      /\b(supreme court|high court|judge|magistrate|court order)\b/,
      /(सीबीआई|पुलिस|अधिकारी|इंस्पेक्टर|क्राइम ब्रांच|साइबर (सेल|क्राइम)|कस्टम|आरबीआई|ट्राई|प्रवर्तन निदेशालय|नारकोटिक्स|कोर्ट|न्यायाधीश)/,
    ],
  },
  {
    id: "threat",
    label: "Threat of arrest",
    w: 1.2,
    stage: "accusation",
    negatable: true,
    fact: "There is no such thing as a 'digital arrest' in Indian law. Nobody can arrest you over a video call.",
    patterns: [
      /\b(digital arrest|arrest(ed)?|arrest warrant|warrant|fir|case (is )?(registered|filed)|jail|custody|legal action|ndps|pmla|pocso|case darj|complaint (against|filed against) you)\b|\bgira?ft?aa?r/,
      /\b(money laundering|hawala|drugs?|narcotics|mdma|illegal (items|parcel|transactions?|advertising)|contraband|human trafficking|terror(ist)? funding|fake passport)\b/,
      /(गिरफ्तार|अरेस्ट|वारंट|जेल|एफआईआर|केस दर्ज|मनी लॉ|हवाला|ड्रग्स|गैरकानूनी)/,
      ...HOOK,
    ],
  },
  {
    id: "isolation",
    label: "Keep it secret",
    w: 1.8,
    stage: "isolation",
    negatable: false,
    fact: "Real police never tell you to hide a case from your family. Secrecy is how scammers keep you alone.",
    patterns: [
      /\b(dont|never|must not|should not|do not) (tell|inform|share (this )?with|discuss (this )?with) .{0,20}(anyone|anybody|family|relatives?|children|son|daughter|wife|husband|bank|police)\b/,
      /\b(keep (this|it) (a )?(secret|confidential)|confidential (matter|case|investigation|hai)|national secret|official secrets? act|gupt)\b/,
      /\b(dont|never|do not) (disconnect|hang up|cut the call|end the call|leave the (call|camera|room))\b|\bif you (disconnect|hang up|cut the call)\b/,
      /\b(stay|remain|be) (on|in front of) (the |this )?(video )?(call|camera)\b|\b(join|come on|switch to|aaiye|aao|aa jaiye)\b.{0,20}\b(whatsapp|skype|video)\b|\b(video call|camera)\b.{0,12}\b(on rakh\w*|pe raho|par raho|pe rahiye|par rahiye|pe aaiye|par aaiye)/,
      /\b(lock (the|your) (door|room)|sit alone|stay alone|nobody should (enter|know)|kamra (band|lock)|akele (raho|baitho|rahiye))\b/,
      /(?<!(otp|pin|password|cvv|details?|ओटीपी) .{0,12})\b(kisi|ghar|family|parivar|gharwalon|ghar walon|ghar wale|bete|beti)\b( ko| se| mein)?( bhi)?( kisi ko)? (mat|na|nahi) (batana|batao|bataiye|bolna|kehna)\b/,
      /\b(phone|call)\b.{0,6}\b(cut|kaat\w*|kat\w*|band) (mat|na) |\b(cut|kaat|kat)\w* mat (karna|karo|kijiye)\b/,
      /\b(bank|branch|manager)\b.{0,40}\b(ask|asks|poochhe|puchhe|puche)\b.{0,40}\b(say|tell (them|him|her)|bolna|bol dena|batana)\b/,
      /(?<!ओटीपी .{0,12})किसी को (भी )?(मत|न|नहीं) (बता|बोल)|(फोन|कॉल) (मत|न) काट|(वीडियो कॉल|कैमरे?) (पर|पे|के सामने) (बने|रहिए|रहो|रहें)|(कमरा|दरवाजा) (बंद|लॉक)|गुप्त|गोपनीय/,
    ],
  },
  {
    id: "urgency",
    label: "Pressure and deadline",
    w: 0.5,
    negatable: false,
    fact: "Scammers rush you so you cannot think or check. A real case gives you time and written notice.",
    patterns: [
      /\b(immediately|right now|urgent(ly)?|last (chance|warning)|within (\d+|one|two|three|24) (minutes?|hours?)|before (\d+|today|tonight|evening)|abhi ke abhi|turant|fauran|jaldi (karo|kijiye|kariye)|warna|aaj hi)\b/,
      /\b(otherwise|or else) .{0,30}\b(arrest|jail|blocked|frozen|freeze|case)\b/,
      /(तुरंत|फौरन|अभी के अभी|जल्दी (करो|कीजिए)|वरना|आज रात)/,
    ],
  },
  {
    id: "money",
    label: "Money for 'verification'",
    w: 1.6,
    stage: "extraction",
    negatable: true,
    fact: "No agency 'verifies' your money by asking you to transfer it. Any such transfer is theft.",
    patterns: [
      /\b(transfer|send|move|deposit|pay)\b.{0,40}\b(money|amount|funds?|savings|rupees|lakh|crore|balance)\b/,
      /\bask(s|ed|ing)? (you |me )?for (money|payment|funds|paise)\b/,
      /\b(pay|transfer|send|deposit)\b.{0,20}\b(this|my|our|the following|is|given) account\b|\b(neft|rtgs|imps|payment|transfer)\b.{0,10}\b(kar dijiye|kar do|karo|kijiye)\b|\b(verification|safe|secure|rbi|government|escrow|supervised) account\b|\b(fund|money|asset|account) verification\b/,
      /\b(security deposit|bail (amount|money)|pay (the )?fine|fine (of|amount)|penalty|refundable|clearance (fee|duty|charges?|certificate)|processing fee|customs( clearance)? (duty|fee))\b/,
      /\b(paise?|paisa|rupaye|rupees|amount|raqam|balance|savings|fd)\b.{0,30}\b(bhejo|bhej do|bhejiye|transfer (karo|kijiye|kar do|karna)|jama (karo|kijiye|kar do)|daal do|dalo|daalo|bharo|bhariye|verify (karna|hoga|karo))\b/,
      /\b(fd|fixed deposit) (tod|break|tudwa)|\bbreak (your|the) fd\b|\b(balance|paisa|paise) (batao|bataiye|bolo)\b|\bkitna paisa hai\b/,
      /(पैसे?|रुपये?|राशि|रकम|बैलेंस).{0,30}(भेज|ट्रांसफर|जमा कर|डाल)|(सत्यापन|वेरिफिकेशन) (खात|के लिए)|खाते में (ट्रांसफर|जमा|डाल)/,
    ],
    mentions: [/\b(rtgs|neft|imps|upi|fixed deposit|mutual funds?)\b/],
  },
  {
    id: "credentials",
    label: "Asks for OTP or bank details",
    w: 1.4,
    stage: "extraction",
    negatable: true,
    fact: "Never share an OTP, PIN or CVV. No real officer or bank will ever ask for it.",
    patterns: [
      /\b(share|tell|give|send|read|enter)\b.{0,25}\b(otp|pin(?! ?code)|cvv|password|card number)\b/,
      /\b(otp|pin(?! ?code)|cvv|password|card (ka )?number)\b.{0,15}\b(batao|bataiye|bolo|bol do|bata do|dijiye|daal do|daalo|bhejo|share karo|enter karo|tell me|read out|read it)\b/,
      /(ओटीपी|पिन|पासवर्ड|सीवीवी|कार्ड (का )?नंबर).{0,20}(बताओ|बताइए|बोलो|डाल दीजिए|डालो|दीजिए)/,
    ],
    mentions: [
      /\b(otp|one time password|pin(?! ?code)|cvv|password|net ?banking (login|password)|card number|bank details|account (number|details))\b/,
      /\b(aadhaar|pan) (number|card) (details|photo|copy)\b|(ओटीपी|सीवीवी|पासवर्ड)/,
    ],
  },
  {
    id: "remote",
    label: "Install an app or share screen",
    w: 2.0,
    stage: "extraction",
    negatable: true,
    fact: "Apps like AnyDesk or TeamViewer let scammers control your phone and empty your bank account.",
    patterns: [
      /\b(anydesk|teamviewer|quick ?support|rustdesk|airdroid|screen ?share|share (your|the) screen)\b/,
      /\b(install|download)\b.{0,30}\b(app|application|apk|skype|software)\b|\b(app|apk|skype)\b.{0,15}\b(download|install)/,
      /\b(link|apk)\b.{0,20}\b(bhej|send|click|khol)/,
      /(एनीडेस्क|टीमव्यूअर|स्क्रीन शेयर|ऐप (डाउनलोड|इंस्टॉल)|लिंक (भेज|पर क्लिक))/,
    ],
  },
];

/** Invitation to verify in person or on an official channel: a sign of a real call, unless isolation cues also appear. */
const SAFE =
  /\b(come|visit|aa jaiye|aaiye|aakar|aa jao) .{0,20}\b(police station|thane|branch|office)\b|\b(police station|thane|branch)\b.{0,15}\b(aa jaiye|aaiye|aakar|aa jao|aa jana|visit)\b|\b(written notice|likhit notice|official website|number (printed|written) on|landline pe confirm)\b|(थाने|शाखा|ब्रांच) (आ|आइए|आकर)/;

/** ConText "hypothetical/reported" lines: a warning about scams, a story, a film. Cues on these lines do not count. */
const HYPOTHETICAL =
  /\b(if (someone|anyone|somebody|any one|a caller)|agar koi|koi (bhi )?(bolega|bole|kahe|kahega|kehta|bolta)|aisa (call|phone)|scammers?|fraudsters?|fraud (wale|log)|web series|movie|film|news|khabar|posing as|pretending to be|ban ?kar)\b|अगर कोई|कोई (बोले|कहे|बोलेगा)|ऐसा (फोन|कॉल)|बनकर|खबर|ठग/;

/** Speech-to-text spellings that should read as the canonical word. */
const STT_VARIANTS: [RegExp, string][] = [
  [/\bc\.? ?b\.? ?i\b|\bsee bee eye\b/g, "cbi"],
  [/\bar bee eye\b|\br\.? ?b\.? ?i\b/g, "rbi"],
  [/\be\.? ?d\.? (officer|department|case)\b/g, "enforcement directorate $1"],
  [/\bany ?desk\b/g, "anydesk"],
  [/\bteam ?viewer\b/g, "teamviewer"],
  [/\bo\.? ?t\.? ?p\b/g, "otp"],
  [/\baa?dh?aa?r\b|\ba dhar\b/g, "aadhaar"],
  [/\bdigit(al)? a ?rest\b/g, "digital arrest"],
  [/\bnar ?coatics\b|\bnarco tics\b/g, "narcotics"],
  [/\bfed ex\b/g, "fedex"],
  [/\bsky pe\b/g, "skype"],
  [/\bgir ?af(ter|tar|taar)\b/g, "giraftaar"],
  [/\bem dee em a\b/g, "mdma"],
  [/\bmoney (loan during|laundry|laun dring)\b/g, "money laundering"],
  [/सी बी आई/g, "सीबीआई"],
  [/आर बी आई/g, "आरबीआई"],
  [/एनी डेस्क/g, "एनीडेस्क"],
  [/आधा कार्ड/g, "आधार कार्ड"],
  [/गिर फ्तार/g, "गिरफ्तार"],
  [/मनी लॉन ड्रिंग/g, "मनी लॉन्ड्रिंग"],
];

/** Phrases that look like negation or a cue but are not: masked before matching. */
const PSEUDO: [RegExp, string][] = [
  [/\b(nahi|nahin|nhi) (to|toh)\b|नहीं तो/g, "warna"],
  [/\b(dont|do not) (worry|panic|be afraid)\b|\bno (problem|worries|tension)\b|\bnot only\b|\bno one\b|\bnobody\b/g, "ok"],
  [/\bdelivery\b.{0,20}\botp\b|\botp\b.{0,20}\bdelivery\b/g, "deliverycode"],
  [/\b(digital arrest|arrest)( wale| wala| ka| ke)? (fraud|scam)s?\b|डिजिटल अरेस्ट (फ्रॉड|स्कैम)|\bdigital arrest (jaisa|jaisi)\b|डिजिटल अरेस्ट जैसा/g, "scamtalk"],
];

/**
 * Lowercase, keep Devanagari, unify quotes, turn ?/! into sentence breaks, map speech-to-text variants.
 */
export function normalize(text: string): string {
  let t = String(text || "")
    .normalize("NFC")
    .replace(/़/g, "") // nukta: गिरफ़्तार and गिरफ्तार match alike
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/n't\b/g, "nt")
    .replace(/(^|\s)(no|nahi|nahin|nhi)\s*,/g, "$1. ") // a bare "No," answer is not a negation of what follows
    .replace(/[?!]/g, ".")
    .replace(/[^a-z0-9@.'\s+\-ऀ-ॿ]/g, " ");
  for (const [re, sub] of STT_VARIANTS) t = t.replace(re, sub);
  return t.replace(/\s+/g, " ").trim();
}

const NEG_PRE = new Set(["not", "never", "no", "dont", "didnt", "doesnt", "wont", "cannot", "cant", "nahi", "nahin", "nhi", "mat", "na", "नहीं", "मत", "न"]);
const NEG_POST = new Set(["mat", "nahi", "nahin", "nhi", "na", "नहीं", "मत", "न"]);
const SCOPE_END = new Set(["but", "lekin", "par", "magar", "however", "लेकिन", "मगर"]);

/** NegEx-style: a trigger up to 8 words before the cue (same clause), inside it ("otp mat dijiye"), or a Hindi trigger up to 3 words after it. */
function negated(line: string, start: number, end: number): boolean {
  if (line.slice(start, end).split(" ").some((w) => NEG_POST.has(w))) return true;
  const before = line.slice(0, start).split(/[.।]/).pop()!.split(" ").filter(Boolean);
  for (let i = before.length - 1, n = 0; i >= 0 && n < 8; i--, n++) {
    if (SCOPE_END.has(before[i])) break;
    if (NEG_PRE.has(before[i])) return true;
  }
  return line.slice(end).split(/[.।]/)[0].split(" ").filter(Boolean).slice(0, 3).some((w) => NEG_POST.has(w));
}

const global = (re: RegExp) => new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
const COMPILED = TACTICS.map((t) => ({
  t,
  cues: [...t.patterns.map((re) => ({ re: global(re), s: 1, hook: HOOK.includes(re) })), ...(t.mentions ?? []).map((re) => ({ re: global(re), s: 0.5, hook: false }))],
}));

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
 * Score a transcript ("\n"-separated lines). See the header for the formula. A classic digital-arrest
 * combination (authority + a money/OTP request + secrecy/threat) is floored at 85.
 */
export function analyzeText(text: string): RuleResult {
  const best = new Map<TacticId, { s: number; evidence: string }>();
  const firstSeen = new Map<StageId, number>();
  let safe = false;
  String(text || "")
    .split("\n")
    .forEach((raw, li) => {
      let line = normalize(raw);
      if (!line || HYPOTHETICAL.test(line)) return;
      for (const [re, sub] of PSEUDO) line = line.replace(re, sub);
      if (SAFE.test(line)) safe = true;
      for (const { t, cues } of COMPILED) {
        for (const c of cues) {
          for (const m of line.matchAll(c.re)) {
            if (t.negatable && negated(line, m.index, m.index + m[0].length)) continue;
            const prev = best.get(t.id);
            if (!prev || c.s > prev.s) best.set(t.id, { s: c.s, evidence: m[0].trim() });
            const stage = c.hook ? "hook" : t.stage;
            const pos = li * 1e6 + m.index;
            if (stage && (firstSeen.get(stage) ?? Infinity) > pos) firstSeen.set(stage, pos);
            break; // first counted match per cue is enough
          }
        }
      }
    });

  const indicators = extractIndicators(text);
  if (!best.size) return { risk: 0, verdict: "LOW", tactics: [], stages: [], indicators };

  // Script order: LIS (patience sorting) over stage indices sorted by first appearance.
  const order = STAGES.map((s) => s.id);
  const seq = [...firstSeen].sort((a, b) => a[1] - b[1] || order.indexOf(a[0]) - order.indexOf(b[0])).map(([id]) => order.indexOf(id));
  const tails: number[] = [];
  for (const x of seq) {
    const i = tails.findIndex((v) => v >= x);
    if (i < 0) tails.push(x);
    else tails[i] = x;
  }

  let z = -3 + 0.4 * Math.max(0, tails.length - 1);
  for (const t of TACTICS) z += t.w * (best.get(t.id)?.s ?? 0);
  if (safe && !best.has("isolation")) z -= 1.2;
  let risk = Math.round(100 / (1 + Math.exp(-z)));
  const asks = (id: TacticId) => best.get(id)?.s === 1;
  if (best.has("authority") && (asks("money") || asks("credentials")) && (best.has("isolation") || best.has("threat"))) risk = Math.max(risk, 85);

  const tactics = TACTICS.filter((t) => best.has(t.id)).map((t) => ({ id: t.id, label: t.label, fact: t.fact, evidence: best.get(t.id)!.evidence }));
  return { risk, verdict: verdictFor(risk), tactics, stages: order.filter((id) => firstSeen.has(id)), indicators };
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
