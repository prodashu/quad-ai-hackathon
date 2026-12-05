# Build plan v4: PauseLine, the AI helpline you call BEFORE you pay

Updated 11:40 IST. The user wants it to win on all four: a live wow demo, cutting-edge AI, real-life usefulness, and a top AI-grader score.
Earlier ideas (v1 text checker, v2 SecondEar, v3 family-armed Ruko, "Is it really you?", AI Dadi, liveness challenge) were rejected.
Event facts are in `HACKATHON.md`. The brief is in `.context/challenge_brief.txt`. Research is in `.context/research_notes.md`. Vaani API notes are in `.context/vaani_api.md`.

## The insight

- **1930 is built for after you have lost money. Nothing exists for the moment before.**
- In a digital arrest, the victim has hours of doubt and nobody "safe" to ask. Police feel scary, family is "forbidden", and Google results look fake.
- **A phone number fixes both earlier objections.** It works on any phone (even a ₹1,000 feature phone), needs no app, no internet and no setup, and there's nothing to install in advance. You only remember a number, like 112 or 1930. It can be printed on passbooks, pension slips and ATM screens, or sent by banks.

## The product

**PauseLine: call it, talk like you'd talk to a calm friend, and in about 2 minutes you know whether it's a scam and what to do.**

1. **Voice agent (Vaani, real time):** calm, slow, simple English.
   - It asks three things: who called, what they want you to do, and whether they told you to keep it secret.
   - It names the scam ("This is a digital arrest scam. There is no such thing as arrest over a video call."), gives the exact sentence to say and hang up, and tells you what to do next.
2. **Analyst agent (Gemini), running on the live transcript:**
   - detects the scam stage and tactics, and scores the risk
   - **extracts the evidence** the scammer gave: phone numbers, UPI IDs, bank accounts, fake names and badge numbers
   - writes a ready complaint for Chakshu (Sanchar Saathi) / cybercrime.gov.in
3. **Isolation breaker:** if the victim agrees, PauseLine **phones a family member** (Vaani outbound call): "Ramesh just called PauseLine about a fake CBI officer demanding money. Please call him now."
4. **Live dashboard (web):**
   - live captions, plus tactic cards that light up as they're detected
   - a risk meter
   - the evidence the scammer gave, pulled out of the call
   - the family-alert status

   It's what the helpline operators, 1930 and I4C would see. On stage, it's the visual wow.

## Live demo (3 min)

1. A judge taps "PauseLine calls you" and gives their number. Their phone rings.
2. They play a scared victim ("CBI says my Aadhaar is linked to a drugs parcel..."). The AI answers live, in voice.
3. Meanwhile the projector shows the dashboard: tactics lighting up, risk at 90%+, the scammer's UPI ID extracted.
4. When the call ends, a second judge's phone rings. It's the family alert.

## How it hits all four

| Want | How |
|---|---|
| Live wow | The judges' phones ring, they talk to the AI, and the dashboard reacts live |
| Cutting-edge AI | A real-time voice agent (STT → LLM → TTS) plus a Gemini analyst agent: multi-agent, structured extraction, live captions |
| Real-life usefulness | One number on any phone. No app, no setup, no reading. Voice-first suits the elderly and the non-literate. Fills the gap before 1930. |
| AI grader | Hook stage, digital arrest / fake police (the brief's exact items), English, clean modules, tests, server-side keys, accessible dashboard |

## Brief fit

- **Stage:** the hook. It counters "stay on the line" (it gives the exit sentence) and "keep it secret" (it calls the family).
- **Scam:** digital arrest / fake police or CBI, the brief's own items.
- **"Before any money or data is lost":** that's the whole point. 1930 is for after.

## Build (deadline 14:00, submissions at 12:45 and 13:35)

- **Server:** Node 22 and Express, `src/`.
  - `POST /api/call/web` → Vaani `trigger-call` (webrtc) returns a token, the room URL and the captions URL
  - `POST /api/call/phone` → Vaani telephony, with an India E.164 check and a strict rate limit
  - `POST /api/analyze` → Gemini returns the stage, tactics, risk, evidence and a complaint draft (JSON schema), merged with the instant rule engine (regex plus noisy-OR, per `.context/research_notes.md`)
  - `POST /api/alert-family` → Vaani telephony with a `modify_agent` prompt that carries the summary
- **Web:** `public/` is plain HTML, CSS and JS, with the LiveKit client from a CDN for the in-browser call. The dashboard listens to the Vaani live captions.
- **Agent:** created once with `scripts/create-agent.mjs`, and its `VAANI_AGENT_ID` goes in `.env`.
- **Tests:** `node --test` covers the rules, the risk score, input validation, and the API with Vaani and Gemini mocked.
- **Deploy:** Cloud Run (`gcloud run deploy pauseline --source .`), with the keys as env vars.

## Risks and fallbacks

- **Vaani telephony to Indian numbers is untested.** Test it first. If it fails, the demo uses the in-browser WebRTC call, and the family alert becomes a WhatsApp link.
- **The live captions format is unknown.** If it can't be parsed in time, fetch `GET /api/transcript/{call_id}` after the call.
- **If Gemini is down,** the rule engine still scores the call.
