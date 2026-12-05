/**
 * Thin client for the Vaani Voice AI API (real-time voice agent + telephony).
 * Docs: https://docs.vaani.dev/api-reference/trigger-call
 */

const BASE = "https://api.vaanivoice.ai";
const TIMEOUT_MS = 20_000;

/** Only these hosts may serve live-caption streams we proxy (blocks SSRF via a forged URL). */
export const CAPTION_HOSTS = new Set(["api.vaanivoice.ai"]);

/**
 * @param {{apiKey: string, agentId: string, fetchImpl?: typeof fetch}} opts
 */
export function createVaaniClient({ apiKey, agentId, fetchImpl = fetch }) {
  if (!apiKey || !agentId) throw new Error("VAANI_API_KEY and VAANI_AGENT_ID are required");

  /** POST to Vaani and return parsed JSON, throwing Vaani's own error message on failure. */
  async function post(path, body) {
    const res = await fetchImpl(BASE + path, {
      method: "POST",
      headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      const err = new Error(data.message || `Vaani request failed (${res.status})`);
      err.status = res.status >= 400 && res.status < 500 ? 400 : 502;
      throw err;
    }
    return data;
  }

  return {
    /** Start an in-browser voice session with the PauseLine agent. */
    async startWebSession() {
      const d = await post("/api/trigger-call/", { agent_id: agentId, medium: "webrtc" });
      return { token: d.token, url: d.connection_url, room: d.room_name, captionsUrl: d.live_captions_url };
    },

    /**
     * Have the PauseLine agent phone someone. Optional per-call persona override.
     * @param {{phone: string, name: string, systemPrompt?: string, greeting?: string}} p
     */
    async callPhone({ phone, name, systemPrompt, greeting }) {
      const body = { agent_id: agentId, medium: "telephony", contact_number: phone, name };
      if (systemPrompt) {
        body.modify_agent = {
          persona: {
            identity: {
              system_prompt: systemPrompt,
              ...(greeting ? { greeting_message: { agent_message: greeting } } : {}),
            },
          },
        };
      }
      const d = await post("/api/trigger-call/", body);
      return { callId: d.output?.call_id, captionsUrl: d.live_captions_url };
    },
  };
}
