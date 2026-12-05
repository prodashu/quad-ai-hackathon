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
2. **Live dashboard.** Captions stream in word by word. Every line is scored **instantly** in the browser by a rule engine, and every 15 s by a **Gemini** analyst that returns structured JSON (capped at 8 Gemini calls a minute across all users, with a 60 s pause after any error, to stay inside the free tier). The UI always shows the **higher** of the two risks (safety-biased).
3. **Your family hears it first.** The moment the verdict turns SCAM on the owner's own call, PauseLine **phones the first saved family member** with a short spoken briefing (once per call), which breaks the isolation the scam depends on. A full-screen alarm (vibration + beeps) tells the victim to hang up, and one tap sends a **PDF call report** (risk, scam-script stages, tactics, evidence, full transcript, what the family should do) through the phone's share sheet to WhatsApp or SMS.
4. **One-tap start.** A secret link (home-screen icon or iPhone Back Tap) makes PauseLine call the owner straight away: pick up the unknown call, tap the icon, tap Merge. Saved family numbers stay on the server; the page shows names and last 4 digits only, and only the owner's link can alert them.
5. **Evidence + complaint.** Phone numbers, UPI IDs, accounts and the claimed identity are extracted, and Gemini writes a ready-to-paste complaint for Chakshu or cybercrime.gov.in (a rule-based draft fills in if Gemini is down).
6. **WhatsApp and video calls.** These can't be merged, so the person puts the call on speaker and taps **Listen on this device**. PauseLine then listens through the browser microphone.
7. **Real-call demo.** "Watch it stop a scam" replays a real PauseLine call from 5 Dec 2026 (Vaani call `outbound-1796450467-12c1d775`, 1 min 41 s, median reply latency 732 ms). It was a fake-police "digital arrest" over WhatsApp video, and the rule engine scores it 92% SCAM.

8. **Already lost something? Recovery checklist.** Tap what was lost (money, an OTP or password, Aadhaar/PAN/bank details, a remote-access app, photos or video, WhatsApp or SIM). PauseLine merges the right steps into one ordered plan (do this now, today, this week) with tap-to-call 1930 and official links. The steps are fixed, checked text in [src/lib/recovery.ts](src/lib/recovery.ts), never AI-written, so no number or link can be invented. Progress is saved on the phone.
9. **A refresh never loses the call.** The board (captions, analysis, caller number) is saved on the device. Reloading during a phone call reconnects to the same caption stream within 30 minutes and skips lines already shown; the family is never phoned twice.
10. **Call history.** Every protected call (the last 20) is listed with its verdict, risk, caller and tactics. "Open report" shows that call as a visual report page (/call/<id>): a hand-drawn risk gauge, how many scam-script steps they reached, each trick with the truth, the transcript with the tricks marked, the evidence and a PDF download.

## Detector accuracy

`node scripts/eval-detector.ts` scores the rule engine on 48 labelled transcripts (24 scam, 24 legitimate, English, Hinglish and Hindi) in `test/fixtures/scam-corpus.json`:

| Set | Calls | Scams caught | False alarms on legit calls | Precision | Recall |
|---|---|---|---|---|---|
| All | 48 | 22 of 24 | 0 of 24 | 1.000 | 0.917 |
| Holdout (never tuned on) | 8 | 3 of 4 | 0 of 4 | 1.000 | 0.750 |

It is a log-odds score over 7 tactics with NegEx-style negation ("main CBI se nahi hoon"), reported-speech filtering ("agar koi bole main CBI hoon…") and a 5-stage scam-script order (longest increasing subsequence). The two misses are investment scams, which are out of scope for digital-arrest detection.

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
- **Agent's own words are never scored.** PauseLine says "transfer money" and "OTP" while warning people, so `AGENT:` lines are filtered out before scoring. There is one exception, an "affirm intent" rule ([`scoredText`](src/lib/rules.ts)). When PauseLine asks *"Is he asking for money, an OTP, or to keep it secret?"* and the person answers *"Yeah all"* with no negation, the question counts as the person's own words.
- **Stale answers can't overwrite a new call.** Each call bumps a sequence number, and late Gemini replies from an older call are dropped. Only one analysis request is in flight at a time.

## Security

- Secrets live only in server env vars (`.env` is gitignored). The browser never sees the Vaani key or the caption URLs.
- **SSRF guard.** The caption proxy only fetches `https://api.vaanivoice.ai` URLs that the server itself stored for a known call ID (30 min TTL, capped at 500).
- Input validation: Indian mobile numbers normalised to E.164, names stripped to letters (blocks prompt injection into the voice persona), transcript ≤ 20,000 chars, body ≤ 64 KB.
- Per-IP rate limits: 40 analyses/min, 6 calls per 10 min. The IP is the last `X-Forwarded-For` hop (the one Cloud Run adds).
- Headers: CSP (`connect-src` limited to self and Vaani), `nosniff`, HSTS, `frame-ancestors 'none'`, Permissions-Policy (microphone for self only), no `X-Powered-By`.
- Transcripts are never logged or stored on the server. The call history and the recovery checklist are saved only in the browser on the person's own phone (localStorage), so a refresh keeps them. Errors return a plain message, never a stack.

## Design

- The page uses one editorial system: beige and oxblood, Inter Tight with JetBrains Mono, square buttons and parallax wires.
- The hero shows a phone in the middle of a fake-police call, with PauseLine's real warning on its screen.
- "How it works" is four hand-drawn, annotated doodles instead of paragraphs.
- Every figure names its source: ₹1,918 crore lost to digital-arrest scams in 2024 (MHA data), and up to 80% recovered when reported to 1930 within 2 hours (1930 helpline operators).

## Accessibility

Built for elderly and first-time smartphone users: large base text, buttons at least 48 px tall, high-contrast colours, plain English, a skip link, labelled inputs, `role="meter"` for the risk bar, `aria-live` for the transcript and verdict, and support for `prefers-reduced-motion`.

## Testing

```bash
npm test         # node:test, TypeScript run natively by Node 22.18+
npm run typecheck
npm run lint
```

24 tests cover the rule engine (scam vs normal call, noisy-OR, speech-to-text variants, indicator extraction, a 25,000-character worst case) and every API route with fake Vaani, Gemini and fetch:

- the merge where the higher risk wins, the fallback when Gemini fails, the 8-a-minute Gemini cap and the 60 s pause
- the yes-to-a-question rule, checked against the real call transcript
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
