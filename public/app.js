/**
 * PauseLine dashboard: runs a live call (browser voice or phone), streams captions,
 * scores them instantly with the shared rule engine and every few seconds with Gemini.
 */
import { analyzeText, verdictFor } from "./rules.js";

const $ = (id) => document.getElementById(id);
const ANALYZE_EVERY_MS = 8000;
const EXIT_LINE = "Say: “I will visit my nearest police station in person. Goodbye.” Then hang up. You are not under arrest.";

/** Call lifecycle: idle -> connecting -> live -> ended. One call at a time. */
const state = {
  phase: "idle",
  lines: [], // {speaker: "agent"|"user"|"scammer", text}
  server: null, // last /api/analyze result
  analyzing: false,
  dirty: false,
  lastAnalyzeAt: 0,
  timer: null,
  cleanup: [], // functions that stop the current call's resources
};

// ---------- UI helpers ----------

function setStatus(text, isError = false) {
  const el = $("status");
  el.textContent = text;
  el.classList.toggle("error", isError);
}

function setPhase(phase) {
  state.phase = phase;
  const busy = phase === "connecting" || phase === "live";
  for (const id of ["btn-web", "btn-demo"]) $(id).disabled = busy;
  $("form-phone").querySelector("button").disabled = busy;
  $("btn-hangup").hidden = !busy;
}

function transcriptText() {
  return state.lines.map((l) => `${l.speaker.toUpperCase()}: ${l.text}`).join("\n");
}

/** Text the instant rules should score: never the PauseLine agent's own words. */
function callerText() {
  return state.lines.filter((l) => l.speaker !== "agent").map((l) => l.text).join("\n");
}

function addLine(speaker, text) {
  const clean = String(text || "").trim();
  if (!clean) return;
  const last = state.lines.at(-1);
  if (last && last.speaker === speaker && last.text === clean) return; // de-duplicate repeated finals
  state.lines.push({ speaker, text: clean });
  const li = document.createElement("li");
  li.className = `line line-${speaker}`;
  const who = document.createElement("span");
  who.className = "who";
  who.textContent = speaker === "agent" ? "PauseLine" : speaker === "scammer" ? "Scammer" : "Caller";
  const said = document.createElement("span");
  said.textContent = clean;
  li.append(who, said);
  $("transcript").append(li);
  li.scrollIntoView({ block: "nearest" });
  render();
  scheduleAnalyze();
}

/** Show the safest view: higher risk of (instant rules, last Gemini result), tactics combined. */
function render() {
  const local = analyzeText(callerText());
  const srv = state.server;
  const risk = Math.max(local.risk, srv?.risk ?? 0);
  const verdict = verdictFor(risk);
  const tactics = new Map(local.tactics.map((t) => [t.id, t]));
  for (const t of srv?.tactics ?? []) if (!tactics.has(t.id)) tactics.set(t.id, t);

  $("risk-num").textContent = String(risk);
  $("meter").setAttribute("aria-valuenow", String(risk));
  $("meter-fill").style.width = `${risk}%`;
  $("meter").dataset.level = verdict.toLowerCase();

  const verdictText = { SCAM: "SCAM. Hang up now.", SUSPICIOUS: "Suspicious. Do not pay or share anything.", LOW: "Listening for scam signs" }[verdict];
  if ($("verdict").textContent !== verdictText) $("verdict").textContent = verdictText;
  $("verdict").className = `verdict verdict-${verdict.toLowerCase()}`;
  $("scam-type").textContent = srv?.scamType && srv.scamType !== "Unclear" ? srv.scamType : "";
  $("say-this").hidden = verdict !== "SCAM";
  $("say-this").textContent = EXIT_LINE;

  const list = $("tactics");
  list.replaceChildren(
    ...[...tactics.values()].map((t) => {
      const li = document.createElement("li");
      const h = document.createElement("strong");
      h.textContent = t.label;
      const fact = document.createElement("p");
      fact.textContent = t.fact;
      const q = document.createElement("q");
      q.textContent = t.evidence;
      li.append(h, fact, q);
      return li;
    }),
  );
  $("no-tactics").hidden = tactics.size > 0;

  const ind = {
    "Phone numbers": [...new Set([...local.indicators.phones, ...(srv?.indicators?.phones ?? [])])],
    "UPI IDs": [...new Set([...local.indicators.upiIds, ...(srv?.indicators?.upiIds ?? [])])],
    "Bank accounts": [...new Set([...local.indicators.accounts, ...(srv?.indicators?.accounts ?? [])])],
    "Apps or links": srv?.indicators?.appsOrLinks ?? [],
  };
  $("evidence").replaceChildren(
    ...Object.entries(ind)
      .filter(([, v]) => v.length)
      .flatMap(([k, v]) => {
        const dt = document.createElement("dt");
        dt.textContent = k;
        const dd = document.createElement("dd");
        dd.textContent = v.join(", ");
        return [dt, dd];
      }),
  );
  $("claimed").textContent = srv?.claimedIdentity ? `Claimed to be: ${srv.claimedIdentity}` : "";

  if (srv?.complaintDraft) $("complaint").value = srv.complaintDraft;
  $("next-steps").replaceChildren(
    ...(srv?.nextSteps ?? []).map((s) => {
      const li = document.createElement("li");
      li.textContent = s;
      return li;
    }),
  );
}

// ---------- Gemini analysis (throttled, one request in flight) ----------

function scheduleAnalyze(force = false) {
  state.dirty = true;
  if (state.analyzing) return;
  const wait = force ? 0 : Math.max(0, ANALYZE_EVERY_MS - (Date.now() - state.lastAnalyzeAt));
  clearTimeout(state.timer);
  state.timer = setTimeout(runAnalyze, wait);
}

async function runAnalyze() {
  if (!state.dirty || !state.lines.length) return;
  state.dirty = false;
  state.analyzing = true;
  state.lastAnalyzeAt = Date.now();
  try {
    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcript: transcriptText() }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Analysis failed");
    state.server = data;
    if (data.warning) setStatus(data.warning, true);
    render();
  } catch (err) {
    setStatus(`AI analysis paused: ${err.message}. Instant checks still running.`, true);
  } finally {
    state.analyzing = false;
    if (state.dirty) scheduleAnalyze();
  }
}

// ---------- Captions ----------

/** Accepts Vaani caption events ({event_type, speaker, text, is_final}). */
function handleCaption(raw) {
  const d = raw && typeof raw.data === "object" ? raw.data : raw;
  if (!d) return;
  const type = String(d.event_type || d.type || "");
  if (/end|disconnect|hangup/i.test(type)) return endCall("Call ended.");
  if (type && type !== "transcript") return;
  if (d.is_final === false) return;
  const speaker = d.speaker === "agent" ? "agent" : d.speaker === "user" ? "user" : null;
  if (speaker) addLine(speaker, d.text);
}

// ---------- Call modes ----------

function resetBoard() {
  state.lines = [];
  state.server = null;
  state.dirty = false;
  $("transcript").replaceChildren();
  $("complaint").value = "The complaint appears here after the call is analysed.";
  render();
}

function endCall(message = "Call ended.") {
  if (state.phase === "idle" || state.phase === "ended") return;
  for (const stop of state.cleanup.splice(0)) {
    try {
      stop();
    } catch {
      /* resource already closed */
    }
  }
  setPhase("ended");
  setStatus(`${message} Final analysis below.`);
  scheduleAnalyze(true);
}

async function startWebCall() {
  if (state.phase === "connecting" || state.phase === "live") return;
  if (!window.LivekitClient) return setStatus("Voice library failed to load. Please refresh the page.", true);
  resetBoard();
  setPhase("connecting");
  setStatus("Connecting you to PauseLine… allow the microphone when asked.");
  try {
    const res = await fetch("/api/session/web", { method: "POST" });
    const s = await res.json();
    if (!res.ok) throw new Error(s.error || "Could not start the call");
    const { Room, RoomEvent, Track } = window.LivekitClient;
    const room = new Room();
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Audio) {
        const el = track.attach();
        el.hidden = true;
        document.body.append(el);
        state.cleanup.push(() => track.detach().forEach((n) => n.remove()));
      }
    });
    room.on(RoomEvent.Disconnected, () => endCall("Call ended."));
    state.cleanup.push(() => room.disconnect());
    if (s.captionsUrl) {
      const ws = new WebSocket(s.captionsUrl);
      ws.onmessage = (e) => {
        try {
          handleCaption(JSON.parse(e.data));
        } catch {
          /* ignore non-JSON keepalives */
        }
      };
      state.cleanup.push(() => ws.close());
    }
    await room.connect(s.url, s.token);
    await room.localParticipant.setMicrophoneEnabled(true);
    setPhase("live");
    setStatus("You are talking to PauseLine. Speak normally.");
  } catch (err) {
    for (const stop of state.cleanup.splice(0)) stop();
    setPhase("idle");
    setStatus(`Could not connect: ${err.message}`, true);
  }
}

async function startPhoneCall(event) {
  event.preventDefault();
  if (state.phase === "connecting" || state.phase === "live") return;
  const phone = $("phone").value.trim();
  if (!/^(\+?91)?[6-9]\d{9}$/.test(phone.replace(/[\s-]/g, ""))) return setStatus("Enter a valid 10-digit Indian mobile number.", true);
  resetBoard();
  setPhase("connecting");
  setStatus("PauseLine is calling your phone…");
  try {
    const res = await fetch("/api/session/phone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, name: $("caller-name").value }),
    });
    const s = await res.json();
    if (!res.ok) throw new Error(s.error || "Could not place the call");
    const es = new EventSource(`/api/session/phone/${encodeURIComponent(s.callId)}/captions`);
    const onEvent = (e) => {
      try {
        handleCaption(JSON.parse(e.data));
      } catch {
        /* heartbeat or non-JSON */
      }
    };
    for (const name of ["transcript", "call_ended", "call_end", "message"]) es.addEventListener(name, onEvent);
    es.onerror = () => endCall("Call ended.");
    state.cleanup.push(() => es.close());
    setPhase("live");
    setStatus("Your phone is ringing. Pick up and talk to PauseLine. The analysis appears here live.");
  } catch (err) {
    setPhase("idle");
    setStatus(`Could not call: ${err.message}`, true);
  }
}

/** A scripted digital-arrest story for demos and for people who want to see how it works. */
const DEMO = [
  ["agent", "Hello, this is PauseLine. You did the right thing by calling. Tell me, who contacted you?"],
  ["user", "A man called on WhatsApp video. He said he is an officer from the CBI, Mumbai crime branch."],
  ["agent", "What did he say happened?"],
  ["user", "He said a FedEx parcel in my name was seized with drugs and my Aadhaar is linked to money laundering. There is an arrest warrant."],
  ["agent", "Is he asking you to do anything?"],
  ["user", "He told me not to tell anyone, not even my son, and not to disconnect the video call. I am under digital arrest."],
  ["user", "He wants me to transfer my savings to an RBI verification account within two hours. The UPI ID is cbi.verify@okaxis and he gave a number 98765 43210."],
  ["agent", "This is a digital arrest scam. There is no such thing as arrest over a video call in India. Real police never ask for money or secrecy."],
  ["agent", "Say this: I will visit my nearest police station in person. Goodbye. Then hang up. Shall I call someone in your family?"],
];

function startDemo() {
  if (state.phase === "connecting" || state.phase === "live") return;
  resetBoard();
  setPhase("live");
  setStatus("Demo: replaying a real-style digital-arrest call.");
  let i = 0;
  const id = setInterval(() => {
    if (i >= DEMO.length) {
      clearInterval(id);
      return endCall("Demo finished.");
    }
    const [speaker, text] = DEMO[i++];
    addLine(speaker, text);
  }, 2200);
  state.cleanup.push(() => clearInterval(id));
}

// ---------- Family alert + complaint ----------

async function alertFamily(event) {
  event.preventDefault();
  const btn = event.submitter ?? $("form-family").querySelector("button");
  const phone = $("family-phone").value.trim();
  if (!/^(\+?91)?[6-9]\d{9}$/.test(phone.replace(/[\s-]/g, ""))) {
    $("family-status").textContent = "Enter your family member's 10-digit mobile number.";
    return;
  }
  btn.disabled = true;
  $("family-status").textContent = "Calling your family member…";
  try {
    const res = await fetch("/api/alert-family", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone,
        familyName: $("family-name").value,
        callerName: $("caller-name").value,
        summary: state.server?.summary || "A caller claiming to be police or CBI is pressuring them for money and secrecy.",
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Call failed");
    $("family-status").textContent = "PauseLine is calling them now. You are not alone.";
  } catch (err) {
    $("family-status").textContent = `Could not call: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
}

async function copyComplaint() {
  try {
    await navigator.clipboard.writeText($("complaint").value);
    setStatus("Complaint copied. Paste it on Chakshu or cybercrime.gov.in.");
  } catch {
    $("complaint").select();
    setStatus("Press Ctrl+C (or long-press and Copy) to copy the complaint.", true);
  }
}

$("btn-web").addEventListener("click", startWebCall);
$("form-phone").addEventListener("submit", startPhoneCall);
$("btn-demo").addEventListener("click", startDemo);
$("btn-hangup").addEventListener("click", () => endCall("You ended the call."));
$("form-family").addEventListener("submit", alertFamily);
$("btn-copy").addEventListener("click", copyComplaint);
render();
