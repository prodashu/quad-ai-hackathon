"use client";

/**
 * PauseLine dashboard: runs a live guardian call (phone merge, or speakerphone through the browser),
 * streams captions, scores them instantly with the shared rule engine and every few
 * seconds with Gemini, and shows the safest (highest-risk) view.
 */
import { useEffect, useMemo, useRef, useState, type SubmitEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { analyzeText, scoredText, verdictFor, STAGES, type TacticHit, type Verdict } from "@/lib/rules";
import type { Analysis } from "@/lib/api";
import { DEMO, DEMO_ID, type Speaker } from "@/lib/demo";
import { reportPdf } from "@/lib/report";
import Asterisk from "./Asterisk";
import { CALLS_KEY, MAX_CALLS, endMessage, readCalls, when, who, type SavedCall } from "@/lib/calls";

type Line = { id: number; speaker: Speaker; text: string };
type Phase = "idle" | "connecting" | "live" | "ended";

const ANALYZE_EVERY_MS = 15_000; // Gemini free tier: few calls per call
const PHONE_RE = /^(\+?91)?0?[6-9]\d{9}$/;
// Panic button memory, this device only: the owner's one-tap token or the number typed once.
export const ME_KEY = "pauseline-me";
const savedMe = (): { guard?: string; phone?: string } => {
  try {
    return JSON.parse(localStorage.getItem(ME_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
};
const EXIT_LINE = "Say: “I will visit my nearest police station in person. Goodbye.” Then hang up. You are not under arrest.";


const VERDICT_UI: Record<Verdict, { text: string; tone: string; bar: string }> = {
  SCAM: { text: "SCAM. Hang up now.", tone: "bg-maroon text-cream", bar: "bg-orange" },
  SUSPICIOUS: { text: "Suspicious. Do not pay or share anything.", tone: "bg-pulse text-ink", bar: "bg-pulse" },
  LOW: { text: "Listening for scam signs", tone: "bg-cream text-ink", bar: "bg-cream" },
};

// Square editorial controls, same rules as the hero (.sq classes live in globals.css).
const btn = "sq min-h-13 gap-2 px-6 py-3 text-lg";
const input =
  "min-h-13 w-full border border-chip-line bg-white px-4 text-lg text-ink placeholder:text-dim focus:border-ink focus:outline-none focus:ring-2 focus:ring-orange";

const BOARD_KEY = "pauseline-board";
const RESUME_MS = 30 * 60_000; // the server keeps a call's caption URL for 30 min
const STATUS_EVERY_MS = 5_000; // how often a phone call asks Vaani whether it has ended
type Board = { at: number; id?: number; phase: "live" | "ended"; callId?: string; guard?: string; told: boolean; caller: string; lines: { speaker: Speaker; text: string }[]; server: Analysis | null };

type Past = Board & SavedCall;

export default function Dashboard() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [alarmOff, setAlarmOff] = useState(false);
  const [guard, setGuard] = useState(""); // owner's one-tap token, only during their own call
  const [caller, setCaller] = useState(""); // number that rang the user, typed by them for the report
  const [reportBusy, setReportBusy] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [server, setServer] = useState<Analysis | null>(null);
  const [status, setStatus] = useState({ text: "Ready.", error: false });
  const [familyStatus, setFamilyStatus] = useState("");
  const [familyBusy, setFamilyBusy] = useState(false);
  const [members, setMembers] = useState<{ id: number; name: string; last4: string }[]>([]);
  const [saved, setSaved] = useState<SavedCall[]>([]); // call history on this phone
  const [callKey, setCallKey] = useState(0); // start time of the call on the board; 0 = demo, not kept
  const [callId, setCallId] = useState(""); // Vaani phone call id of the call on the board
  const [outcome, setOutcome] = useState(""); // Vaani final status, e.g. "Call Rejected"

  // Mutable call resources live in refs so event callbacks never read stale state.
  const phaseRef = useRef<Phase>("idle");
  const linesRef = useRef<Line[]>([]);
  const cleanupRef = useRef<(() => void)[]>([]);
  const an = useRef({ analyzing: false, dirty: false, lastAt: 0, timer: 0 as ReturnType<typeof setTimeout> | 0, seq: 0, sig: "", len: 0 });
  const transcriptRef = useRef<HTMLOListElement>(null);
  const reportRef = useRef<{ key: string; file: File } | null>(null);
  const familyToldRef = useRef(false);
  const callIdRef = useRef(""); // phone call id, saved so a page refresh can reconnect to its captions
  const replayRef = useRef(new Set<string>()); // restored lines, skipped if the caption stream sends them again

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };
  const say = (text: string, error = false) => setStatus({ text, error });
  const busy = phase === "connecting" || phase === "live";

  // ---------- analysis ----------
  const local = useMemo(() => analyzeText(scoredText(lines.map((l) => `${l.speaker}: ${l.text}`))), [lines]);
  const risk = Math.max(local.risk, server?.risk ?? 0);
  const verdict = verdictFor(risk);
  const tactics = useMemo(() => {
    const m = new Map<string, TacticHit>(local.tactics.map((t) => [t.id, t]));
    for (const t of server?.tactics ?? []) if (!m.has(t.id)) m.set(t.id, t);
    return [...m.values()];
  }, [local, server]);
  const evidence = useMemo(() => {
    const u = (...a: string[][]) => [...new Set(a.flat())];
    return Object.entries({
      "Phone numbers": u(local.indicators.phones, server?.indicators.phones ?? []),
      "UPI IDs": u(local.indicators.upiIds, server?.indicators.upiIds ?? []),
      "Bank accounts": u(local.indicators.accounts, server?.indicators.accounts ?? []),
      "Apps or links": server?.indicators.appsOrLinks ?? [],
    }).filter(([, v]) => v.length);
  }, [local, server]);

  // Full-screen alarm, once per call, the moment the verdict turns SCAM (as Pixel Scam Detection does).
  const alarm = verdict === "SCAM" && phase === "live" && !alarmOff;
  useEffect(() => {
    if (!alarm) return;
    navigator.vibrate?.([400, 200, 400, 200, 400]);
    try {
      const ctx = new AudioContext();
      [0, 0.35, 0.7].forEach((t) => {
        const o = ctx.createOscillator();
        o.frequency.value = 880;
        o.connect(ctx.destination);
        o.start(ctx.currentTime + t);
        o.stop(ctx.currentTime + t + 0.2);
      });
      setTimeout(() => void ctx.close(), 1500);
    } catch {
      /* no audio: the screen and vibration still warn */
    }
  }, [alarm]);

  function scheduleAnalyze(force = false) {
    const a = an.current;
    a.dirty = true;
    if (a.analyzing) return;
    clearTimeout(a.timer);
    a.timer = setTimeout(runAnalyze, force ? 0 : Math.max(0, ANALYZE_EVERY_MS - (Date.now() - a.lastAt)));
  }

  async function runAnalyze() {
    const a = an.current;
    if (!a.dirty || !linesRef.current.length) return;
    a.dirty = false;
    // Free-tier gate: ask Gemini again only when the rule evidence changed (new tactic or stage) or 6+ new lines arrived.
    const r = analyzeText(scoredText(linesRef.current.map((l) => `${l.speaker}: ${l.text}`)));
    const sig = [...r.tactics.map((t) => t.id), ...r.stages].join();
    if (a.lastAt && sig === a.sig && linesRef.current.length - a.len < 6) return;
    a.sig = sig;
    a.len = linesRef.current.length;
    a.analyzing = true;
    a.lastAt = Date.now();
    const seq = a.seq; // a new call bumps seq, so a late answer never overwrites the new board
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: linesRef.current.map((l) => `${l.speaker.toUpperCase()}: ${l.text}`).join("\n") }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Analysis failed");
      if (seq !== an.current.seq) return;
      setServer(data);
      if (data.warning) say(data.warning, true);
    } catch (err) {
      if (seq === an.current.seq) say(`AI analysis paused: ${(err as Error).message}. Instant checks still running.`, true);
    } finally {
      a.analyzing = false;
      if (a.dirty && seq === an.current.seq) scheduleAnalyze();
    }
  }

  function addLine(speaker: Speaker, raw: unknown) {
    const text = String(raw ?? "").trim();
    if (!text) return;
    if (replayRef.current.delete(`${speaker}|${text}`)) return; // already restored after a refresh
    const last = linesRef.current.at(-1);
    if (last && last.speaker === speaker && last.text === text) return; // repeated final caption
    const next = [...linesRef.current, { id: linesRef.current.length, speaker, text }];
    linesRef.current = next;
    setLines(next);
    scheduleAnalyze();
  }

  /** Vaani caption event: {event_type, speaker, text, is_final}. */
  function handleCaption(raw: unknown) {
    const r = raw as { data?: unknown } | null;
    const d = (r && typeof r.data === "object" ? r.data : r) as Record<string, unknown> | null;
    if (!d) return;
    const type = String(d.event_type ?? d.type ?? "");
    if (/end|disconnect|hangup/i.test(type)) return endCall("Call ended.");
    if (type && type !== "transcript") return;
    if (d.is_final === false) return;
    if (d.speaker === "agent" || d.speaker === "user") addLine(d.speaker, d.text);
  }

  // ---------- call lifecycle: idle -> connecting -> live -> ended ----------
  function stopResources() {
    for (const stop of cleanupRef.current.splice(0)) {
      try {
        stop();
      } catch {
        /* already closed */
      }
    }
  }

  function resetBoard() {
    stopResources();
    an.current.seq += 1;
    clearTimeout(an.current.timer);
    an.current.dirty = false;
    an.current.lastAt = 0;
    an.current.sig = "";
    an.current.len = 0;
    setAlarmOff(false);
    setGuard("");
    setCaller("");
    reportRef.current = null;
    familyToldRef.current = false;
    callIdRef.current = "";
    replayRef.current.clear();
    linesRef.current = [];
    setLines([]);
    setServer(null);
    setCallKey(Date.now()); // every new attempt is its own history entry
    setCallId("");
    setOutcome("");
    setSaved(readCalls()); // now includes the call that just ended
  }

  function endCall(message: string) {
    if (phaseRef.current !== "connecting" && phaseRef.current !== "live") return;
    stopResources();
    go("ended");
    say(linesRef.current.length ? `${message} Final analysis below.` : message);
    scheduleAnalyze(true);
  }

  /** Puts a saved call on the board: after a refresh, or opened from the call history. */
  function showBoard(b: Board) {
    const restored = b.lines.filter((l) => l && typeof l.text === "string").map((l, id) => ({ id, speaker: l.speaker, text: l.text }));
    linesRef.current = restored;
    setLines(restored);
    setServer(b.server ?? null);
    setCaller(b.caller ?? "");
    familyToldRef.current = Boolean(b.told);
    setCallKey(b.id ?? 0);
    return restored;
  }


  useEffect(() => stopResources, []);

  // A refresh keeps the call: restore the last board from this device, and rejoin a live phone call's captions.
  useEffect(() => {
    const restore = () => {
      setSaved(readCalls());
      let b: Board | null = null;
      try {
        b = JSON.parse(localStorage.getItem(BOARD_KEY) ?? "null");
      } catch {
        /* private mode: nothing saved */
      }
      // cleanupRef empty = no stream open (React dev mounts effects twice and the first stream was closed)
      if (!b || !Array.isArray(b.lines) || !b.lines.length || (phaseRef.current !== "idle" && cleanupRef.current.length)) return;
      const restored = showBoard(b);
      if (b.phase === "live" && b.callId && Date.now() - b.at < RESUME_MS) {
        setGuard(b.guard ?? "");
        replayRef.current = new Set(restored.map((l) => `${l.speaker}|${l.text}`));
        attachCaptions(b.callId);
        go("live");
        say("Reconnected to your call. PauseLine is still listening.");
      } else {
        go("ended");
        say("Showing your last call, saved on this phone. Start a new call to clear it.");
      }
    };
    restore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      if (!lines.length) {
        if (phase !== "idle") localStorage.removeItem(BOARD_KEY); // a new call replaces the saved one
        // A call that never connected still goes in the history, with Vaani's reason.
        if (callKey && outcome) {
          const tried: SavedCall = { id: callKey, caller, told: false, lines: [], server: null, risk: 0, tactics: [], callId: callId || undefined, outcome };
          localStorage.setItem(CALLS_KEY, JSON.stringify([tried, ...readCalls().filter((c) => c.id !== callKey)].sort((a, b) => b.id - a.id).slice(0, MAX_CALLS)));
        }
        return;
      }
      const board: Board = {
        at: Date.now(),
        id: callKey || undefined,
        phase: phase === "live" ? "live" : "ended",
        callId: callIdRef.current || undefined,
        guard: guard || undefined,
        told: familyToldRef.current,
        caller,
        lines: lines.map(({ speaker, text }) => ({ speaker, text })),
        server,
      };
      localStorage.setItem(BOARD_KEY, JSON.stringify(board));
      if (callKey) {
        const entry: Past = { ...board, id: callKey, guard: undefined, risk, tactics: tactics.map((t) => t.label), outcome: outcome || undefined };
        const all = [entry, ...readCalls().filter((c) => c.id !== callKey)].sort((a, b) => b.id - a.id);
        localStorage.setItem(CALLS_KEY, JSON.stringify(all.slice(0, MAX_CALLS)));
      }
    } catch {
      /* private mode or full storage: the board still works, it just is not saved */
    }
  }, [lines, server, caller, phase, guard, callKey, risk, tactics, callId, outcome]);
  // Saved family (owner's Vaani-verified contacts): the server sends names and last 4 digits only.
  useEffect(() => {
    fetch("/api/family")
      .then((r) => (r.ok ? r.json() : { family: [] }))
      .then((d) => setMembers(Array.isArray(d.family) ? d.family : []))
      .catch(() => setMembers([]));
  }, []);
  // The hero's "Watch demo" buttons and number form start calls here.
  useEffect(() => {
    const onDemo = () => startDemo();
    // Empty detail = the hero's panic button: use what this device remembers.
    const onJoin = (e: Event) => {
      const raw = String((e as CustomEvent).detail ?? "");
      const me = savedMe();
      if (raw || !(me.guard || me.phone)) return void startPhone(raw);
      void startPhone(me.phone ?? "", me.guard);
    };
    addEventListener("pauseline:demo", onDemo);
    // One-tap link (home-screen icon or iPhone Back Tap): PauseLine calls the owner straight away.
    const guard = /(?:^#|&)guard=([\w-]{24,128})/.exec(location.hash)?.[1];
    if (guard) {
      document.getElementById("board")?.scrollIntoView();
      void startPhone("", guard);
    }
    addEventListener("pauseline:join", onJoin);
    return () => {
      removeEventListener("pauseline:demo", onDemo);
      removeEventListener("pauseline:join", onJoin);
    };
  });
  useEffect(() => {
    transcriptRef.current?.lastElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [lines]);

  /** guard: the owner's secret one-tap token (#guard=…); the server then calls the owner's saved number. */
  function attachCaptions(callId: string) {
    callIdRef.current = callId;
    setCallId(callId);
    const es = new EventSource(`/api/session/phone/${encodeURIComponent(callId)}/captions`);
    const onEvent = (ev: MessageEvent) => {
      try {
        handleCaption(JSON.parse(ev.data));
      } catch {
        /* heartbeat */
      }
    };
    for (const name of ["transcript", "call_ended", "call_end", "message"]) es.addEventListener(name, onEvent);
    es.onerror = () => endCall("Call ended.");
    // The caption stream does not always close when a call ends (hung up, declined, not answered), so ask Vaani too.
    let stopped = false; // a late answer must never end the next call
    const check = async () => {
      try {
        const r = await fetch(`/api/session/phone/${encodeURIComponent(callId)}/status`);
        const s = r.ok ? ((await r.json()) as { ended?: boolean; status?: string }) : null;
        if (stopped) return;
        if (r.status === 404) return endCall("Call ended.");
        if (s?.ended) {
          setOutcome(s.status ?? "");
          endCall(endMessage(s.status ?? ""));
        }
      } catch {
        /* offline for a moment: the next tick tries again */
      }
    };
    const poll = setInterval(check, STATUS_EVERY_MS);
    void check(); // at once, so a page reopened after the call ended updates immediately
    cleanupRef.current.push(() => {
      stopped = true;
      clearInterval(poll);
      es.close();
    });
  }

  async function startPhone(raw: string, guard?: string) {
    if (phaseRef.current === "connecting" || phaseRef.current === "live") return;
    const phone = raw.replace(/[\s()-]/g, "");
    if (!guard && !PHONE_RE.test(phone)) return say("Enter a valid 10-digit Indian mobile number.", true);
    resetBoard();
    setGuard(guard ?? "");
    go("connecting");
    say("PauseLine is calling you. Answer, then tap Merge (or Add call) to join it to your call.");
    try {
      const res = await fetch("/api/session/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(guard ? { guard } : { phone }),
      });
      const s = await res.json();
      if (!res.ok) throw new Error(s.error || "Could not place the call");
      try {
        localStorage.setItem(ME_KEY, JSON.stringify(guard ? { guard } : { phone }));
        dispatchEvent(new Event("pauseline:saved"));
      } catch {
        /* private mode: the panic button just asks for the number again */
      }
      attachCaptions(s.callId);
      go("live");
      say("Answer PauseLine's call and tap Merge. PauseLine will listen and warn you out loud.");
    } catch (err) {
      go("idle");
      say(`Could not call: ${(err as Error).message}`, true);
    }
  }

  async function startWeb() {
    if (phaseRef.current === "connecting" || phaseRef.current === "live") return;
    resetBoard();
    go("connecting");
    say("Starting PauseLine… allow the microphone when asked.");
    try {
      const res = await fetch("/api/session/web", { method: "POST" });
      const s = await res.json();
      if (!res.ok) throw new Error(s.error || "Could not start the call");
      const { Room, RoomEvent, Track } = await import("livekit-client");
      const room = new Room();
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== Track.Kind.Audio) return;
        const el = track.attach();
        el.hidden = true;
        document.body.append(el);
        cleanupRef.current.push(() => track.detach().forEach((n) => n.remove()));
      });
      room.on(RoomEvent.Disconnected, () => endCall("Call ended."));
      cleanupRef.current.push(() => void room.disconnect());
      if (s.captionsUrl) {
        const ws = new WebSocket(s.captionsUrl);
        ws.onmessage = (ev) => {
          try {
            handleCaption(JSON.parse(ev.data));
          } catch {
            /* keepalive */
          }
        };
        cleanupRef.current.push(() => ws.close());
      }
      await room.connect(s.url, s.token);
      await room.localParticipant.setMicrophoneEnabled(true);
      go("live");
      say("PauseLine is listening. Keep the scam call on speaker, close to this device.");
    } catch (err) {
      stopResources();
      go("idle");
      say(`Could not connect: ${(err as Error).message}`, true);
    }
  }

  function startDemo() {
    if (phaseRef.current === "connecting" || phaseRef.current === "live") return;
    resetBoard();
    setCallKey(0); // the demo is not kept in the call history
    go("live");
    say(`Replaying a real PauseLine call (Vaani ${DEMO_ID}, 5 Dec 2026).`);
    let i = 0;
    const id = setInterval(() => {
      if (i >= DEMO.length) return endCall("Demo finished.");
      const [sp, text] = DEMO[i++];
      addLine(sp, text);
    }, 2000);
    cleanupRef.current.push(() => clearInterval(id));
  }

  function alertFamily(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const phone = String(f.get("phone") ?? "").replace(/[\s()-]/g, "");
    if (!PHONE_RE.test(phone)) return setFamilyStatus("Enter your family member's 10-digit mobile number.");
    void callFamily({ phone, familyName: f.get("familyName") }, "your family member");
  }

  async function callFamily(who: { familyId: number } | { phone: string; familyName: FormDataEntryValue | null }, label: string) {
    if (familyBusy) return;
    setFamilyBusy(true);
    setFamilyStatus(`Calling ${label}…`);
    try {
      const res = await fetch("/api/alert-family", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...who,
          guard,
          scammer: caller,
          summary: server?.summary || "A caller claiming to be police or CBI is pressuring them for money and secrecy.",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Call failed");
      setFamilyStatus(`PauseLine is calling ${label} now. You are not alone.`);
    } catch (err) {
      setFamilyStatus(`Could not call: ${(err as Error).message}`);
    } finally {
      setFamilyBusy(false);
    }
  }

  async function copyComplaint() {
    try {
      await navigator.clipboard.writeText(server?.complaintDraft ?? "");
      say("Complaint copied. Paste it on Chakshu or cybercrime.gov.in.");
    } catch {
      say("Select the complaint text and copy it.", true);
    }
  }

  const v = VERDICT_UI[verdict];
  const history: SavedCall[] = [
    ...(callKey && (lines.length || outcome) ? [{ id: callKey, told: false, caller, lines, server, risk, tactics: tactics.map((t) => t.label), callId: callId || undefined, outcome }] : []),
    ...saved.filter((c) => c.id !== callKey),
  ];

  // ---------- report + family ----------
  async function makeReport() {
    const key = `${lines.length}|${risk}|${caller.trim()}`;
    if (reportRef.current?.key === key) return reportRef.current.file;
    const at = new Date();
    const blob = await reportPdf({
      risk,
      verdictText: VERDICT_UI[verdict].text,
      caller: caller.trim(),
      stages: local.stages,
      tactics,
      evidence,
      lines: lines.map((l) => ({ who: who(l.speaker), speaker: l.speaker, text: l.text })),
      at,
    });
    const file = new File([blob], `PauseLine-scam-report-${at.toISOString().slice(0, 16).replace(/[:T]/g, "-")}.pdf`, { type: "application/pdf" });
    reportRef.current = { key, file };
    return file;
  }

  /** Opens the phone's share sheet (WhatsApp, SMS…) with the PDF; desktop falls back to download + WhatsApp text. */
  async function shareReport() {
    if (reportBusy) return;
    setReportBusy(true);
    setFamilyStatus("Making the report…");
    try {
      const file = await makeReport();
      const text = `PauseLine flagged a ${risk}% scam-risk call to me${caller.trim() ? ` from ${caller.trim()}` : ""}. Report attached. Call me on my usual number. Do not send anyone money.`;
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "PauseLine scam report", text });
          return setFamilyStatus("Report sent.");
        } catch (err) {
          if ((err as Error).name === "AbortError") return setFamilyStatus("");
        }
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
      setFamilyStatus("Report saved to your downloads. Attach it in WhatsApp for your family.");
    } catch {
      setFamilyStatus("Could not make the report. Call your family instead.");
    } finally {
      setReportBusy(false);
    }
  }

  // Draw the PDF ahead of the tap: phone browsers only allow sharing right after a tap.
  useEffect(() => {
    if (verdict !== "SCAM") return;
    const t = setTimeout(() => void makeReport().catch(() => {}), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- makeReport reads this render's values
  }, [verdict, lines, caller]);

  // Owner's own call only (never the demo): the moment it is a scam, PauseLine phones the first family member once.
  // shortcut: one family member to save Vaani credit; loop over members when credit allows.
  useEffect(() => {
    if (verdict !== "SCAM" || phase !== "live" || !guard || !members.length || familyToldRef.current) return;
    familyToldRef.current = true;
    void callFamily({ familyId: members[0].id }, members[0].name);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- callFamily reads this render's values
  }, [verdict, phase, guard, members]);

  return (
    <main id="main" className="bg-beige text-ink">
      {alarm && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="alarm-title"
          aria-describedby="alarm-why"
          onKeyDown={(e) => e.key === "Escape" && setAlarmOff(true)}
          className="fixed inset-0 z-50 grid place-items-center bg-maroon px-6 text-cream"
        >
          <div className="max-w-2xl text-center">
            <p className="font-mono text-sm tracking-widest">{risk}% SCAM RISK</p>
            <h2 id="alarm-title" className="mt-3 text-6xl leading-none tracking-[-0.05em] sm:text-8xl">
              Hang up now.
            </h2>
            <p id="alarm-why" className="mt-6 text-2xl leading-snug">
              {tactics.some((t) => t.id === "credentials" || t.id === "remote")
                ? "Do not share any OTP. Do not install any app they name."
                : (tactics.find((t) => t.id === "isolation") ?? tactics[0])?.fact}
            </p>
            <div className="mt-10 flex flex-col items-center gap-4">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setAlarmOff(true);
                  endCall("You hung up. Well done. Call 1930 if any money was sent.");
                }}
                className="sq sq-white min-h-14 px-10 text-xl"
              >
                I’ve hung up
              </button>
              <button type="button" disabled={reportBusy} onClick={() => void shareReport()} className="sq min-h-14 border-2 border-cream px-8 text-xl text-cream">
                📄 Send the call report to family
              </button>
              <p role="status" className="text-lg">{familyStatus}</p>
              <button type="button" onClick={() => setAlarmOff(true)} className="text-lg underline underline-offset-4">
                Not a scam, keep listening
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ---------- guardian: start + verdict ---------- */}
      <section id="guardian" aria-labelledby="guardian-title" className="mx-auto w-full max-w-7xl px-4 pt-20 pb-10 sm:px-8">
        <Tag>/Guardian/</Tag>
        <h2 id="guardian-title" className="mt-4 max-w-3xl sec-title leading-[1] tracking-[-0.05em]">
          Add PauseLine to the call. <span className="text-taupe">It stops the scam live.</span>
        </h2>

        <div className="mt-10 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          <div className="flex min-w-0 flex-col gap-6">
            <div className="border border-chip-line bg-paper p-6">
              <p className="font-mono text-sm text-muted">01 · Normal phone call</p>
              <p className="mt-3 text-xl font-medium">Type your number in the box at the top. PauseLine calls you.</p>
              <a href="#hero-phone" className={`${btn} sq-maroon mt-4 w-full sm:w-auto`}>
                <Asterisk size="1em" /> Enter my number
              </a>
              <ol className="mt-5 grid gap-2 font-mono text-sm text-muted sm:grid-cols-3">
                <li>01 Enter your number</li>
                <li>02 Answer PauseLine</li>
                <li>03 Tap Merge / Add call</li>
              </ol>
            </div>

            <div className="border border-chip-line bg-paper p-6">
              <p className="font-mono text-sm text-muted">02 · WhatsApp or video call</p>
              <p className="mt-3 text-xl font-medium">Those can’t be merged.</p>
              <p className="mt-1 text-lg text-muted">Put the call on speaker, then tap below. PauseLine listens through this device and warns you out loud.</p>
              <button type="button" onClick={startWeb} disabled={busy} className={`${btn} sq-white mt-4 w-full border border-ink sm:w-auto`}>
                🎙️ Listen on this device
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={startDemo} disabled={busy} className={`${btn} sq-white border border-ink`}>
                ▶ Watch it stop a scam
              </button>
              {busy && (
                <button type="button" onClick={() => endCall("You ended the call.")} className={`${btn} bg-ink text-cream`}>
                  End
                </button>
              )}
            </div>
            <p role="status" aria-live="polite" className={`text-lg ${status.error ? "font-medium text-maroon" : "text-muted"}`}>
              {status.text}
            </p>
          </div>

          {/* ---------- verdict card ---------- */}
          <div className="min-w-0 bg-card p-7 text-card-ink shadow-[0_1.6rem_3rem_rgba(40,15,10,0.22)]" aria-labelledby="risk-title">
            <div className="flex items-center justify-between">
              <h3 id="risk-title" className="text-xl font-medium">Scam risk</h3>
              {phase === "live" ? (
                <span className="flex items-center gap-2 bg-maroon px-3 py-1 font-mono text-sm">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-orange" aria-hidden="true" /> LIVE
                </span>
              ) : (
                <span className="bg-cream px-3 py-1 font-mono text-sm text-ink">{phase === "ended" ? "ENDED" : "READY"}</span>
              )}
            </div>
            <p className="mt-4 text-8xl tracking-[-0.06em] tabular-nums">
              {risk}
              <span className="text-5xl text-card-muted">%</span>
            </p>
            <div role="meter" aria-label="Scam risk" aria-valuemin={0} aria-valuemax={100} aria-valuenow={risk} className="mt-4 h-3 bg-[#4a2826]">
              <motion.div className={`h-full ${v.bar}`} initial={false} animate={{ width: `${risk}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
            </div>
            <motion.p key={verdict} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} aria-live="assertive" className={`mt-6 px-4 py-3 text-2xl font-medium ${v.tone}`}>
              {verdict === "LOW" && phase === "idle" ? "Waiting for a call" : v.text}
            </motion.p>
            {server?.scamType && server.scamType !== "Unclear" && <p className="mt-3 font-mono text-base text-card-muted">{server.scamType}</p>}
            {verdict === "SCAM" && <p className="mt-4 border-l-4 border-orange bg-[#2a1515] p-4 text-xl leading-snug">{EXIT_LINE}</p>}
            <p className="mt-6 font-mono text-sm text-card-muted">
              {server?.source === "rules+gemini" ? "Instant checks + Gemini analyst" : "Instant checks"} · saved only on this phone
            </p>
          </div>
        </div>
      </section>

      {/* ---------- live board ---------- */}
      <section id="board" aria-label="Live call analysis" className="mx-auto grid w-full max-w-7xl scroll-mt-4 gap-6 px-4 pb-24 sm:px-8 lg:grid-cols-2">
        <Panel tag="/Live conversation/" className="lg:row-span-2">
          {lines.length === 0 ? (
            <p className="text-lg text-muted">The call appears here word by word.</p>
          ) : (
            <ol ref={transcriptRef} aria-live="polite" aria-label="Live transcript" className="flex max-h-[30rem] flex-col gap-3 overflow-y-auto pr-1">
              <AnimatePresence initial={false}>
                {lines.map((l) => (
                  <motion.li
                    key={l.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`px-4 py-3 text-lg leading-snug ${
                      l.speaker === "agent" ? "ml-8 bg-card text-card-ink" : l.speaker === "scammer" ? "mr-8 border border-maroon/40 bg-[#f1e2dc]" : "mr-8 bg-chip"
                    }`}
                  >
                    <span className="block font-mono text-xs uppercase tracking-widest opacity-70">{who(l.speaker)}</span>
                    {l.text}
                  </motion.li>
                ))}
              </AnimatePresence>
            </ol>
          )}
        </Panel>

        <Panel tag="/Scam tactics detected/">
          <p className="font-mono text-sm text-muted">Scam script · {local.stages.length}/5 stages</p>
          <ol aria-label="Scam script stages" className="mt-2 mb-4 grid grid-cols-5 gap-1">
            {STAGES.map((s, i) => {
              const on = local.stages.includes(s.id);
              return (
                <li
                  key={s.id}
                  className={`px-1 py-2 text-center font-mono text-[0.6rem] uppercase leading-tight tracking-wider sm:text-[0.68rem] ${on ? "bg-maroon text-cream" : "bg-chip text-muted"}`}
                >
                  {i + 1}. {s.label}
                  <span className="sr-only">{on ? " (seen)" : " (not yet)"}</span>
                </li>
              );
            })}
          </ol>
          {tactics.length === 0 ? (
            <p className="text-lg text-muted">None yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {tactics.map((t, i) => (
                <li key={t.id} className="grid grid-cols-[auto_1fr] gap-x-4 border-t border-chip-line pt-3">
                  <span className="font-mono text-sm text-muted">{String(i + 1).padStart(2, "0")}</span>
                  <div>
                    <strong className="text-lg font-medium">{t.label}</strong>
                    <p className="text-base text-muted">{t.fact}</p>
                    <q className="mt-1 block font-mono text-sm text-maroon">{t.evidence}</q>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel tag="/Evidence from the call/">
          {evidence.length === 0 && !server?.claimedIdentity ? (
            <p className="text-lg text-muted">Numbers, UPI IDs and names the caller gives appear here.</p>
          ) : (
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-lg">
              {server?.claimedIdentity && (
                <>
                  <dt className="font-mono text-sm text-muted">Claimed to be</dt>
                  <dd>{server.claimedIdentity}</dd>
                </>
              )}
              {evidence.map(([k, vals]) => (
                <div key={k} className="contents">
                  <dt className="font-mono text-sm text-muted">{k}</dt>
                  <dd className="break-all font-mono">{vals.join(", ")}</dd>
                </div>
              ))}
            </dl>
          )}
        </Panel>

        <Panel tag="/Family alert/" id="family">
          <p className="text-xl font-medium">Your family hears it first.</p>
          <p className="mt-1 text-lg text-muted">
            {members.length > 0
              ? `The moment PauseLine is sure it is a scam, it phones ${members[0].name} and explains what is happening. Scammers win by keeping you alone.`
              : "Scammers win by keeping you isolated. PauseLine can phone a family member for you right now."}
          </p>
          {members.length > 0 ? (
            <>
              <ul className="mt-4 border-t border-chip-line" aria-label="Your family">
                {members.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-4 border-b border-chip-line py-3">
                    <span>
                      <span className="block text-xl font-medium">{m.name}</span>
                      <span className="font-mono text-sm text-muted">+91 ••••• •{m.last4}</span>
                    </span>
                    {guard ? (
                      <button type="button" disabled={familyBusy} onClick={() => void callFamily({ familyId: m.id }, m.name)} className="sq sq-maroon min-h-11 gap-2 px-5 text-base">
                        📞 Alert now
                      </button>
                    ) : (
                      <span className="font-mono text-sm text-muted">{m.id === members[0].id ? "Phoned first" : "On the list"}</span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-2 font-mono text-sm text-muted">
                Your Vaani-verified contacts.{" "}
                <a href="https://platform.vaani.dev/design/telephony" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-maroon">
                  Add one on Vaani ↗
                </a>
              </p>
            </>
          ) : (
            <form onSubmit={alertFamily} noValidate className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field id="family-name" name="familyName" label="Family member’s name" placeholder="e.g. Priya" />
              <Field id="family-phone" name="phone" label="Their mobile number" placeholder="10-digit number" type="tel" inputMode="numeric" />
              <button type="submit" disabled={familyBusy} className={`${btn} sq-maroon sm:col-span-2`}>
                📞 Call my family now
              </button>
            </form>
          )}
          <div className="mt-5 border-t border-chip-line pt-4">
            <label htmlFor="caller-number" className="block text-lg font-medium">
              Number that called you <span className="text-muted">(optional, goes in the report)</span>
            </label>
            <input
              id="caller-number"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              maxLength={20}
              value={caller}
              onChange={(e) => setCaller(e.target.value)}
              placeholder="+91 98765 43210"
              className={`${input} mt-2`}
            />
            <button type="button" disabled={reportBusy || lines.length === 0} onClick={() => void shareReport()} className={`${btn} sq-maroon mt-3 w-full`}>
              📄 Send the call report to family (PDF)
            </button>
          </div>
          <p role="status" aria-live="polite" className="mt-2 text-lg">{familyStatus}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <a href="tel:1930" className={`${btn} sq-white border border-ink`}>Call 1930 (money lost)</a>
            <a href="tel:112" className={`${btn} sq-white border border-ink`}>Call 112</a>
          </div>
        </Panel>

        <Panel tag="/Ready-made complaint/" className="lg:col-span-2">
          <textarea
            readOnly
            rows={6}
            aria-label="Complaint draft"
            value={server?.complaintDraft || "The complaint appears here after the call is analysed."}
            className="w-full border border-chip-line bg-beige p-4 text-lg"
          />
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={copyComplaint} disabled={!server?.complaintDraft} className={`${btn} sq-maroon`}>
              Copy complaint
            </button>
            <a href="https://sancharsaathi.gov.in/sfc/" target="_blank" rel="noopener noreferrer" className={`${btn} sq-white border border-ink`}>
              Report on Chakshu ↗
            </a>
            <a href="https://cybercrime.gov.in/" target="_blank" rel="noopener noreferrer" className={`${btn} sq-white border border-ink`}>
              cybercrime.gov.in ↗
            </a>
          </div>
          {server?.nextSteps?.length ? (
            <ol className="mt-5 grid gap-2 text-lg">
              {server.nextSteps.map((s, i) => (
                <li key={s} className="flex gap-3">
                  <span className="font-mono text-sm text-muted">{String(i + 1).padStart(2, "0")}</span>
                  {s}
                </li>
              ))}
            </ol>
          ) : null}
        </Panel>

        <Panel tag="/Call history/" id="history" className="lg:col-span-2">
          {history.length === 0 ? (
            <p className="text-lg text-muted">Every call PauseLine protects is listed here, saved only on this phone.</p>
          ) : (
            <ol className="grid gap-3" aria-label="Past calls">
              {history.map((c) => {
                const cv = verdictFor(c.risk);
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-chip-line pt-3">
                    {c.lines.length ? (
                      <span className={`min-w-44 shrink-0 px-3 py-1 text-center font-mono text-sm ${VERDICT_UI[cv].tone}`}>
                        {cv === "LOW" ? "LOW RISK" : cv} · {c.risk}%
                      </span>
                    ) : (
                      <span className="min-w-44 shrink-0 border border-dashed border-taupe px-3 py-1 text-center font-mono text-sm text-muted">NOT CONNECTED</span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-lg font-medium">
                        {c.caller || "Caller number not typed"} <span className="font-mono text-sm text-muted">· {when(c.id)} · {c.callId ? `call …${c.callId.slice(-8)}` : "on this device"} · {c.lines.length} {c.lines.length === 1 ? "line" : "lines"}</span>
                      </p>
                      <p className="text-muted">{c.lines.length ? c.tactics.slice(0, 3).join(", ") || "No scam signs" : c.outcome || "No words heard"}</p>
                    </div>
                    {c.id === callKey && phase === "live" && <span className="font-mono text-sm text-maroon">Live now</span>}
                    {c.lines.length > 0 && (
                      <a href={`/call/${c.id}`} target="_blank" rel="noopener noreferrer" className="sq sq-white min-h-11 border border-ink px-4 py-2">
                        Open report ↗
                      </a>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>
      </section>
    </main>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 font-mono text-sm text-muted">
      <Asterisk size="0.9em" /> {children}
    </span>
  );
}

function Panel({ tag, id, className = "", children }: { tag: string; id?: string; className?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-label={tag.replaceAll("/", "")} className={`min-w-0 scroll-mt-4 border border-chip-line bg-paper p-6 ${className}`}>
      <div className="mb-5">
        <Tag>{tag}</Tag>
      </div>
      {children}
    </section>
  );
}

function Field({ id, label, ...rest }: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-mono text-sm text-muted">
        {label}
      </label>
      <input id={id} maxLength={40} className={input} {...rest} />
    </div>
  );
}
