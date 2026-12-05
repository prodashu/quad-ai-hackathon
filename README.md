# PauseLine: an AI guardian that joins a live scam call

**PromptWars x Quad Bengaluru, theme: Fraud Shield: Fighting AI-Powered Scams.**
Stage chosen: **the hook**, the live "digital arrest" call, where a fake CBI or police officer scares someone into paying. The goal is to stop the scam **during the call, before any money or data moves**.

> 1930 helps after you lose money. PauseLine helps before.

## The problem

- Digital-arrest scams cost Indians about ₹1,918 crore in 2024 (MHA data, reported by ThePrint).
- Victims are often elderly or new to smartphones. Scammers keep them scared, rushed and **alone** ("don't tell your son", "don't disconnect").
- Existing tools act **after** the loss: 1930, cybercrime.gov.in, Chakshu. A scared person on a live call will not open an app and type out what is happening.

## What PauseLine does

1. **Guardian mode: "PauseLine, join my call".** The person enters their number. PauseLine (a Vaani real-time voice agent) phones them, and they tap **Merge / Add call**. The AI now hears the scammer and:
   - announces itself: *"This call is now monitored by PauseLine scam protection. Please state your full name, badge number and police station."* Scammers usually hang up here.
   - when scam signals appear, tells the victim out loud: *"This is a digital arrest scam. You are not under arrest. Hang up now and do not send any money."*
2. **Live dashboard.** Captions stream in word by word. Every line is scored **instantly** in the browser by a rule engine, and every 8 s by a **Gemini** analyst that returns structured JSON. The UI always shows the **higher** of the two risks (safety-biased).
3. **Don't stay alone.** One tap and PauseLine **phones a family member** with a short spoken briefing, which breaks the isolation the scam depends on.
4. **Evidence + complaint.** Phone numbers, UPI IDs, accounts and the claimed identity are extracted, and Gemini writes a ready-to-paste complaint for Chakshu or cybercrime.gov.in.
5. **Helpline mode** ("Just call me to talk", or "Talk in the browser") for people who want to check a call they already had. On a WhatsApp or video call, which can't be merged, put the call on speaker and use "Talk in the browser": PauseLine listens through the microphone.

## Architecture

```mermaid
flowchart LR
  V[Victim's phone] -- Merge --> VA[Vaani voice agent<br/>guardian persona]
  S[Scammer] --- V
  VA -- live captions SSE --> API[Next.js route handlers<br/>Cloud Run]
  API -- same-origin SSE proxy<br/>host allow-list --> UI[React dashboard]
  UI -- instant rule engine --> UI
  UI -- /api/analyze every 8 s --> API
  API -- structured output --> G[Gemini]
  UI -- /api/alert-family --> API -- telephony --> F[Family member]
```

| Part | File |
|---|---|
| Rule engine: per-tactic regex on normalised speech-to-text, noisy-OR risk `1 - Π(1 - pᵢ)`, digital-arrest combo floor at 85 | [src/lib/rules.ts](src/lib/rules.ts) |
| Gemini analyst: JSON-schema structured output, 15 s timeout, safety-biased prompt | [src/lib/gemini.ts](src/lib/gemini.ts) |
| Vaani client: WebRTC sessions, telephony calls, per-call persona override | [src/lib/vaani.ts](src/lib/vaani.ts) |
| API: validation, rate limits, guardian persona, SSE caption proxy, family alert | [src/lib/api.ts](src/lib/api.ts) |
| Dashboard: call state machine `idle → connecting → live → ended`, throttled analysis | [src/components/Dashboard.tsx](src/components/Dashboard.tsx) |

## Why it is built this way

- **Real time, two layers.** Rules give an answer in under a millisecond per line, and Gemini adds judgement plus the complaint text. If Gemini is down, the rules still protect the user, and the API says so in a `warning` field.
- **Agent's own words are never scored.** PauseLine says "transfer money" and "OTP" while warning people, so `AGENT:` lines are filtered out before scoring.
- **Stale answers can't overwrite a new call.** Each call bumps a sequence number, and late Gemini replies from an older call are dropped. Only one analysis request is in flight at a time.

## Security

- Secrets live only in server env vars (`.env` is gitignored). The browser never sees the Vaani key or the caption URLs.
- **SSRF guard.** The caption proxy only fetches `https://api.vaanivoice.ai` URLs that the server itself stored for a known call ID (30 min TTL, capped at 500).
- Input validation: Indian mobile numbers normalised to E.164, names stripped to letters (blocks prompt injection into the voice persona), transcript ≤ 20,000 chars, body ≤ 64 KB.
- Per-IP rate limits: 40 analyses/min, 6 calls per 10 min. The IP is the last `X-Forwarded-For` hop (the one Cloud Run adds).
- Headers: CSP (`connect-src` limited to self and Vaani), `nosniff`, HSTS, `frame-ancestors 'none'`, Permissions-Policy (microphone for self only), no `X-Powered-By`.
- Transcripts are never logged or stored. Errors return a plain message, never a stack.

## Accessibility

Built for elderly and first-time smartphone users: large base text, buttons at least 48 px tall, high-contrast colours, plain English, a skip link, labelled inputs, `role="meter"` for the risk bar, `aria-live` for the transcript and verdict, and support for `prefers-reduced-motion`.

## Testing

```bash
npm test         # node:test, TypeScript run natively by Node 22.18+
npm run typecheck
npm run lint
```

21 tests cover the rule engine (scam vs normal call, noisy-OR, speech-to-text variants, indicator extraction, a 25,000-character worst case) and every API route with fake Vaani, Gemini and fetch:

- the merge where the higher risk wins, and the fallback when Gemini fails
- ignoring the agent's own lines, input validation and the 413 limits
- the guardian persona, the SSE proxy and its SSRF refusal
- family-alert sanitising and the rate limits

## Run locally

```bash
cp .env.example .env   # then add your keys
npm install
npm run dev            # http://localhost:3000
```

`scripts/create-agent.mjs` creates the Vaani agent once and prints its ID for `VAANI_AGENT_ID`.

## Deploy (Google Cloud Run)

```bash
gcloud run deploy pauseline --source . --region asia-south1 \
  --allow-unauthenticated --max-instances 1 --timeout 3600 --env-vars-file env.yaml
```

`--max-instances 1` keeps the in-memory caption map and rate limits on one instance. The upgrade path is Memorystore. `--timeout 3600` lets live caption streams run for a full call.

## Tech

Next.js 16 (App Router, route handlers), React 19, Tailwind CSS 4, Motion, Google Gemini (`@google/genai`, structured output), Vaani Voice AI (real-time voice agent + telephony, LiveKit WebRTC), Google Cloud Run.

## Limits and next steps

- Merge works for normal phone calls. WhatsApp and video calls need the speaker + browser route.
- Vaani's test number can only call verified contacts. Production would need a business caller ID.
- Next: Hindi and regional languages, a deepfake-voice signal, and auto-alerting family when risk crosses 85.
