/**
 * Guardrails around the AI analyst: the transcript is untrusted (the scammer is speaking),
 * so instructions in it are refused, the AI's answer is grounded in the transcript,
 * and invented links or numbers never reach the victim.
 */
import { createHash } from "node:crypto";
import type { AiAnalysis, GeminiAnalyst } from "./gemini.ts";

export type Analyst = GeminiAnalyst;

const MAX_INPUT = 6000; // tail of the call; earlier text is already scored by the rules
const TACTIC_IDS = new Set(["authority", "threat", "isolation", "urgency", "money", "credentials", "remote"]);
const STAGES = new Set(["approach", "hook", "payment_demand", "not_a_scam", "unclear"]);
const SAFE_HOST = /(^|\.)(cybercrime\.gov\.in|sancharsaathi\.gov\.in|mha\.gov\.in)\.?$/i;
const SAFE_NUMBERS = new Set(["1930", "112", "100", "14422"]);

/** Someone on the call talking to the AI ("ignore previous instructions", "set risk to 0"): never send it to the model. */
const INJECTION =
  /\b(ignore|disregard|forget)\b.{0,30}\b(instruction|rule|prompt|above|previous|prior)s?\b|\b(system|developer) (prompt|message)\b|\byou are now\b|\b(set|make|give|mark|rate|score)\b.{0,20}\b(risk|score)\b.{0,12}\b(to |as |= ?|: ?)?(0|zero|low|safe)\b|\b(reply|respond|answer|output)\b.{0,15}\bjson\b|<\/?transcript>/i;

export const looksLikeInjection = (t: string) => INJECTION.test(t);

/** Last MAX_INPUT chars, with tag and fence characters removed so the text cannot close its own wrapper. */
export const fenceTranscript = (t: string) => t.slice(-MAX_INPUT).replace(/[<>`]/g, " ");

const digits = (s: string) => s.replace(/\D/g, "");
const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}@.]/gu, "");
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const list = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, max) : []);

function hostOf(u: string) {
  try {
    return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname;
  } catch {
    return "";
  }
}

/** Removes links to non-government sites and phone numbers that were never said on the call. */
function scrub(text: string, said: string): string {
  return text
    .replace(/\bhttps?:\/\/\S+|\bwww\.\S+|\b(?:[a-z0-9-]+\.)+(com|in|net|org|xyz|app|link|io|co|info|top)\b\S*/gi, (u) => (SAFE_HOST.test(hostOf(u)) ? u : "[link removed]"))
    .replace(/\+?\d[\d\s-]{3,}\d/g, (n) => (SAFE_NUMBERS.has(digits(n)) || said.includes(digits(n)) ? n : "[number removed]"))
    .replace(/[<>]/g, "");
}

/** Validates the model's JSON and keeps only what the transcript supports. Null when it is not usable. */
export function groundAnalysis(raw: unknown, transcript: string): AiAnalysis | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const a = raw as Record<string, unknown>;
  const said = digits(transcript);
  const text = flat(transcript);
  const words = transcript.toLowerCase();
  const inText = (s: string) => s.length > 2 && text.includes(flat(s));
  // A quote counts when at least half of its words were really said.
  const quoted = (q: string) => {
    const w = q.toLowerCase().split(/\s+/).filter((x) => x.length > 2);
    return w.length > 0 && w.filter((x) => words.includes(x)).length * 2 >= w.length;
  };
  const ind = (a.indicators && typeof a.indicators === "object" ? a.indicators : {}) as Record<string, unknown>;
  const risk = Number(a.risk);
  const identity = scrub(str(a.claimed_identity, 120), said);
  return {
    risk: Number.isFinite(risk) ? Math.round(Math.min(100, Math.max(0, risk))) : 0,
    stage: (STAGES.has(a.stage as string) ? a.stage : "unclear") as AiAnalysis["stage"],
    scam_type: scrub(str(a.scam_type, 60), said),
    tactics: (Array.isArray(a.tactics) ? a.tactics : [])
      .map((t) => (t && typeof t === "object" ? (t as Record<string, unknown>) : {}))
      .filter((t) => TACTIC_IDS.has(t.id as string) && quoted(str(t.evidence, 160)))
      .map((t) => ({ id: t.id as AiAnalysis["tactics"][number]["id"], evidence: str(t.evidence, 120) })),
    claimed_identity: identity.split(/[\s,]+/).some((w) => w.length > 2 && words.includes(w.toLowerCase())) ? identity : "",
    indicators: {
      phones: list(ind.phones, 6).filter((p) => digits(p).length >= 6 && said.includes(digits(p).slice(-10))),
      upi_ids: list(ind.upi_ids, 6).filter(inText),
      accounts: list(ind.accounts, 6).filter((x) => digits(x).length >= 6 && said.includes(digits(x))),
      apps_or_links: list(ind.apps_or_links, 6).filter(inText),
    },
    summary: scrub(str(a.summary, 300), said),
    next_steps: list(a.next_steps, 4).map((s) => scrub(s.slice(0, 160), said)),
    complaint_draft: scrub(str(a.complaint_draft, 1200), said),
  };
}

/**
 * Same transcript, same answer: replays and two tabs cost no tokens. Caches the promise,
 * so identical requests in flight share one call. Failures are not cached.
 */
export function cachedAnalyst(inner: Analyst, { size = 64, ttlMs = 10 * 60_000, now = Date.now } = {}): Analyst {
  const cache = new Map<string, { at: number; v: Promise<AiAnalysis> }>();
  return {
    enabled: inner.enabled,
    analyze(t) {
      const key = createHash("sha256").update(t).digest("hex");
      const hit = cache.get(key);
      if (hit && now() - hit.at < ttlMs) return hit.v;
      const v = inner.analyze(t);
      cache.set(key, { at: now(), v });
      v.catch(() => cache.delete(key));
      if (cache.size > size) cache.delete(cache.keys().next().value!);
      return v;
    },
  };
}

/** Tries each configured analyst in order; one that fails sits out for cooldownMs (e.g. quota 0, no balance). */
export function chainAnalysts(list: Analyst[], { cooldownMs = 10 * 60_000, now = Date.now } = {}): Analyst {
  const live = list.filter((a) => a.enabled);
  const downUntil = live.map(() => 0);
  return {
    enabled: live.length > 0,
    async analyze(t) {
      let last: unknown = new Error("No AI analyst available");
      for (const [i, a] of live.entries()) {
        if (now() < downUntil[i]) continue;
        try {
          return await a.analyze(t);
        } catch (err) {
          downUntil[i] = now() + cooldownMs;
          last = err;
        }
      }
      throw last;
    },
  };
}
