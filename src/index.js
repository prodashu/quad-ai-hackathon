import { createApp } from "./app.js";
import { createVaaniClient } from "./vaani.js";
import { createGeminiAnalyst } from "./gemini.js";

const { VAANI_API_KEY, VAANI_AGENT_ID, GEMINI_API_KEY, GEMINI_MODEL, PORT = "8080" } = process.env;

const vaani = VAANI_API_KEY && VAANI_AGENT_ID ? createVaaniClient({ apiKey: VAANI_API_KEY, agentId: VAANI_AGENT_ID }) : null;
const gemini = createGeminiAnalyst({ apiKey: GEMINI_API_KEY, model: GEMINI_MODEL || undefined });

if (!vaani) console.warn("Voice disabled: set VAANI_API_KEY and VAANI_AGENT_ID.");
if (!gemini.enabled) console.warn("Gemini disabled: set GEMINI_API_KEY. Rule-based analysis still works.");

createApp({ vaani, gemini }).listen(Number(PORT), () => console.log(`PauseLine listening on :${PORT}`));
