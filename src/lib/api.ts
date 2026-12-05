/**
 * PauseLine API handlers on standard Request/Response, so route files stay one line
 * and tests can inject fake Vaani, Gemini and fetch.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { analyzeText, scoredText, verdictFor, TACTICS, type RuleResult, type TacticHit } from "./rules.ts";
import { CAPTION_HOSTS, HttpError, type CallState, type VaaniClient } from "./vaani.ts";
import type { AiAnalysis, GeminiAnalyst } from "./gemini.ts";
import { fenceTranscript, groundAnalysis, looksLikeInjection } from "./aiguard.ts";

const MAX_TRANSCRIPT = 20_000;
const MAX_BODY = 64_000;
const CAPTION_TTL_MS = 30 * 60_000;
const MAX_TRACKED = 500;
const STATUS_CACHE_MS = 4_000; // two tabs polling one call still ask Vaani at most every 4 s

/** Normalise an Indian mobile number to E.164, or return null. */
export function toIndianE164(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const digits = input.replace(/[\s()-]/g, "").replace(/^\+?91(?=\d{10}$)/, "").replace(/^0(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

/** Clean a short person name for prompts: letters, spaces, dots only. */
export function cleanName(input: unknown, fallback: string): string {
  const s = typeof input === "string" ? input.replace(/[^\p{L} .'-]/gu, "").trim().slice(0, 40) : "";
  return s || fallback;
}

/** Combine the instant rule result with Gemini's assessment. Safety-biased: higher risk wins. */
export type FamilyMember = { name: string; phone: string };
/** The owner's own verified number, called by the secret one-tap link (#guard=token). */
export type Owner = { phone: string; token: string };

const sha = (s: string) => createHash("sha256").update(s).digest();
const sameSecret = (a: string, b: string) => timingSafeEqual(sha(a), sha(b));

/** FAMILY_CONTACTS env, "Name=number,Name=number" (the owner's Vaani-verified contacts); bad entries are dropped. */
export function parseFamily(raw: string | undefined): FamilyMember[] {
  return String(raw ?? "")
    .split(",")
    .map((entry) => {
      const [name, num] = entry.split("=");
      const phone = toIndianE164(num);
      const clean = cleanName(name, "");
      return phone && clean ? { name: clean, phone } : null;
    })
    .filter((m): m is FamilyMember => m !== null);
}

export function mergeAnalysis(rules: RuleResult, ai: AiAnalysis | null) {
  const byId = new Map<string, TacticHit>(rules.tactics.map((t) => [t.id, t]));
  for (const t of ai?.tactics ?? []) {
    const def = TACTICS.find((d) => d.id === t.id);
    if (def && !byId.has(t.id)) byId.set(t.id, { id: def.id, label: def.label, fact: def.fact, evidence: t.evidence });
  }
  const uniq = (...lists: string[][]) => [...new Set(lists.flat().filter(Boolean))];
  const risk = Math.max(rules.risk, Number.isInteger(ai?.risk) ? Math.min(100, Math.max(0, ai!.risk)) : 0);
  return {
    risk,
    verdict: verdictFor(risk),
    source: ai ? "rules+gemini" : "rules",
    scamType: ai?.scam_type ?? (risk >= 70 ? "Digital arrest scam pattern" : "Unclear"),
    stage: ai?.stage ?? "unclear",
    claimedIdentity: ai?.claimed_identity ?? "",
    tactics: [...byId.values()],
    indicators: {
      phones: uniq(rules.indicators.phones, ai?.indicators?.phones ?? []),
      upiIds: uniq(rules.indicators.upiIds, ai?.indicators?.upi_ids ?? []),
      accounts: uniq(rules.indicators.accounts, ai?.indicators?.accounts ?? []),
      appsOrLinks: uniq(ai?.indicators?.apps_or_links ?? []),
    },
    summary: ai?.summary ?? "",
    nextSteps: ai?.next_steps ?? [],
    complaintDraft: ai?.complaint_draft || (risk >= 40 ? ruleComplaint([...byId.values()], rules.indicators) : ""),
  };
}

/** Complaint draft from the rule engine alone, so the panel is never empty when Gemini is down or rate-limited. */
function ruleComplaint(tactics: TacticHit[], ind: RuleResult["indicators"]): string {
  const facts = [
    ind.phones.length && `Phone numbers mentioned: ${ind.phones.join(", ")}.`,
    ind.upiIds.length && `UPI IDs mentioned: ${ind.upiIds.join(", ")}.`,
    ind.accounts.length && `Bank accounts mentioned: ${ind.accounts.join(", ")}.`,
  ].filter(Boolean);
  return [
    "To the Cyber Crime Cell,",
    "",
    "I received a suspected fraud call. The caller used these tactics:",
    ...tactics.map((t) => `- ${t.label}${t.evidence ? `: "${t.evidence}"` : ""}`),
    ...(facts.length ? ["", ...facts] : []),
    "",
    "Caller's number: [add the number that called you]. Date and time: [add]. Money lost, if any: [add amount and transaction ID].",
    "I request you to block these numbers and accounts and take action.",
  ].join("\n");
}
export type Analysis = ReturnType<typeof mergeAnalysis> & { warning?: string };

/** Guardian mode: PauseLine is merged into a live scam call as a third party. */
export const GUARDIAN = {
  greeting: "PauseLine here. Tap Merge now to add me to your call. I will stay with you.",
  speakerGreeting: "PauseLine is listening. Keep your call on speaker, close to this device.",
  // Silence is the default: on a merged call every reply interrupts the real conversation.
  prompt: `You are PauseLine, a silent scam-protection guardian added to a LIVE call between the protected person and a stranger who may be a scammer. You hear both of them. They may speak English, Hindi or Hinglish.
Silence is your default. Speak at most 3 times in the whole call. When none of the rules below applies, reply with nothing at all: an empty reply. Never write placeholder words such as "silence" or "...".
1. Once, after the stranger first speaks, say: "This call is now monitored by PauseLine scam protection. Please state your full name, badge number and police station."
2. Once, as soon as you hear scam signs, say to the protected person: "This is a digital arrest scam. You are not under arrest. Hang up now and do not send any money. Yeh fraud hai, phone kaat dijiye, paise mat bhejiye." Scam signs, in any language: police, CBI, customs, TRAI, RBI, court, arrest or giraftaar, warrant, FIR, money laundering, drugs or a parcel in your name; send money, paise bhejo, transfer, verification or safe account, UPI, OTP; keep it secret, kisi ko mat batana, stay on video call, phone mat kaatna, AnyDesk or a screen-sharing app.
3. Only if the protected person asks you a direct question, answer in under 15 words.
Never repeat something you already said. Never greet, never ask whether anyone is there, never say that you are listening. Never argue with the caller. Never ask for personal, bank or OTP details.`,
};

/**
 * Fixed-window rate limiter per client key. In-memory: correct for one Cloud Run instance.
 * shortcut: per-instance counts, move to Redis/Memorystore if max-instances goes above 1.
 */
export function createRateLimiter(windowMs: number, max: number, now = () => Date.now()) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (key: string): boolean => {
    const t = now();
    if (hits.size > 5_000) for (const [k, v] of hits) if (v.reset <= t) hits.delete(k);
    const h = hits.get(key);
    if (!h || h.reset <= t) {
      hits.set(key, { count: 1, reset: t + windowMs });
      return true;
    }
    h.count += 1;
    return h.count <= max;
  };
}

/** Cloud Run's front end appends the real client IP last; earlier entries are client-supplied. */
export function clientKey(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  return xff?.split(",").at(-1)?.trim() || "local";
}

const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new HttpError("Request is too large.", 413);
  try {
    const v = JSON.parse(text || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/** Errors: a clear message for the user, never a stack trace. */
function fail(err: unknown): Response {
  if (err instanceof HttpError) return json({ error: err.message }, err.status);
  console.error("request failed:", err instanceof Error ? err.message : err);
  return json({ error: "Something went wrong. Please try again." }, 500);
}

export type Deps = { vaani: VaaniClient | null; gemini: GeminiAnalyst; family?: FamilyMember[]; owner?: Owner; fetchImpl?: typeof fetch; now?: () => number };

export function createApi({ vaani, gemini, family: members = [], owner, fetchImpl = fetch, now = () => Date.now() }: Deps) {
  const analyzeLimit = createRateLimiter(60_000, 40, now);
  const callLimit = createRateLimiter(10 * 60_000, 6, now);
  // Free-tier Gemini: global cap of 8 calls/min, and a 60 s pause after any failure (e.g. 429).
  const geminiGate = createRateLimiter(60_000, 8, now);
  let geminiPausedUntil = 0;
  const tooMany = () => json({ error: "Too many requests. Please wait a minute." }, 429, { "Retry-After": "60" });
  const noVoice = () => json({ error: "Voice calls are not configured on this server." }, 503);

  /** callId -> caption URL. Caption URLs stay server-side; the browser gets a same-origin proxy. */
  const captionUrls = new Map<string, { url: string; expires: number; checked?: number; state?: CallState | null }>();
  const rememberCaptions = (callId: string, url: string) => {
    if (!callId || !url) return;
    for (const [id, v] of captionUrls) if (v.expires < now()) captionUrls.delete(id);
    if (captionUrls.size >= MAX_TRACKED) captionUrls.delete(captionUrls.keys().next().value!);
    captionUrls.set(callId, { url, expires: now() + CAPTION_TTL_MS });
  };

  return {
    health: () => json({ ok: true, gemini: gemini.enabled, voice: Boolean(vaani) }),

    async webSession(req: Request) {
      if (!callLimit(clientKey(req))) return tooMany();
      if (!vaani) return noVoice();
      try {
        return json(await vaani.startWebSession({ systemPrompt: GUARDIAN.prompt, greeting: GUARDIAN.speakerGreeting }));
      } catch (err) {
        return fail(err);
      }
    },

    async phoneSession(req: Request) {
      if (!vaani) return noVoice();
      try {
        const body = await readJson(req);
        let phone: string | null;
        if (body && "guard" in body) {
          if (!owner || typeof body.guard !== "string" || !sameSecret(body.guard, owner.token)) return json({ error: "This PauseLine link is not valid." }, 403);
          phone = owner.phone;
        } else phone = toIndianE164(body?.phone);
        if (!phone) return json({ error: "Enter a valid 10-digit Indian mobile number." }, 400);
        // Only real call attempts count (typos don't lock out a shared venue Wi-Fi); the owner's own link is never limited.
        if (!("guard" in body!) && !callLimit(clientKey(req))) return tooMany();
        const { callId, captionsUrl } = await vaani.callPhone({
          phone,
          name: cleanName(body?.name, "Caller"),
          systemPrompt: GUARDIAN.prompt,
          greeting: GUARDIAN.greeting,
        });
        rememberCaptions(callId, captionsUrl);
        return json({ callId });
      } catch (err) {
        return fail(err);
      }
    },

    /** Has this phone call ended on Vaani's side (hung up, declined, not answered)? The board polls it every few seconds. */
    async callStatus(callId: string) {
      if (!vaani) return noVoice();
      const entry = captionUrls.get(callId);
      if (!entry || entry.expires < now()) return json({ error: "Unknown or expired call." }, 404);
      if (!entry.checked || now() - entry.checked >= STATUS_CACHE_MS) {
        try {
          entry.state = await vaani.callStatus(callId);
          entry.checked = now();
        } catch {
          return json({ error: "Call status unavailable." }, 502);
        }
      }
      return json(entry.state ?? { ended: false, status: "" });
    },

    /** Same-origin Server-Sent Events proxy for a phone call's live captions. */
    async captions(req: Request, callId: string) {
      const entry = captionUrls.get(callId);
      if (!entry || entry.expires < now()) return json({ error: "Unknown or expired call." }, 404);
      let upstreamUrl: URL;
      try {
        upstreamUrl = new URL(entry.url);
      } catch {
        return json({ error: "Bad caption stream URL." }, 502);
      }
      if (upstreamUrl.protocol !== "https:" || !CAPTION_HOSTS.has(upstreamUrl.hostname)) {
        return json({ error: "Caption stream host not allowed." }, 502);
      }
      try {
        // req.signal aborts the upstream fetch when the browser closes the stream.
        const upstream = await fetchImpl(upstreamUrl, { signal: req.signal, headers: { Accept: "text/event-stream" } });
        if (!upstream.ok || !upstream.body) return json({ error: "Caption stream unavailable." }, 502);
        return new Response(upstream.body, {
          headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
        });
      } catch {
        return json({ error: "Caption stream failed." }, 502);
      }
    },

    async analyze(req: Request) {
      if (!analyzeLimit(clientKey(req))) return tooMany();
      let body: Record<string, unknown> | null;
      try {
        body = await readJson(req);
      } catch (err) {
        return fail(err);
      }
      const transcript = body?.transcript;
      if (typeof transcript !== "string" || !transcript.trim()) return json({ error: "transcript must be a non-empty string." }, 400);
      if (transcript.length > MAX_TRANSCRIPT) return json({ error: `transcript is limited to ${MAX_TRANSCRIPT} characters.` }, 413);
      // Score only what callers said: PauseLine's own warnings must not raise the risk.
      const rules = analyzeText(scoredText(transcript.split("\n")));
      let ai: AiAnalysis | null = null;
      let warning: string | undefined;
      if (looksLikeInjection(transcript)) {
        // The caller is talking to the AI. Never forward it; the rule engine still scores the call.
        warning = "Someone on the call tried to give orders to the AI. Ignored; showing the rule-based result.";
      } else if (gemini.enabled && now() >= geminiPausedUntil && geminiGate("gemini")) {
        try {
          ai = groundAnalysis(await gemini.analyze(fenceTranscript(transcript)), transcript);
        } catch (err) {
          geminiPausedUntil = now() + 60_000;
          warning = "AI analyst unavailable; showing instant rule-based result.";
          console.error("gemini analyze failed:", err instanceof Error ? err.message : err); // never log the transcript
        }
      }
      return json({ ...mergeAnalysis(rules, ai), ...(warning ? { warning } : {}) });
    },

    /** Saved family members for the public page: names and last 4 digits only, never full numbers. */
    family() {
      return json({ family: members.map((m, id) => ({ id, name: m.name, last4: m.phone.slice(-4) })) });
    },

    async alertFamily(req: Request) {
      if (!vaani) return noVoice();
      try {
        const body = await readJson(req);
        const saved = body && "familyId" in body ? members[Number.isInteger(body.familyId) ? (body.familyId as number) : -1] : undefined;
        if (body && "familyId" in body && !saved) return json({ error: "Pick a family member from the list." }, 400);
        // Saved family can only be phoned from the owner's own one-tap link, so site visitors cannot spend credit or ring them.
        if (saved && !(owner && typeof body?.guard === "string" && sameSecret(body.guard, owner.token))) {
          return json({ error: "Open PauseLine from your own one-tap link to alert your saved family." }, 403);
        }
        const phone = saved?.phone ?? toIndianE164(body?.phone);
        if (!phone) return json({ error: "Enter a valid 10-digit Indian mobile number for your family member." }, 400);
        if (!saved && !callLimit(clientKey(req))) return tooMany();
        const family = saved?.name ?? cleanName(body?.familyName, "there");
        const named = cleanName(body?.callerName, "");
        const caller = named || "Your family member";
        const them = named || "them";
        const summary = typeof body?.summary === "string" ? body.summary.replace(/[{}<>]/g, "").slice(0, 300) : "";
        const from = typeof body?.scammer === "string" ? body.scammer.replace(/[^\d+ ]/g, "").slice(0, 20).trim() : "";
        const message = `${caller} is on a call with a suspected scammer and PauseLine flagged it.${from ? ` The call came from ${from}.` : ""}${summary ? " " + summary : ""}`;
        const { callId } = await vaani.callPhone({
          phone,
          name: family,
          greeting: `Hello ${family}, this is PauseLine. ${message} Please call ${them} right now and make sure no money is sent.`,
          systemPrompt: `You are PauseLine, an Indian scam-prevention service, calling ${family} on behalf of ${named || "a family member"}. Facts: ${message} Your only goal: make sure ${family} calls ${them} immediately, stays calm, and helps ${them} hang up on the scammer and not pay anything. Answer questions in at most two short sentences. Never ask for personal, bank or OTP details. If money was already sent, tell them to call 1930 now.`,
        });
        return json({ callId });
      } catch (err) {
        return fail(err);
      }
    },
  };
}
export type Api = ReturnType<typeof createApi>;
