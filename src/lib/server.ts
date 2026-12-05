import { createApi, parseFamily, toIndianE164, type Api } from "./api.ts";
import { createVaaniClient } from "./vaani.ts";
import { createGeminiAnalyst } from "./gemini.ts";
import { createDeepSeekAnalyst } from "./deepseek.ts";
import { cachedAnalyst, chainAnalysts } from "./aiguard.ts";

let api: Api | null = null;

/** One API instance per server process, built from env on first use (not at build time). */
export function getApi(): Api {
  if (api) return api;
  const { VAANI_API_KEY, VAANI_AGENT_ID, GEMINI_API_KEY, GEMINI_MODEL, VERTEX_PROJECT, DEEPSEEK_API_KEY, DEEPSEEK_MODEL, FAMILY_CONTACTS, OWNER_PHONE, GUARD_TOKEN } = process.env;
  const vaani = VAANI_API_KEY && VAANI_AGENT_ID ? createVaaniClient({ apiKey: VAANI_API_KEY, agentId: VAANI_AGENT_ID }) : null;
  // Vertex AI (paid project, no training on calls) first, then the Gemini API key, then DeepSeek; a failed one sits out 10 min.
  const gemini = cachedAnalyst(
    chainAnalysts([
      createGeminiAnalyst({ vertexProject: VERTEX_PROJECT, model: GEMINI_MODEL || undefined }),
      createGeminiAnalyst({ apiKey: GEMINI_API_KEY, model: GEMINI_MODEL || undefined }),
      createDeepSeekAnalyst({ apiKey: DEEPSEEK_API_KEY, model: DEEPSEEK_MODEL || undefined }),
    ]),
  );
  if (!vaani) console.warn("Voice disabled: set VAANI_API_KEY and VAANI_AGENT_ID.");
  if (!gemini.enabled) console.warn("AI analyst disabled: set VERTEX_PROJECT, GEMINI_API_KEY or DEEPSEEK_API_KEY. Rule-based analysis still works.");
  const ownerPhone = toIndianE164(OWNER_PHONE);
  // One-tap guard link only with a long random token (openssl rand -hex 16).
  const owner = ownerPhone && GUARD_TOKEN && GUARD_TOKEN.length >= 24 ? { phone: ownerPhone, token: GUARD_TOKEN } : undefined;
  api = createApi({ vaani, gemini, family: parseFamily(FAMILY_CONTACTS), owner });
  return api;
}
