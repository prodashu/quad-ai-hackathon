/**
 * PauseLine HTTP app. Dependencies (Vaani, Gemini, fetch) are injected so tests can mock them.
 */
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { analyzeText, verdictFor, TACTICS } from "../public/rules.js";
import { CAPTION_HOSTS } from "./vaani.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MAX_TRANSCRIPT = 20_000;
const CAPTION_TTL_MS = 30 * 60_000;
const MAX_TRACKED_CALLS = 500;

/**
 * Normalise an Indian mobile number to E.164, or return null.
 * @param {unknown} input
 * @returns {string|null}
 */
export function toIndianE164(input) {
  if (typeof input !== "string") return null;
  const digits = input.replace(/[\s()-]/g, "").replace(/^\+?91(?=\d{10}$)/, "").replace(/^0(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

/**
 * Clean a short person name for prompts: letters, spaces, dots only.
 * @param {unknown} input
 * @param {string} fallback
 */
export function cleanName(input, fallback) {
  const s = typeof input === "string" ? input.replace(/[^\p{L} .'-]/gu, "").trim().slice(0, 40) : "";
  return s || fallback;
}

/**
 * Combine the instant rule result with Gemini's assessment. Safety-biased: higher risk wins.
 * @param {ReturnType<typeof analyzeText>} rules
 * @param {object|null} ai Gemini output (ANALYSIS_SCHEMA) or null when unavailable
 */
export function mergeAnalysis(rules, ai) {
  const byId = new Map(rules.tactics.map((t) => [t.id, t]));
  for (const t of ai?.tactics ?? []) {
    const def = TACTICS.find((d) => d.id === t.id);
    if (def && !byId.has(t.id)) byId.set(t.id, { id: def.id, label: def.label, fact: def.fact, evidence: t.evidence });
  }
  const uniq = (...lists) => [...new Set(lists.flat().filter(Boolean))];
  const risk = Math.max(rules.risk, Number.isInteger(ai?.risk) ? ai.risk : 0);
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
    complaintDraft: ai?.complaint_draft ?? "",
  };
}

/**
 * @param {{vaani: ReturnType<import("./vaani.js").createVaaniClient>|null,
 *          gemini: ReturnType<import("./gemini.js").createGeminiAnalyst>,
 *          fetchImpl?: typeof fetch}} deps
 */
/** Guardian mode: PauseLine is merged into a live scam call as a third party. */
export const GUARDIAN = {
  greeting: "PauseLine here. Tap Merge now to add me to your call. I will stay with you.",
  prompt: `You are PauseLine, a scam-protection guardian that the user has just merged into a LIVE phone call with a stranger who may be a scammer. You now hear both people. The protected person called you in; the other voice is the caller.
Turn 1 after you hear the other caller: say firmly, once: "This call is now monitored by PauseLine scam protection. Please state your full name, badge number and police station." 
After that: stay quiet unless needed. If you hear any of: police, CBI, customs, TRAI, RBI or court plus arrest threats, money transfer, verification account, OTP, a request to keep it secret or stay on video, say to the protected person in at most two short sentences: "This is a digital arrest scam. You are not under arrest. Hang up now and do not send any money."
If the caller hangs up or goes quiet, tell the protected person: "You are safe. Do not call that number back. Report it on Sanchar Saathi Chakshu."
Otherwise, when you must reply, say only: "PauseLine is listening."
Never argue with the caller. Never ask for personal, bank or OTP details. Keep every reply under 25 words.`,
};

export function createApp({ vaani, gemini, fetchImpl = fetch }) {
  const app = express();
  app.set("trust proxy", 1); // Cloud Run sits behind one proxy; needed for per-IP rate limits.
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "default-src": ["'self'"],
          "script-src": ["'self'"],
          "style-src": ["'self'"],
          "img-src": ["'self'", "data:"],
          "media-src": ["'self'", "blob:", "mediastream:"],
          "connect-src": ["'self'", "https://*.vaanivoice.ai", "wss://*.vaanivoice.ai"],
        },
      },
    }),
  );
  app.use(express.json({ limit: "64kb" }));

  const limit = (windowMs, max) =>
    rateLimit({ windowMs, limit: max, standardHeaders: "draft-8", legacyHeaders: false, message: { error: "Too many requests. Please wait a minute." } });
  const analyzeLimit = limit(60_000, 40);
  const callLimit = limit(10 * 60_000, 6);

  /** callId -> {url, expires}: caption URLs stay server-side; the browser gets a same-origin proxy. */
  const captionUrls = new Map();
  const rememberCaptions = (callId, url) => {
    if (!callId || !url) return;
    for (const [id, v] of captionUrls) if (v.expires < Date.now()) captionUrls.delete(id);
    if (captionUrls.size >= MAX_TRACKED_CALLS) captionUrls.delete(captionUrls.keys().next().value);
    captionUrls.set(callId, { url, expires: Date.now() + CAPTION_TTL_MS });
  };

  const requireVaani = (res) => {
    if (vaani) return true;
    res.status(503).json({ error: "Voice calls are not configured on this server." });
    return false;
  };

  app.get("/healthz", (_req, res) => res.json({ ok: true, gemini: gemini.enabled, voice: Boolean(vaani) }));

  app.post("/api/session/web", callLimit, async (_req, res, next) => {
    if (!requireVaani(res)) return;
    try {
      res.json(await vaani.startWebSession());
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/session/phone", callLimit, async (req, res, next) => {
    if (!requireVaani(res)) return;
    const phone = toIndianE164(req.body?.phone);
    if (!phone) return res.status(400).json({ error: "Enter a valid 10-digit Indian mobile number." });
    try {
      const guardian = req.body?.mode === "guardian";
      const { callId, captionsUrl } = await vaani.callPhone({
        phone,
        name: cleanName(req.body?.name, "Caller"),
        ...(guardian ? { systemPrompt: GUARDIAN.prompt, greeting: GUARDIAN.greeting } : {}),
      });
      rememberCaptions(callId, captionsUrl);
      res.json({ callId });
    } catch (err) {
      next(err);
    }
  });

  // Same-origin Server-Sent Events proxy for a phone call's live captions.
  app.get("/api/session/phone/:callId/captions", async (req, res) => {
    const entry = captionUrls.get(req.params.callId);
    if (!entry || entry.expires < Date.now()) return res.status(404).json({ error: "Unknown or expired call." });
    let upstreamUrl;
    try {
      upstreamUrl = new URL(entry.url);
    } catch {
      return res.status(502).json({ error: "Bad caption stream URL." });
    }
    if (upstreamUrl.protocol !== "https:" || !CAPTION_HOSTS.has(upstreamUrl.hostname)) {
      return res.status(502).json({ error: "Caption stream host not allowed." });
    }
    const abort = new AbortController();
    req.on("close", () => abort.abort());
    try {
      const upstream = await fetchImpl(upstreamUrl, { signal: abort.signal, headers: { Accept: "text/event-stream" } });
      if (!upstream.ok || !upstream.body) return res.status(502).json({ error: "Caption stream unavailable." });
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
      for await (const chunk of upstream.body) res.write(chunk);
      res.end();
    } catch (err) {
      if (!abort.signal.aborted && !res.headersSent) res.status(502).json({ error: "Caption stream failed." });
      else res.end();
    }
  });

  app.post("/api/analyze", analyzeLimit, async (req, res) => {
    const transcript = req.body?.transcript;
    if (typeof transcript !== "string" || !transcript.trim()) return res.status(400).json({ error: "transcript must be a non-empty string." });
    if (transcript.length > MAX_TRANSCRIPT) return res.status(413).json({ error: `transcript is limited to ${MAX_TRANSCRIPT} characters.` });
    // Score only what callers said: the PauseLine agent's own warnings must not raise the risk.
    const rules = analyzeText(transcript.split("\n").filter((l) => !/^agent:/i.test(l)).join("\n"));
    let ai = null;
    let aiError = null;
    if (gemini.enabled) {
      try {
        ai = await gemini.analyze(transcript);
      } catch (err) {
        aiError = "AI analyst unavailable; showing instant rule-based result.";
        console.error("gemini analyze failed:", err.message); // never log the transcript itself
      }
    }
    res.json({ ...mergeAnalysis(rules, ai), ...(aiError ? { warning: aiError } : {}) });
  });

  app.post("/api/alert-family", callLimit, async (req, res, next) => {
    if (!requireVaani(res)) return;
    const phone = toIndianE164(req.body?.phone);
    if (!phone) return res.status(400).json({ error: "Enter a valid 10-digit Indian mobile number for your family member." });
    const family = cleanName(req.body?.familyName, "there");
    const caller = cleanName(req.body?.callerName, "your family member");
    const summary = typeof req.body?.summary === "string" ? req.body.summary.replace(/[{}<>]/g, "").slice(0, 300) : "";
    const message = `${caller} just called PauseLine, a scam helpline, about a suspected scam.${summary ? " " + summary : ""}`;
    try {
      const { callId } = await vaani.callPhone({
        phone,
        name: family,
        greeting: `Hello ${family}, this is PauseLine. ${message} Please call ${caller} right now and make sure no money is sent.`,
        systemPrompt: `You are PauseLine, an Indian scam-prevention helpline, calling ${family} on behalf of ${caller}. Facts: ${message} Your only goal: make sure ${family} calls ${caller} immediately, stays calm, and helps ${caller} hang up on the scammer and not pay anything. Answer questions in at most two short sentences. Never ask for personal, bank or OTP details. If money was already sent, tell them to call 1930 now.`,
      });
      res.json({ callId });
    } catch (err) {
      next(err);
    }
  });

  app.get("/vendor/livekit-client.umd.js", (_req, res) =>
    res.sendFile(path.join(ROOT, "../node_modules/livekit-client/dist/livekit-client.umd.js")),
  );
  app.use(express.static(path.join(ROOT, "../public"), { extensions: ["html"] }));

  // Errors: show the user a clear message, never a stack trace.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status ?? (err.type === "entity.parse.failed" ? 400 : 500);
    if (status >= 500) console.error(err.message);
    res.status(status).json({ error: status >= 500 && !err.status ? "Something went wrong. Please try again." : err.message });
  });

  return app;
}
