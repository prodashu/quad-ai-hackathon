/**
 * Thin client for the Vaani Voice AI API (real-time voice agent + telephony).
 * Docs: https://docs.vaani.dev/api-reference/trigger-call
 */

const BASE = "https://api.vaanivoice.ai";
const TIMEOUT_MS = 20_000;

/** Only these hosts may serve live-caption streams we proxy (blocks SSRF via a forged URL). */
export const CAPTION_HOSTS = new Set(["api.vaanivoice.ai"]);

export class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type WebSession = { token: string; url: string; room: string; captionsUrl: string };
export type Persona = { systemPrompt?: string; greeting?: string };
export type PhoneCall = Persona & { phone: string; name: string };

export type CallState = { ended: boolean; status: string };

export type VaaniClient = {
  startWebSession(p?: Persona): Promise<WebSession>;
  callPhone(p: PhoneCall): Promise<{ callId: string; captionsUrl: string }>;
  callStatus(callId: string): Promise<CallState | null>;
};

// Vaani call_status values that mean the call is over ("Completed", "Call Rejected", no answer, busy...).
const FINAL = /complete|reject|declin|fail|busy|no.?answer|not.?answer|not.?connect|missed|cancel|ended|error|voicemail|unreachable/i;

/** Per-call persona override (Vaani merges it over the saved agent). */
function modifyAgent(systemPrompt?: string, greeting?: string) {
  if (!systemPrompt) return {};
  const identity = { system_prompt: systemPrompt, ...(greeting ? { greeting_message: { agent_message: greeting } } : {}) };
  return { modify_agent: { persona: { identity } } };
}

export function createVaaniClient(opts: { apiKey: string; agentId: string; fetchImpl?: typeof fetch }): VaaniClient {
  const { apiKey, agentId, fetchImpl = fetch } = opts;
  if (!apiKey || !agentId) throw new Error("VAANI_API_KEY and VAANI_AGENT_ID are required");

  /** POST to Vaani and return parsed JSON, throwing Vaani's own error message on failure. */
  async function post(path: string, body: unknown) {
    const res = await fetchImpl(BASE + path, {
      method: "POST",
      headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      throw new HttpError(data.message || `Vaani request failed (${res.status})`, res.status >= 400 && res.status < 500 ? 400 : 502);
    }
    return data;
  }

  return {
    /** Start an in-browser voice session with the PauseLine agent. */
    async startWebSession({ systemPrompt, greeting } = {}) {
      const d = await post("/api/trigger-call/", { agent_id: agentId, medium: "webrtc", ...modifyAgent(systemPrompt, greeting) });
      return { token: d.token, url: d.connection_url, room: d.room_name, captionsUrl: d.live_captions_url };
    },

    /** Have the PauseLine agent phone someone, with an optional per-call persona override. */
    async callPhone({ phone, name, systemPrompt, greeting }) {
      const body = { agent_id: agentId, medium: "telephony", contact_number: phone, name, ...modifyAgent(systemPrompt, greeting) };
      const d = await post("/api/trigger-call/", body);
      return { callId: d.output?.call_id, captionsUrl: d.live_captions_url };
    },

    /** Where a phone call stands; null until Vaani lists it. The caption stream does not always say when a call ends. */
    async callStatus(callId) {
      const res = await fetchImpl(`${BASE}/api/call-history?call_id=${encodeURIComponent(callId)}&limit=1`, {
        headers: { "X-API-Key": apiKey },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new HttpError(`Vaani status failed (${res.status})`, 502);
      const d = await res.json().catch(() => ({}));
      const c = Array.isArray(d.data) ? d.data.find((x: { call_id?: string }) => x?.call_id === callId) : null;
      if (!c) return null;
      const status = String(c.call_status || c.sub_status || "");
      return { ended: FINAL.test(status) || (!status && Boolean(c.End_time)), status };
    },
  };
}
