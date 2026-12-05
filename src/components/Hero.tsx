"use client";

/**
 * Landing hero: circuit wires, chips, a phone mid-scam-call and two live cards. One rAF loop smooths
 * the pointer (or an idle drift) and writes --px/--py, which every layer reads in CSS.
 */
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import PhoneMock from "./PhoneMock";
import Logo from "./Logo";
import Asterisk from "./Asterisk";
import { ME_KEY } from "./Dashboard";
import { analyzeText, scoredText } from "@/lib/rules";
import { DEMO } from "@/lib/demo";

/** Polyline with 16px rounded corners, as an SVG path. */
function rounded(pts: number[][], r = 16): string {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    const a = Math.min(r, Math.hypot(x - px, y - py) / 2, Math.hypot(nx - x, ny - y) / 2);
    const ux = Math.sign(x - px), uy = Math.sign(y - py), vx = Math.sign(nx - x), vy = Math.sign(ny - y);
    d += ` L${x - ux * a},${y - uy * a} Q${x},${y} ${x + vx * a},${y + vy * a}`;
  }
  const [lx, ly] = pts[pts.length - 1];
  return `${d} L${lx},${ly}`;
}
const length = (pts: number[][]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

const WIRES = (
  [
  { pts: [[0, 262], [140, 262], [140, 444], [296, 444]] },
  { pts: [[0, 318], [296, 318], [296, 860]], pulse: 9 },
  { pts: [[0, 500], [86, 500], [86, 452], [1136, 452]], pulse: 7 },
  { pts: [[0, 556], [114, 556], [114, 510], [1300, 510], [1300, 564], [1432, 564]], pulse: 11 },
  { pts: [[0, 618], [120, 618]] },
  { pts: [[140, 606], [140, 556], [1280, 556], [1280, 622], [1432, 622]], pulse: 8 },
  { pts: [[1432, 262], [1290, 262], [1290, 444], [1136, 444]] },
  { pts: [[1432, 318], [1136, 318], [1136, 860]] },
  { pts: [[1340, 452], [1340, 500], [1432, 500]] },
  ] as { pts: number[][]; pulse?: number }[]
).map((w) => ({ ...w, d: rounded(w.pts), len: Math.round(length(w.pts)) }));

// [left offset from centre, top, width, height, round?] in --u units
const CHIPS: [number, number, number, number, boolean?][] = [
  [-64, 30.5, 2.7, 2.7],
  [-61.4, 43.2, 2.2, 4.2],
  [-34.2, 44.1, 5.2, 2.3],
  [29, 44.1, 4.6, 2.3],
  [57, 44.1, 5.6, 2.3],
  [-62.5, 60.6, 5.2, 2.5],
  [60.4, 30.5, 2.7, 2.7, true],
  [57.4, 60.6, 3.2, 3.2],
];

const u = (n: number) => `calc(${n} * var(--u))`;
const MENU = [
  ["Guardian", "#guardian"],
  ["Live board", "#board"],
  ["Why it works", "#about"],
  ["Family alert", "#family"],
];

const sample = analyzeText(scoredText(DEMO.map(([sp, t]) => `${sp}: ${t}`)));

export default function Hero() {
  const heroRef = useRef<HTMLElement>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const hero = heroRef.current!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = { x: 0.5, y: 0.5 };
    const cur = { x: 0.5, y: 0.5 };
    let lastMove = -1e9;
    let raf = 0;
    let prev = performance.now();
    const onMove = (e: PointerEvent) => {
      target.x = e.clientX / innerWidth;
      target.y = e.clientY / innerHeight;
      lastMove = performance.now();
    };
    const onLeave = () => (lastMove = -1e9);
    addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      const idle = now - lastMove > 4000;
      const t = now / 1000;
      const tx = idle ? 0.5 + 0.34 * Math.sin(0.7 * t) : target.x;
      const ty = idle ? 0.5 + 0.2 * Math.sin(0.45 * t) : target.y;
      const k = 1 - Math.exp(-(idle ? 2.2 : 7) * dt);
      cur.x += (tx - cur.x) * k;
      cur.y += (ty - cur.y) * k;
      hero.style.setProperty("--px", (cur.x - 0.5).toFixed(4));
      hero.style.setProperty("--py", (cur.y - 0.5).toFixed(4));
      // Cards tilt toward the cursor, measured from each card's own centre.
      for (const card of cardsRef.current?.children ?? []) {
        const r = (card as HTMLElement).getBoundingClientRect();
        const ox = (cur.x * innerWidth - (r.left + r.width / 2)) / innerWidth;
        const oy = (cur.y * innerHeight - (r.top + r.height / 2)) / innerHeight;
        const el = card as HTMLElement;
        el.style.setProperty("--ry", `${(ox * 22).toFixed(2)}deg`);
        el.style.setProperty("--rx", `${(-oy * 18).toFixed(2)}deg`);
        el.style.setProperty("--gx", `${((cur.x * innerWidth - r.left) / r.width) * 100}%`);
        el.style.setProperty("--gy", `${((cur.y * innerHeight - r.top) / r.height) * 100}%`);
      }
      raf = requestAnimationFrame(loop);
    };
    if (!reduced) raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  // Panic button: one tap once this phone has been used before (number or one-tap link remembered).
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    const read = () => {
      try {
        setSaved(Boolean(localStorage.getItem(ME_KEY)));
      } catch {
        setSaved(false);
      }
    };
    read();
    addEventListener("pauseline:saved", read);
    return () => removeEventListener("pauseline:saved", read);
  }, []);
  const panic = () => {
    window.dispatchEvent(new CustomEvent("pauseline:join", { detail: "" }));
    document.getElementById("guardian")?.scrollIntoView();
  };
  const forget = () => {
    try {
      localStorage.removeItem(ME_KEY);
    } catch {}
    setSaved(false);
  };

  const demo = () => {
    window.dispatchEvent(new Event("pauseline:demo"));
    document.getElementById("board")?.scrollIntoView();
  };
  // The Dashboard owns the call; the hero form only hands it the number.
  const join = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const phone = String(new FormData(e.currentTarget).get("phone") ?? "");
    window.dispatchEvent(new CustomEvent("pauseline:join", { detail: phone }));
    document.getElementById("guardian")?.scrollIntoView();
  };

  let wi = 0;
  const words = (text: string, cls = "") =>
    text.split(" ").map((w) => (
      <span key={w + wi} className={`w ${cls}`} style={{ "--i": wi++ } as React.CSSProperties}>
        {w}&nbsp;
      </span>
    ));

  return (
    <section ref={heroRef} className="hero" aria-labelledby="hero-title">
      <svg className="wires layer absolute inset-0 h-full w-full" style={{ "--d": -0.35 } as React.CSSProperties} viewBox="0 0 1432 860" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {WIRES.map((w, i) => (
          <path key={i} d={w.d} />
        ))}
        {WIRES.filter((w) => w.pulse).map((w, i) => (
          <path
            key={`p${i}`}
            d={w.d}
            className="pulse"
            style={{ strokeDasharray: `60 ${w.len + 60}`, "--len": w.len, "--dur": `${w.pulse}s`, "--delay": `${-i * 2.3}s` } as React.CSSProperties}
          />
        ))}
      </svg>

      <div className="layer absolute inset-0" style={{ "--d": 0.7 } as React.CSSProperties} aria-hidden="true">
        {CHIPS.map(([x, y, w, h, round], i) => (
          <div key={i} className="chip" style={{ left: `calc(50% + ${x} * var(--u))`, top: u(y), width: u(w), height: u(h), borderRadius: round ? "50%" : undefined }}>
            {Array.from({ length: Math.max(1, Math.floor(w / 1.3)) }, (_, j) => (
              <i key={j} />
            ))}
          </div>
        ))}
      </div>
      <div className="node" aria-hidden="true">
        <Asterisk size={u(3.2)} color="#1b1613" />
      </div>

      <nav className="navbar" aria-label="Main">
        <div className="brandbar">
          <span className="brandtile">
            <Logo size="100%" />
          </span>
          <span className="wordmark">pauseline.</span>
          <button type="button" className="menubtn" aria-expanded={menu} aria-controls="menu" aria-label="Menu" onClick={() => setMenu(!menu)}>
            <span />
            <span />
          </button>
          <div id="menu" className="dropdown" data-open={menu}>
            {MENU.map(([label, href], i) => (
              <a key={href} href={href} tabIndex={menu ? 0 : -1} onClick={() => setMenu(false)}>
                {label} <span>0{i + 1}</span>
              </a>
            ))}
          </div>
        </div>
        <div className="flex" style={{ gap: u(1) }}>
          <button type="button" onClick={demo} className="sq sq-maroon sq-nav">
            Watch demo
          </button>
          <a href="#hero-phone" className="sq sq-white sq-nav">
            Join my call
          </a>
        </div>
      </nav>

      <div className="headline layer" style={{ "--d": 0.25 } as React.CSSProperties}>
        <p className="backed">
          Built for PromptWars ×{" "}
          {/* eslint-disable-next-line @next/next/no-img-element -- remote logo, no next/image loader config */}
          <img src="https://www.quadcse.com/logos/quad-ai-logo-white.webp" alt="Quad AI" className="quadlogo" />
        </p>
        <h1 id="hero-title" className="h1">
          <span className="ln">
            {words("Stop Scam")}
            {words("Calls", "text-taupe")}
          </span>
          <span className="ln">{words("Before You Pay")}</span>
        </h1>
        <p className="sub">An AI guardian that joins a live “police” or “CBI” call, warns you out loud and phones your family before any money moves.</p>
        {saved ? (
          <div className="joinform">
            <button type="button" onClick={panic} className="sq sq-maroon sq-cta">
              🚨 Panic: guard this call
            </button>
            <button type="button" onClick={demo} className="sq sq-white sq-cta">
              Watch it stop a scam
            </button>
            <p className="basis-full text-center font-mono text-sm text-muted">
              On a call you don’t trust? Tap Panic, answer PauseLine, tap Merge.{" "}
              <button type="button" onClick={forget} className="underline underline-offset-4">
                Use a different number
              </button>
            </p>
          </div>
        ) : (
        <form onSubmit={join} noValidate className="joinform">
          <label className="joinbox">
            <span className="sr-only">Your mobile number</span>
            <span aria-hidden="true" className="font-mono text-muted">+91</span>
            <input id="hero-phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14} placeholder="Your 10-digit mobile" required />
          </label>
          <button type="submit" className="sq sq-maroon sq-cta">
            🚨 Panic: join my call
          </button>
          <button type="button" onClick={demo} className="sq sq-white sq-cta">
            Watch it stop a scam
          </button>
          <p className="basis-full text-center font-mono text-sm text-muted">Remembered on this phone: next time it is one tap.</p>
        </form>
        )}
      </div>

      <div className="hand">
        <PhoneMock risk={sample.risk} />
        {/* Hand-written notes around the phone, in --u units relative to .hand (desktop only). */}
        <svg className="hand-notes" viewBox="-220 0 860 560" aria-hidden="true">
          <g className="font-hand" fill="#7b3237" fontSize="23">
            <text x="360" y="196">joins as a 3rd voice</text>
            <text x="70" y="256" textAnchor="end">
              spots it live
            </text>
            <text x="360" y="260">says it out loud</text>
          </g>
          <path
            d="M360 208C345 215 335 225 322 236m0 0l13 -3m-13 3l4 -13M73 263C85 270 95 278 106 286m0 0l-14 -2m14 2l-3 -13M352 269C334 290 336 350 324 404m0 0l11 -6m-11 6l-1 -13"
            fill="none"
            stroke="#f26a2c"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div className="info layer" style={{ "--d": 0.45 } as React.CSSProperties}>
        <span className="tag">
          <Asterisk size="0.9em" /> /Why/
        </span>
        <p>
          PauseLine listens to the caller, spots the seven tactics of a digital-arrest scam,{" "}
          <span className="text-dim">and tells the person the truth out loud while the call is still live.</span>
        </p>
      </div>

      <div ref={cardsRef} className="cards" aria-label="Key numbers">
        <article className="fcard">
          <p className="t">Scam risk</p>
          <p className="d">Real PauseLine call · 5 Dec 2026</p>
          <div className="tiles" aria-hidden="true">
            <span className="bg-cream text-ink">◷</span>
            <span className="bg-maroon">▮▮</span>
            <span className="bg-maroon px-[0.6em]">Live ⌄</span>
          </div>
          <p className="amt">{sample.risk}%</p>
          <span className="badge">▲ {sample.verdict}</span> <span className="d">flagged by instant checks</span>
          <div className="mt-[calc(0.9*var(--u))] flex items-center" style={{ gap: u(1.2) }}>
            <Donut pct={sample.risk} />
            <ul className="legend">
              {sample.tactics.slice(0, 3).map((t) => (
                <li key={t.id}>
                  <i />
                  {t.label}
                </li>
              ))}
            </ul>
          </div>
        </article>
        <article className="fcard">
          <p className="t">Lost to digital arrest</p>
          <p className="d">India, 2024 · MHA data</p>
          <div className="tiles" aria-hidden="true">
            <span className="bg-cream text-ink">◷</span>
            <span className="bg-maroon">▮▮</span>
            <span className="bg-maroon px-[0.6em]">2024 ⌄</span>
          </div>
          <p className="amt">₹1,918 cr</p>
          <span className="badge">▲ 70–80%</span> <span className="d">recovered if reported within 2 h</span>
          <div className="mt-[calc(0.9*var(--u))] flex items-center" style={{ gap: u(1.2) }}>
            <Donut pct={75} />
            <ul className="legend">
              <li>
                <i />
                Skype IDs blocked: 1,700+
              </li>
              <li>
                <i />
                WhatsApp numbers blocked: 59,000
              </li>
              <li>
                <i />
                Helpline after a loss: 1930
              </li>
            </ul>
          </div>
        </article>
      </div>
    </section>
  );
}

function Donut({ pct }: { pct: number }) {
  const c = 2 * Math.PI * 40;
  return (
    <svg className="donut shrink-0" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="40" fill="none" stroke="#efe6d8" strokeWidth="11" />
      <circle
        className="arc"
        cx="50"
        cy="50"
        r="40"
        fill="none"
        stroke="#8d8784"
        strokeWidth="11"
        transform="rotate(-90 50 50)"
        style={{ "--arc": `${((pct / 100) * c).toFixed(1)}` } as React.CSSProperties}
      />
    </svg>
  );
}
