# Build plan v2: SecondEar, a live AI guard for digital-arrest calls

Updated at 11:15 IST, after the second round of research (`.context/research_notes.md`, "Round 2").
Event facts: `HACKATHON.md`. Brief: `.context/challenge_brief.txt`.

## Why v1 was not good enough

v1 asked a panicking 70-year-old to **type** a summary of the call while the fake officer is watching on video. That doesn't work for the brief's real user, who is "scared and rushed" and needs help "in the moment, while the pressure is on".

## The gap (from research)

| Existing tool | Why it misses digital arrest |
|---|---|
| Google Scam Detection (Gemini Nano) | Pixel 9+ only, regular phone calls only |
| Truecaller AI Call Scanner | Premium, its own dialer only, only detects whether the voice is AI and not the scam script, no WhatsApp |

**Digital arrest happens on WhatsApp and Skype video calls that last for days.** Cases: 15 days and about ₹15 crore, 16 days on WhatsApp video, 3 days with "don't disconnect", ₹81 lakh over 5 days. Nothing listens to those calls.

## The product

**SecondEar: put the call on speaker and open SecondEar on any phone, tablet or laptop nearby. Then tap one big button.**

1. It **listens live** (Chrome Web Speech, `en-IN`) and shows the caller's words as they come.
2. It **detects the scam script as it unfolds**, in two layers:
   - an instant rule engine
   - Gemini, which reads the rolling transcript every few seconds and returns the stage, the tactics and a risk score
3. A **pressure meter** rises with each tactic, and each one gets a time-stamped card with a plain-English fact. Examples: *Fake authority*, "CBI never calls about parcels"; *Isolation*, "Real police never tell you to hide it from family"; *Stay on camera*, "There is no such thing as a 'digital arrest' in Indian law"; *Money for verification*, "No agency verifies funds by transfer".
4. When the risk crosses the threshold:
   - **full-screen red alert** with a **spoken warning out loud** ("This call matches a digital arrest scam. You are not under arrest. You can hang up.")
   - because it's spoken on speaker, it **breaks the spell for the victim**, and the scammer hears it too
5. **Break the silence:** one tap sends a WhatsApp message to a trusted person, with an **auto-written summary of what the caller claimed**. There are also big buttons for `tel:1930` and `tel:112`.
6. **No mic? Can't talk?** A type or paste box and "Try a demo call" (a scripted call replayed into the same pipeline) still work.

**Pitch hook:** "Scammers keep you on the line and keep you alone. SecondEar is the friend in the room who hears the script and says STOP, on any phone and any call app, with no install."

**Live demo for the jury:** play a fake-CBI call from a phone on speaker. SecondEar, on the laptop, turns red within about 30 to 60 seconds and says the warning out loud.

## Brief fit

| Brief says | SecondEar |
|---|---|
| Pick one stage | **The hook**: it fights both levers the brief names, "stay on the line" and "keep it secret" |
| Pick one scam, go deep | Digital arrest by fake police or CBI, which also covers the "pressure and urgency tactics" item |
| Stop it before money or data is lost | It alerts while the call is still going, before any transfer |
| Not tech-savvy, scared and rushed | One button. No typing, no install, no account. Large text and spoken output. |
| Build in English | UI, code, README and speech are all English |
| Works for them, not just a demo | Any browser on any second device. It handles WhatsApp, Skype and phone calls alike, because it listens to the room. |

## AI grader checklist

| Criterion | How we meet it |
|---|---|
| Problem alignment | README maps each brief line to a feature |
| Code quality | `src/rules.js`, `src/gemini.js`, `src/server.js`, `public/app.js`. Small, with JSDoc. |
| Security | Gemini key only on the server, `helmet` CSP, rate limit, input caps, nothing stored or logged, transcript stays in the browser except the analysed window |
| Efficiency | Rules run instantly in the browser. Gemini Flash is called at most every 8 s, only when the text has changed, on the last ~1,500 characters. No framework and no build step. |
| Testing | `node --test`: rule cases (scam vs normal call), API tests with a mocked Gemini, Gemini-down fallback, input validation |
| Accessibility | `aria-live` alerts, WCAG AA contrast, 48px+ targets, keyboard support, spoken output, honours `prefers-reduced-motion` |
| Google services | Gemini API, Cloud Run, Chrome Web Speech |

**Algorithm check** (per the user's global CLAUDE.md): one research agent compares approaches for live tactic scoring (weighted regex vs Aho-Corasick vs decaying risk). The chosen one is named in a code comment.

## Stack

- Node 22 and Express, plus `@google/genai`, `helmet` and `express-rate-limit`.
- `POST /api/analyze {transcript}` returns `{risk, stage, tactics[], summary, say_this}`, using a JSON schema.
- One rules module, shared by the browser and the tests.
- `public/` is plain HTML, CSS and JS.
- Deploy: `gcloud run deploy secondear --source . --region asia-south1 --allow-unauthenticated`, with the `GEMINI_API_KEY` env var.

## Timeline (submissions close at 14:00)

| Time | Step |
|---|---|
| 11:15 to 11:25 | You: Gemini key and GCP project id. Me: scaffold. |
| 11:25 to 11:40 | Deploy the skeleton to Cloud Run (proves the deploy path works) |
| 11:40 to 12:30 | Live listening, rule engine, Gemini analysis, meter, alert, spoken warning, actions |
| 12:30 to 12:45 | Tests, README, security and accessibility pass. Push, redeploy, check in incognito. Post on LinkedIn. |
| **12:45** | **Submission 1.** Read the grader's feedback. |
| 12:45 to 13:30 | Fix the feedback. Add the demo call and the type box. Retest. |
| **13:30 to 13:40** | **Submission 2, only if clearly better** (the latest counts) |

## Risks

- **Speech recognition on a speakerphone with Indian accents:** the type box and demo call are fallbacks, and the rules accept partial matches.
- **Chrome on Android stops recognition after silence:** restart it automatically in the `onend` handler.
- **The phone's own mic may be busy during a call:** the pitch says "a second device near the speaker". A family tablet or laptop is the use case.

## Fallback options (if you prefer)

- **v1 "Ruko" text checker:** the safest build, the least impressive.
- **"Scam Drill":** Gemini role-plays a fake CBI officer to train people. The evidence is weak (prebunking effects of d ≈ 0.08 to 0.38), and it isn't "in the moment".
