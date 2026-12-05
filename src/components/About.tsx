"use client";

/** "Why it works": scroll-lit statement, count-up stats with sources, bronze panel. */
import { useEffect, useRef, useState } from "react";
import Asterisk from "./Asterisk";

const STATEMENT =
  "joins a live scam call as a third voice, names the trick out loud, captures the evidence and phones your family, so the scam stops before any money moves.";

// Figures from public sources (see README): MHA via ThePrint; 1930 operators via Moneylife.
const STATS = [
  { to: 1918, prefix: "₹", suffix: " cr", label: "Lost to digital-arrest scams in 2024", src: "MHA data" },
  { to: 80, prefix: "Up to ", suffix: "%", label: "Recovered when reported within 2 hours", src: "1930 helpline operators" },
  { to: 7, prefix: "", suffix: "", label: "Scam tactics PauseLine flags live", src: "PauseLine rule engine" },
];

// How and where PauseLine runs. Numbers match the code: 7 TACTICS (rules.ts), ANALYZE_EVERY_MS 15 s (Dashboard).
const FLOW = [
  {
    step: "Where",
    items: [
      { k: "Normal phone call", v: "PauseLine calls you. Tap Merge and it joins as a third voice." },
      { k: "WhatsApp or video call", v: "Put the call on speaker. This browser listens." },
    ],
  },
  {
    step: "Listens",
    items: [{ k: "Vaani Voice AI", v: "Live captions of every word the caller and you say." }],
  },
  {
    step: "Spots the trick",
    items: [
      { k: "Rule engine", v: "Checks 7 scam tactics on every line, instantly." },
      { k: "Gemini", v: "Reads the whole call every 15 s for a second opinion." },
    ],
  },
  {
    step: "Acts",
    items: [
      { k: "Warns out loud", v: "“This is a digital arrest scam. Hang up.”" },
      { k: "Live board", v: "Risk score, tactics, UPI IDs and numbers." },
      { k: "Family + complaint", v: "Alerts family, drafts the 1930 report." },
    ],
  },
];

export default function About() {
  const textRef = useRef<HTMLParagraphElement>(null);
  const statsRef = useRef<HTMLDivElement>(null);
  const bronzeRef = useRef<HTMLDivElement>(null);
  const words = STATEMENT.split(" ");
  const [lit, setLit] = useState(0);
  const [counts, setCounts] = useState(STATS.map(() => 0));

  // Words turn cream in reading order as the paragraph rises from 95% to 20% of the viewport.
  useEffect(() => {
    const onScroll = () => {
      const top = textRef.current?.getBoundingClientRect().top ?? innerHeight;
      const p = Math.min(1, Math.max(0, (innerHeight * 0.95 - top) / (innerHeight * 0.75)));
      setLit(Math.round(p * (words.length + 1)));
    };
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, [words.length]);

  // Count up once the stats row is 40% visible (cubic ease-out, 1.4 s).
  useEffect(() => {
    const el = statsRef.current!;
    let raf = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        const t0 = performance.now();
        const tick = (now: number) => {
          const k = Math.min(1, (now - t0) / 1400);
          const ease = 1 - (1 - k) ** 3;
          setCounts(STATS.map((s) => Math.round(s.to * ease)));
          if (k < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    const el = bronzeRef.current!;
    const onMove = (e: PointerEvent) => el.style.setProperty("--sx", `${20 + (e.clientX / innerWidth) * 60}%`);
    addEventListener("pointermove", onMove, { passive: true });
    return () => removeEventListener("pointermove", onMove);
  }, []);

  return (
    <section id="about" aria-labelledby="about-title" className="px-4 pt-24 text-center text-cream sm:px-8">
      <p className="inline-flex h-11 items-center gap-2 bg-cream px-4 text-base font-medium text-ink outline outline-[0.15rem] outline-cream/30 outline-offset-2">
        <Asterisk size="0.9em" /> WHY IT WORKS
      </p>
      <h2 id="about-title" className="sr-only">
        Why PauseLine works
      </h2>
      <p ref={textRef} className="statement mx-auto mt-14 max-w-5xl text-4xl leading-[1.04] tracking-[-0.055em] sm:text-6xl">
        <span className="wd" data-on={lit > 0}>
          PauseLine
        </span>
        <span className="trio" aria-hidden="true">
          <span className="bg-[#3b3432]">
            <Asterisk size="0.45em" color="#efe6d8" />
          </span>
          <span className="bg-[#8c8683]">
            <Asterisk size="0.45em" color="#efe6d8" />
          </span>
          <span className="bg-cream">
            <Asterisk size="0.45em" color="#2e1816" />
          </span>
        </span>{" "}
        {words.map((w, i) => (
          <span key={i} className="wd" data-on={i + 1 < lit}>
            {w}{" "}
          </span>
        ))}
      </p>

      <div className="mx-auto mt-28 max-w-6xl text-left">
        <p className="font-mono text-sm tracking-widest text-pulse">HOW AND WHERE IT WORKS</p>
        <h3 className="mt-3 text-3xl tracking-[-0.04em] sm:text-5xl">
          One scam call, <span className="text-[#b9aaa2]">four steps.</span>
        </h3>
        <ol className="flow mt-10">
          {FLOW.map((f, i) => (
            <li key={f.step} className="border border-cream/15 bg-card p-5">
              <p className="flex items-center gap-2 font-mono text-sm text-pulse">
                <Asterisk size="0.9em" /> 0{i + 1} · {f.step.toUpperCase()}
              </p>
              <ul className="mt-4 grid gap-4">
                {f.items.map((it) => (
                  <li key={it.k}>
                    <p className="text-lg font-medium">{it.k}</p>
                    <p className="mt-1 text-base leading-snug text-[#b9aaa2]">{it.v}</p>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </div>

      <div ref={statsRef} className="mx-auto mt-28 grid max-w-6xl divide-cream/45 sm:grid-cols-3 sm:divide-x max-sm:divide-y">
        {STATS.map((s, i) => (
          <div key={s.label} className="px-6 py-6">
            <p className="text-5xl tracking-[-0.05em] tabular-nums sm:text-6xl">
              {s.prefix}
              {i === 0 ? counts[i].toLocaleString("en-IN") : counts[i]}
              {s.suffix}
            </p>
            <p className="mt-3 text-xl text-[#b9aaa2]">{s.label}</p>
            <p className="mt-1 font-mono text-sm text-[#8b7b75]">Source: {s.src}</p>
          </div>
        ))}
      </div>

      <div ref={bronzeRef} className="bronze mx-auto mt-32 grid h-64 max-w-[100rem] place-items-center px-6">
        <p className="relative font-mono text-sm tracking-widest text-[#f6ead2]/80">1930 HELPS AFTER YOU LOSE MONEY · PAUSELINE HELPS BEFORE</p>
      </div>
    </section>
  );
}
