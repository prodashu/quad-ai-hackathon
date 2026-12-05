"use client";

/** One saved call as a visual report: hand-drawn gauge, scam-script path, tactic notes, marked-up transcript. Reads this device only. */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Logo from "./Logo";
import Asterisk from "./Asterisk";
import { analyzeText, scoredText, verdictFor, STAGES, type TacticHit } from "@/lib/rules";
import { readCalls, tacticFor, when, who, type SavedCall } from "@/lib/calls";
import { reportPdf } from "@/lib/report";

const CREAM = "#efe6d8";
const ORANGE = "#f26a2c";
const MAROON = "#7b3237";
const INK = "#1b1613";
const TAUPE = "#8f8279";
const line = { fill: "none", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const HEADLINE = { SCAM: "Scam call", SUSPICIOUS: "Suspicious call", LOW: "No scam signs" } as const;

function Tag({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 font-mono text-sm ${dark ? "text-card-muted" : "text-muted"}`}>
      <Asterisk size="0.9em" /> {children}
    </span>
  );
}

/** Semicircle meter drawn with the wobble filter; the needle points at the risk. */
function Gauge({ risk }: { risk: number }) {
  const at = (p: number, r: number) => {
    const a = Math.PI * (1 - p / 100);
    return [150 + r * Math.cos(a), 160 - r * Math.sin(a)].map((n) => n.toFixed(1)).join(" ");
  };
  return (
    <svg viewBox="0 0 300 200" className="w-full max-w-sm" role="img" aria-label={`Scam risk ${risk} out of 100`}>
      <g filter="url(#sketch)">
        <path d="M40 160 A110 110 0 0 1 260 160" {...line} stroke={`${CREAM}44`} strokeWidth={14} />
        {risk > 0 && <path d={`M40 160 A110 110 0 0 1 ${at(risk, 110)}`} {...line} stroke={risk >= 70 ? ORANGE : "#b98a55"} strokeWidth={14} />}
        <path d={`M150 160 L${at(risk, 84)}`} {...line} stroke={CREAM} strokeWidth={4} />
        <circle cx="150" cy="160" r="8" fill={CREAM} />
        {[0, 25, 50, 75, 100].map((p) => (
          <path key={p} d={`M${at(p, 126)} L${at(p, 136)}`} {...line} stroke={`${CREAM}88`} strokeWidth={2} />
        ))}
      </g>
      <text x="22" y="190" fill={`${CREAM}aa`} fontSize="22" className="font-hand">
        safe
      </text>
      <text x="238" y="190" fill={ORANGE} fontSize="22" className="font-hand">
        scam!
      </text>
      <text x="150" y="128" fill={CREAM} fontSize="44" textAnchor="middle" className="font-hand">
        {risk}%
      </text>
    </svg>
  );
}

/** The 5-step digital-arrest script as a wavy hand-drawn path; reached steps are filled and ticked. */
function ScriptPath({ hit }: { hit: Set<string> }) {
  const x = (i: number) => 100 + i * 200;
  const d = `M${x(0)} 60 ` + [0, 1, 2, 3].map((i) => `Q${x(i) + 100} ${i % 2 ? 100 : 20} ${x(i + 1)} 60`).join(" ");
  return (
    <div>
      <svg viewBox="0 0 1000 120" className="w-full" aria-hidden="true">
        <g filter="url(#sketch)">
          <path d={d} {...line} stroke={TAUPE} strokeDasharray="2 10" />
          {STAGES.map((s, i) =>
            hit.has(s.id) ? (
              <g key={s.id}>
                <circle cx={x(i)} cy="60" r="30" fill={MAROON} stroke={INK} strokeWidth={3} />
                <path d={`M${x(i) - 13} 60 l9 10 l18 -22`} {...line} stroke={CREAM} strokeWidth={5} />
              </g>
            ) : (
              <circle key={s.id} cx={x(i)} cy="60" r="30" fill="#efebdf" stroke={TAUPE} strokeWidth={3} strokeDasharray="6 7" />
            ),
          )}
        </g>
      </svg>
      <ol className="grid grid-cols-5 text-center">
        {STAGES.map((s, i) => (
          <li key={s.id} className={`px-0.5 font-mono text-[10px] leading-tight uppercase sm:text-sm sm:tracking-wide ${hit.has(s.id) ? "text-maroon" : "text-dim"}`}>
            <span className="block sm:inline">{i + 1}.</span> {s.label}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Three small doodles for what PauseLine did on the call. */
const DID = [
  { id: "joined", title: "Joined the call", art: <path d="M34 14h32a6 6 0 0 1 6 6v60a6 6 0 0 1-6 6H34a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6zM44 24h12M50 74h0" /> },
  { id: "warned", title: "Warned out loud", art: <path d="M18 22h64v42H46l-16 14V64H18zM50 32v16M50 56v1" /> },
  { id: "family", title: "Phoned family", art: <path d="M50 84C18 60 16 30 36 26c8-2 12 4 14 10 2-6 6-12 14-10 20 4 18 34-14 58z" /> },
] as const;

export default function CallReport({ id }: { id: number }) {
  const [call, setCall] = useState<SavedCall | null>(null);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    const load = () => {
      setCall(readCalls().find((c) => c.id === id) ?? null);
      setReady(true);
    };
    load();
  }, [id]);

  const view = useMemo(() => {
    if (!call) return null;
    const local = analyzeText(scoredText(call.lines.map((l) => `${l.speaker}: ${l.text}`)));
    const byId = new Map<string, TacticHit>(local.tactics.map((t) => [t.id, t]));
    for (const t of call.server?.tactics ?? []) if (!byId.has(t.id)) byId.set(t.id, t);
    const tactics = [...byId.values()];
    const risk = Math.max(call.risk ?? 0, local.risk, call.server?.risk ?? 0);
    const agent = call.lines.filter((l) => l.speaker === "agent").map((l) => l.text.toLowerCase());
    const did = { joined: agent.length > 0, warned: agent.some((t) => t.includes("scam")), family: Boolean(call.told) };
    const ind = call.server?.indicators;
    const evidence = Object.entries({
      "Phone numbers": [...new Set([...local.indicators.phones, ...(ind?.phones ?? [])])],
      "UPI IDs": [...new Set([...local.indicators.upiIds, ...(ind?.upiIds ?? [])])],
      "Bank accounts": [...new Set([...local.indicators.accounts, ...(ind?.accounts ?? [])])],
      "Apps or links": ind?.appsOrLinks ?? [],
    }).filter(([, v]) => v.length);
    return { local, tactics, risk, verdict: verdictFor(risk), did, evidence };
  }, [call]);

  async function download() {
    if (!call || !view) return;
    try {
      const blob = await reportPdf({
        risk: view.risk,
        verdictText: HEADLINE[view.verdict],
        caller: call.caller,
        stages: view.local.stages,
        tactics: view.tactics,
        evidence: view.evidence,
        lines: call.lines.map((l) => ({ who: who(l.speaker), speaker: l.speaker, text: l.text })),
        at: new Date(call.id),
      });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `PauseLine-call-report-${new Date(call.id).toISOString().slice(0, 16).replace(/[:T]/g, "-")}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setNote("Report saved to your downloads.");
    } catch (err) {
      setNote(`Could not make the PDF: ${(err as Error).message}`);
    }
  }

  async function copyComplaint() {
    try {
      await navigator.clipboard.writeText(call?.server?.complaintDraft ?? "");
      setNote("Complaint copied. Paste it on cybercrime.gov.in.");
    } catch {
      setNote("Could not copy. Select the text and copy it by hand.");
    }
  }

  const back = (
    <Link href="/#history" className="font-mono text-sm text-card-muted underline">
      ← Back to call history
    </Link>
  );

  if (!ready) return <main className="min-h-screen bg-oxblood" />;
  if (!call || !view)
    return (
      <main className="flex min-h-screen flex-col items-start justify-center gap-6 bg-oxblood px-6 text-cream sm:px-16">
        <Tag dark>/Call report/</Tag>
        <h1 className="sec-title max-w-3xl leading-[1] tracking-[-0.05em]">This call is not saved on this device.</h1>
        <p className="max-w-xl text-lg text-card-muted">Call reports stay only on the phone or computer that followed the call. Open it there.</p>
        {back}
      </main>
    );

  const { tactics, risk, verdict, did, evidence } = view;
  const hit = new Set<string>(view.local.stages);
  const rot = ["-rotate-1", "rotate-1", "-rotate-[0.5deg]", "rotate-[0.6deg]"];

  return (
    <main className="min-h-screen bg-beige text-ink">
      {/* Wobble filter: makes clean SVG strokes look hand-drawn. */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <filter id="sketch">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" />
          <feDisplacementMap in="SourceGraphic" scale="3.5" />
        </filter>
      </svg>

      <header className="bg-oxblood text-cream">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-8">
          <Link href="/" className="inline-flex items-center gap-2 text-lg font-medium">
            <Logo size="1.6rem" /> pauseline.
          </Link>
          {back}
        </div>
        <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-4 pt-6 pb-14 sm:px-8 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <Tag dark>/Call report/</Tag>
            <h1 className={`sec-title mt-4 leading-[1] tracking-[-0.05em] ${verdict === "SCAM" ? "text-orange" : ""}`}>{HEADLINE[verdict]}</h1>
            <p className="mt-4 font-mono text-sm text-card-muted">
              {when(call.id)} · {call.caller || "caller number not typed"} · {call.callId ? `call …${call.callId.slice(-8)}` : "on this device"} · {call.lines.length} {call.lines.length === 1 ? "line" : "lines"}
            </p>
            <p className="mt-6 max-w-xl text-xl leading-snug">
              {call.server?.summary ||
                (verdict === "SCAM"
                  ? "This call followed the digital-arrest script. No real officer arrests anyone on a phone or video call."
                  : verdict === "SUSPICIOUS"
                    ? "Some scam signs came up. Do not pay or share anything until you check with someone you trust."
                    : "PauseLine heard nothing that matches a scam script.")}
            </p>
          </div>
          <div className="flex justify-center lg:justify-end">
            <Gauge risk={risk} />
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl gap-16 px-4 py-16 sm:px-8">
        <section aria-labelledby="path-title">
          <Tag>/The scam script/</Tag>
          <h2 id="path-title" className="mt-3 text-3xl font-medium tracking-tight">
            How far they got: {hit.size} of {STAGES.length} steps
          </h2>
          <div className="mt-6 border border-chip-line bg-paper p-4 sm:p-8">
            <ScriptPath hit={hit} />
          </div>
        </section>

        {tactics.length > 0 && (
          <section aria-labelledby="tactics-title">
            <Tag>/Tricks they used/</Tag>
            <h2 id="tactics-title" className="mt-3 text-3xl font-medium tracking-tight">
              {tactics.length} {tactics.length === 1 ? "trick" : "tricks"}, and the truth about each
            </h2>
            <ul className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
              {tactics.map((t, i) => (
                <li key={t.id} className={`relative bg-paper p-6 pt-8 shadow-[0_10px_24px_-14px_rgba(27,22,19,0.45)] ${rot[i % rot.length]}`}>
                  <span className="absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 -rotate-2 bg-pulse/45" aria-hidden="true" />
                  <p className="font-hand text-4xl text-orange">{String(i + 1).padStart(2, "0")}</p>
                  <h3 className="mt-1 text-xl font-medium">{t.label}</h3>
                  {t.evidence && (
                    <p className="relative mt-3 inline-block font-hand text-2xl text-maroon">
                      “{t.evidence}”
                      <svg viewBox="0 0 200 12" preserveAspectRatio="none" className="absolute -bottom-1 left-0 h-3 w-full" aria-hidden="true">
                        <path d="M2 8 Q50 2 100 7 T198 5" filter="url(#sketch)" {...line} stroke={ORANGE} />
                      </svg>
                    </p>
                  )}
                  <p className="mt-4 text-muted">
                    <span className="font-mono text-xs tracking-wide text-ink uppercase">The truth · </span>
                    {t.fact}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="did-title">
          <Tag>/What PauseLine did/</Tag>
          <h2 id="did-title" className="mt-3 text-3xl font-medium tracking-tight">
            On your side, during the call
          </h2>
          <ol className="mt-8 grid gap-6 sm:grid-cols-3">
            {DID.map((d) => {
              const ok = did[d.id];
              return (
                <li key={d.id} className={`flex items-center gap-4 border p-5 ${ok ? "border-maroon bg-paper" : "border-dashed border-chip-line"}`}>
                  <svg viewBox="0 0 100 100" className="size-20 shrink-0" aria-hidden="true">
                    <g filter="url(#sketch)" {...line} stroke={ok ? MAROON : TAUPE} strokeDasharray={ok ? undefined : "5 7"}>
                      {d.art}
                      {ok && <path d="M62 70l9 10 20-26" stroke={ORANGE} strokeWidth={5} />}
                    </g>
                  </svg>
                  <div>
                    <p className="text-lg font-medium">{d.title}</p>
                    <p className="font-hand text-xl text-muted">{ok ? "done" : "not on this call"}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        <section aria-labelledby="talk-title">
          <Tag>/The conversation/</Tag>
          <h2 id="talk-title" className="mt-3 text-3xl font-medium tracking-tight">
            Every word, with the tricks marked
          </h2>
          <ol className="mt-8 grid gap-3 border border-chip-line bg-paper p-4 sm:p-8">
            {call.lines.map((l, i) => {
              const t = l.speaker === "agent" ? undefined : tacticFor(l.text, tactics);
              return (
                <li key={i} className={`flex flex-col gap-1 ${l.speaker === "agent" ? "items-end" : "items-start"}`}>
                  <span className="font-mono text-xs tracking-wide text-muted uppercase">{who(l.speaker)}</span>
                  <p
                    className={`max-w-[85%] px-4 py-3 text-lg leading-snug ${
                      l.speaker === "agent" ? "bg-card text-card-ink" : t ? "border border-maroon/40 bg-[#f1e2dc]" : "bg-chip"
                    }`}
                  >
                    {t ? <mark className="bg-transparent bg-[linear-gradient(transparent_55%,#f26a2c55_55%)] text-inherit">{l.text}</mark> : l.text}
                  </p>
                  {t && <span className="font-hand text-xl text-orange">↑ {t.label.toLowerCase()}</span>}
                </li>
              );
            })}
          </ol>
        </section>

        {evidence.length > 0 && (
          <section aria-labelledby="ev-title">
            <Tag>/Evidence/</Tag>
            <h2 id="ev-title" className="mt-3 text-3xl font-medium tracking-tight">
              What to give the police
            </h2>
            <div className="mt-8 flex flex-wrap gap-4">
              {evidence.flatMap(([k, vals]) =>
                vals.map((v) => (
                  <p key={k + v} className="relative border-2 border-dashed border-ink bg-paper py-3 pr-5 pl-9">
                    <span className="absolute top-1/2 left-3 size-3 -translate-y-1/2 rounded-full border-2 border-ink" aria-hidden="true" />
                    <span className="block font-hand text-lg text-muted">{k}</span>
                    <span className="font-mono text-lg">{v}</span>
                  </p>
                )),
              )}
            </div>
          </section>
        )}

        <section aria-labelledby="next-title" className="bg-oxblood p-6 text-cream sm:p-10">
          <Tag dark>/Next/</Tag>
          <h2 id="next-title" className="mt-3 text-3xl font-medium tracking-tight">
            Keep this report. Report the caller.
          </h2>
          {call.server?.complaintDraft && <p className="mt-6 max-w-3xl border-l-4 border-orange bg-card p-4 text-lg whitespace-pre-line text-card-ink">{call.server.complaintDraft}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={download} className="sq sq-maroon min-h-13 px-6 py-3 text-lg">
              Download PDF report
            </button>
            {call.server?.complaintDraft && (
              <button type="button" onClick={copyComplaint} className="sq sq-white min-h-13 px-6 py-3 text-lg">
                Copy complaint
              </button>
            )}
            <a href="https://cybercrime.gov.in/" target="_blank" rel="noopener noreferrer" className="sq sq-white min-h-13 px-6 py-3 text-lg">
              cybercrime.gov.in ↗
            </a>
            <a href="https://sancharsaathi.gov.in/sfc/" target="_blank" rel="noopener noreferrer" className="sq sq-white min-h-13 px-6 py-3 text-lg">
              Report on Chakshu ↗
            </a>
            <a href="tel:1930" className="sq sq-white min-h-13 px-6 py-3 text-lg">
              📞 1930
            </a>
          </div>
          <p className="mt-4 font-mono text-sm text-card-muted" aria-live="polite">
            {note}
          </p>
        </section>
      </div>
    </main>
  );
}
