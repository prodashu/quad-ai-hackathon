import { createApi, parseFamily, type Api } from "./api.ts";
import { createVaaniClient } from "./vaani.ts";
import { createGeminiAnalyst } from "./gemini.ts";

let api: Api | null = null;

/** One API instance per server process, built from env on first use (not at build time). */
export function getApi(): Api {
  if (api) return api;
  const { VAANI_API_KEY, VAANI_AGENT_ID, GEMINI_API_KEY, GEMINI_MODEL, FAMILY_CONTACTS } = process.env;
  const vaani = VAANI_API_KEY && VAANI_AGENT_ID ? createVaaniClient({ apiKey: VAANI_API_KEY, agentId: VAANI_AGENT_ID }) : null;
  const gemini = createGeminiAnalyst({ apiKey: GEMINI_API_KEY, model: GEMINI_MODEL || undefined });
  if (!vaani) console.warn("Voice disabled: set VAANI_API_KEY and VAANI_AGENT_ID.");
  if (!gemini.enabled) console.warn("Gemini disabled: set GEMINI_API_KEY. Rule-based analysis still works.");
  api = createApi({ vaani, gemini, family: parseFamily(FAMILY_CONTACTS) });
  return api;
}
