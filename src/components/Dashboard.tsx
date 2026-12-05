"use client";

/**
 * PauseLine dashboard: runs a live call (guardian merge, phone helpline or browser voice),
 * streams captions, scores them instantly with the shared rule engine and every few
 * seconds with Gemini, and shows the safest (highest-risk) view.
 */
import { useEffect, useMemo, useRef, useState, type SubmitEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { analyzeText, verdictFor, type TacticHit, type Verdict } from "@/lib/rules";
import type { Analysis } from "@/lib/api";

type Speaker = "agent" | "user" | "scammer";
type Line = { id: number; speaker: Speaker; text: string };
type Phase = "idle" | "connecting" | "live" | "ended";
type Mode = "guardian" | "helpline" | "web" | "demo";

const ANALYZE_EVERY_MS = 8000;
const PHONE_RE = /^(\+?91)?0?[6-9]\d{9}$/;
const EXIT_LINE = "Say: “I will visit my nearest police station in person. Goodbye.” Then hang up. You are not under arrest.";

/** A guardian-mode digital-arrest call, scripted for demos (same flow as a real merged call). */
const DEMO: [Speaker, string][] = [
  ["scammer", "This is Inspector Vikram Singh from CBI Mumbai crime branch. A FedEx parcel in your name was seized with drugs."],
  ["user", "Oh god. What should I do, sir?"],
  ["agent", "This call is now monitored by PauseLine scam protection. Please state your full name, badge number and police station."],
  ["scammer", "Your Aadhaar is linked to money laundering. There is an arrest warrant. Do not tell anyone, not even your son, and do not disconnect the video call."],
  ["scammer", "Transfer your savings to the RBI verification account within two hours. UPI ID cbi.verify@okaxis. My number is 98765 43210."],
  ["agent", "This is a digital arrest scam. You are not under arrest. Hang up now and do not send any money."],
  ["user", "Okay. I am hanging up."],
  ["agent", "You are safe. Do not call that number back. Report it on Sanchar Saathi Chakshu."],
];

const VERDICT_UI: Record<Verdict, { text: string; tone: string; bar: string }> = {
  SCAM: { text: "SCAM. Hang up now.", tone: "bg-red-600 text-white", bar: "bg-red-600" },
  SUSPICIOUS: { text: "Suspicious. Do not pay or share anything.", tone: "bg-amber-400 text-amber-950", bar: "bg-amber-500" },
  LOW: { text: "Listening for scam signs", tone: "bg-emerald-100 text-emerald-900", bar: "bg-emerald-500" },
};

const btn =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 py-3 text-lg font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-50";
const input =
  "min-h-12 w-full rounded-xl border-2 border-slate-300 bg-white px-4 text-lg text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-4 focus:ring-sky-200";

export default function Dashboard() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setMode] = useState<Mode | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [server, setServer] = useState<Analysis | null>(null);
  const [status, setStatus] = useState({ text: "Ready.", error: false });
  const [familyStatus, setFamilyStatus] = useState("");
  const [familyBusy, setFamilyBusy] = useState(false);

  // Mutable call resources live in refs so event callbacks never read stale state.
  const phaseRef = useRef<Phase>("idle");
  const linesRef = useRef<Line[]>([]);
  const cleanupRef = useRef<(() => void)[]>([]);
  const an = useRef({ analyzing: false, dirty: false, lastAt: 0, timer: 0 as ReturnType<typeof setTimeout> | 0, seq: 0 });
  const transcriptRef = useRef<HTMLOListElement>(null);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };
  const say = (text: string, error = false) => setStatus({ text, error });
  const busy = phase === "connecting" || phase === "live";

  // ---------- analysis ----------
  const local = useMemo(() => analyzeText(lines.filter((l) => l.speaker !== "agent").map((l) => l.text).join("\n")), [lines]);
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

  function resetBoard(m: Mode) {
    stopResources();
    an.current.seq += 1;
    clearTimeout(an.current.timer);
    an.current.dirty = false;
    linesRef.current = [];
    setLines([]);
    setServer(null);
    setMode(m);
  }

  function endCall(message: string) {
    if (phaseRef.current !== "connecting" && phaseRef.current !== "live") return;
    stopResources();
    go("ended");
    say(`${message} Final analysis below.`);
    scheduleAnalyze(true);
  }

  useEffect(() => stopResources, []);
  useEffect(() => {
    transcriptRef.current?.lastElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [lines]);

  async function startPhone(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (phaseRef.current === "connecting" || phaseRef.current === "live") return;
    const submitter = e.nativeEvent.submitter as HTMLButtonElement | null;
    const m: Mode = submitter?.value === "helpline" ? "helpline" : "guardian";
    const phone = String(new FormData(e.currentTarget).get("phone") ?? "").replace(/[\s()-]/g, "");
    if (!PHONE_RE.test(phone)) return say("Enter a valid 10-digit Indian mobile number.", true);
    resetBoard(m);
    go("connecting");
    say(m === "guardian" ? "PauseLine is calling you. Answer, then tap Merge (or Add call) to join it to your call." : "PauseLine is calling your phone…");
    try {
      const res = await fetch("/api/session/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, mode: m === "guardian" ? "guardian" : undefined }),
      });
      const s = await res.json();
      if (!res.ok) throw new Error(s.error || "Could not place the call");
      const es = new EventSource(`/api/session/phone/${encodeURIComponent(s.callId)}/captions`);
      const onEvent = (ev: MessageEvent) => {
        try {
          handleCaption(JSON.parse(ev.data));
        } catch {
          /* heartbeat */
        }
      };
      for (const name of ["transcript", "call_ended", "call_end", "message"]) es.addEventListener(name, onEvent);
      es.onerror = () => endCall("Call ended.");
      cleanupRef.current.push(() => es.close());
      go("live");
      say(m === "guardian" ? "Answer PauseLine's call and tap Merge. PauseLine will listen and warn you out loud." : "Your phone is ringing. Pick up and talk to PauseLine.");
    } catch (err) {
      go("idle");
      say(`Could not call: ${(err as Error).message}`, true);
    }
  }

  async function startWeb() {
    if (phaseRef.current === "connecting" || phaseRef.current === "live") return;
    resetBoard("web");
    go("connecting");
    say("Connecting you to PauseLine… allow the microphone when asked.");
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
      say("You are talking to PauseLine. Tell it who called you and what they said.");
    } catch (err) {
      stopResources();
      go("idle");
      say(`Could not connect: ${(err as Error).message}`, true);
    }
  }

  function startDemo() {
    if (phaseRef.current === "connecting" || phaseRef.current === "live") return;
    resetBoard("demo");
    go("live");
    say("Demo: PauseLine has been merged into a fake-CBI call.");
    let i = 0;
    const id = setInterval(() => {
      if (i >= DEMO.length) return endCall("Demo finished.");
      const [sp, text] = DEMO[i++];
      addLine(sp, text);
    }, 2300);
    cleanupRef.current.push(() => clearInterval(id));
  }

  async function alertFamily(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (familyBusy) return;
    const f = new FormData(e.currentTarget);
    const phone = String(f.get("phone") ?? "").replace(/[\s()-]/g, "");
    if (!PHONE_RE.test(phone)) return setFamilyStatus("Enter your family member's 10-digit mobile number.");
    setFamilyBusy(true);
    setFamilyStatus("Calling your family member…");
    try {
      const res = await fetch("/api/alert-family", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone,
          familyName: f.get("familyName"),
          callerName: f.get("callerName"),
          summary: server?.summary || "A caller claiming to be police or CBI is pressuring them for money and secrecy.",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Call failed");
      setFamilyStatus("PauseLine is calling them now. You are not alone.");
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
  const who = (s: Speaker) => (s === "agent" ? "PauseLine" : s === "scammer" ? "Caller" : mode === "guardian" ? "On the call" : "You");

  return (
    <main id="main" className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      {/* ---------- hero + actions ---------- */}
      <section aria-labelledby="hero-title" className="grid gap-8 py-8 lg:grid-cols-[1.15fr_1fr] lg:py-12">
        <div className="min-w-0">
          <p className="mb-3 inline-block rounded-full bg-red-100 px-3 py-1 text-base font-semibold text-red-800">Fake police, CBI or customs call?</p>
          <h1 id="hero-title" className="text-4xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-5xl">
            Add PauseLine to the call. <span className="text-sky-700">It stops the scam live.</span>
          </h1>
          <p className="mt-4 max-w-xl text-xl leading-relaxed text-slate-700">
            PauseLine phones you. You tap <strong>Merge</strong>. Our AI listens to the caller, tells you the truth out loud and calls your family, before any money moves.
          </p>

          <form onSubmit={startPhone} noValidate className="mt-6 rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-sm">
            <label htmlFor="phone" className="block text-lg font-semibold text-slate-900">
              Your mobile number
            </label>
            <div className="mt-2 flex items-center gap-2">
              <span aria-hidden="true" className="text-lg font-semibold text-slate-500">+91</span>
              <input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14} placeholder="10-digit number" required className={input} />
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="submit" value="guardian" disabled={busy} className={`${btn} bg-red-600 text-white hover:bg-red-700`}>
                🛡️ PauseLine, join my call
              </button>
              <button type="submit" value="helpline" disabled={busy} className={`${btn} border-2 border-slate-300 bg-white text-slate-900 hover:bg-slate-50`}>
                📞 Just call me to talk
              </button>
            </div>
            <ol className="mt-4 grid gap-1 text-base text-slate-600 sm:grid-cols-3">
              <li>1. Enter your number</li>
              <li>2. Answer PauseLine</li>
              <li>3. Tap Merge / Add call</li>
            </ol>
          </form>

          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={startWeb} disabled={busy} className={`${btn} bg-sky-700 text-white hover:bg-sky-800`}>
              🎙️ Talk in the browser
            </button>
            <button type="button" onClick={startDemo} disabled={busy} className={`${btn} border-2 border-sky-700 text-sky-800 hover:bg-sky-50`}>
              ▶ Watch it stop a scam
            </button>
            {busy && (
              <button type="button" onClick={() => endCall("You ended the call.")} className={`${btn} bg-slate-900 text-white`}>
                End
              </button>
            )}
          </div>
          <p role="status" aria-live="polite" className={`mt-3 text-lg ${status.error ? "font-semibold text-red-700" : "text-slate-600"}`}>
            {status.text}
          </p>
        </div>

        {/* ---------- verdict ---------- */}
        <div className="min-w-0 rounded-3xl border-2 border-slate-200 bg-white p-6 shadow-sm" aria-labelledby="risk-title">
          <div className="flex items-baseline justify-between">
            <h2 id="risk-title" className="text-xl font-bold text-slate-900">Scam risk</h2>
            {phase === "live" && (
              <span className="flex items-center gap-2 text-base font-semibold text-red-700">
                <span className="h-3 w-3 animate-pulse rounded-full bg-red-600" aria-hidden="true" /> Live
              </span>
            )}
          </div>
          <p className="mt-2 text-7xl font-black tabular-nums text-slate-900">
            {risk}
            <span className="text-4xl text-slate-400">%</span>
          </p>
          <div role="meter" aria-label="Scam risk" aria-valuemin={0} aria-valuemax={100} aria-valuenow={risk} className="mt-3 h-4 overflow-hidden rounded-full bg-slate-100">
            <motion.div className={`h-full ${v.bar}`} initial={false} animate={{ width: `${risk}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
          </div>
          <motion.p
            key={verdict}
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            aria-live="assertive"
            className={`mt-5 rounded-2xl px-4 py-3 text-2xl font-extrabold ${v.tone}`}
          >
            {verdict === "LOW" && phase === "idle" ? "Waiting for a call" : v.text}
          </motion.p>
          {server?.scamType && server.scamType !== "Unclear" && <p className="mt-3 text-lg text-slate-700">{server.scamType}</p>}
          {verdict === "SCAM" && <p className="mt-3 rounded-2xl border-2 border-red-200 bg-red-50 p-4 text-xl font-semibold text-red-900">{EXIT_LINE}</p>}
          <p className="mt-4 text-base text-slate-500">
            {server?.source === "rules+gemini" ? "Instant checks + Gemini analyst" : "Instant checks"} · nothing is stored
          </p>
        </div>
      </section>

      {/* ---------- live board ---------- */}
      <section aria-label="Live call analysis" className="grid gap-6 lg:grid-cols-2">
        <Panel title="Live conversation" className="lg:row-span-2">
          {lines.length === 0 ? (
            <p className="text-lg text-slate-500">The call appears here word by word.</p>
          ) : (
            <ol ref={transcriptRef} aria-live="polite" aria-label="Live transcript" className="flex max-h-[28rem] flex-col gap-3 overflow-y-auto pr-1">
              <AnimatePresence initial={false}>
                {lines.map((l) => (
                  <motion.li
                    key={l.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`rounded-2xl px-4 py-3 text-lg leading-snug ${
                      l.speaker === "agent" ? "ml-6 bg-sky-700 text-white" : l.speaker === "scammer" ? "mr-6 bg-red-50 text-red-950" : "mr-6 bg-slate-100 text-slate-900"
                    }`}
                  >
                    <span className="block text-sm font-bold uppercase tracking-wide opacity-80">{who(l.speaker)}</span>
                    {l.text}
                  </motion.li>
                ))}
              </AnimatePresence>
            </ol>
          )}
        </Panel>

        <Panel title="Scam tactics detected">
          {tactics.length === 0 ? (
            <p className="text-lg text-slate-500">None yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {tactics.map((t) => (
                <li key={t.id} className="rounded-2xl border-l-8 border-red-500 bg-red-50/60 p-4">
                  <strong className="text-lg text-slate-900">{t.label}</strong>
                  <p className="text-base text-slate-700">{t.fact}</p>
                  <q className="mt-1 block text-base italic text-slate-500">{t.evidence}</q>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Evidence from the call">
          {evidence.length === 0 && !server?.claimedIdentity ? (
            <p className="text-lg text-slate-500">Numbers, UPI IDs and names the caller gives appear here.</p>
          ) : (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-lg">
              {server?.claimedIdentity && (
                <>
                  <dt className="font-semibold text-slate-600">Claimed to be</dt>
                  <dd className="text-slate-900">{server.claimedIdentity}</dd>
                </>
              )}
              {evidence.map(([k, vals]) => (
                <div key={k} className="contents">
                  <dt className="font-semibold text-slate-600">{k}</dt>
                  <dd className="break-all font-mono text-slate-900">{vals.join(", ")}</dd>
                </div>
              ))}
            </dl>
          )}
        </Panel>

        <Panel title="Don’t stay alone with this">
          <p className="text-lg text-slate-600">Scammers win by keeping you isolated. PauseLine can phone a family member for you right now.</p>
          <form onSubmit={alertFamily} noValidate className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field id="caller-name" name="callerName" label="Your name" placeholder="e.g. Ramesh" autoComplete="name" />
            <Field id="family-name" name="familyName" label="Family member’s name" placeholder="e.g. Priya" />
            <div className="sm:col-span-2">
              <Field id="family-phone" name="phone" label="Their mobile number" placeholder="10-digit number" type="tel" inputMode="numeric" />
            </div>
            <button type="submit" disabled={familyBusy} className={`${btn} bg-emerald-700 text-white hover:bg-emerald-800 sm:col-span-2`}>
              📞 Call my family now
            </button>
          </form>
          <p role="status" aria-live="polite" className="mt-2 text-lg text-slate-700">{familyStatus}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <a href="tel:1930" className={`${btn} border-2 border-slate-300 text-slate-900`}>Call 1930 (money lost)</a>
            <a href="tel:112" className={`${btn} border-2 border-slate-300 text-slate-900`}>Call 112</a>
          </div>
        </Panel>

        <Panel title="Ready-made complaint" className="lg:col-span-2">
          <textarea
            readOnly
            rows={6}
            aria-label="Complaint draft"
            value={server?.complaintDraft || "The complaint appears here after the call is analysed."}
            className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 p-4 text-lg text-slate-900"
          />
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={copyComplaint} disabled={!server?.complaintDraft} className={`${btn} bg-slate-900 text-white`}>
              Copy complaint
            </button>
            <a href="https://sancharsaathi.gov.in/sfc/" target="_blank" rel="noopener noreferrer" className={`${btn} border-2 border-slate-300 text-slate-900`}>
              Report on Chakshu
            </a>
            <a href="https://cybercrime.gov.in/" target="_blank" rel="noopener noreferrer" className={`${btn} border-2 border-slate-300 text-slate-900`}>
              cybercrime.gov.in
            </a>
          </div>
          {server?.nextSteps?.length ? (
            <ul className="mt-4 list-disc pl-6 text-lg text-slate-800">
              {server.nextSteps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          ) : null}
        </Panel>
      </section>
    </main>
  );
}

function Panel({ title, className = "", children }: { title: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`min-w-0 rounded-3xl border-2 border-slate-200 bg-white p-6 shadow-sm ${className}`}>
      <h2 className="mb-4 text-xl font-bold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function Field({ id, label, ...rest }: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-base font-semibold text-slate-700">
        {label}
      </label>
      <input id={id} maxLength={40} className={input} {...rest} />
    </div>
  );
}
