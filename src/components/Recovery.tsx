"use client";

/** After a scam: tap what was lost, get one ordered checklist. Saved on this device so a refresh keeps progress. */
import { useEffect, useState } from "react";
import Asterisk from "./Asterisk";
import { LOSSES, WHEN_LABEL, plan, type LossId, type When } from "@/lib/recovery";

const KEY = "pauseline-recover";
type Saved = { losses: LossId[]; done: string[] };

export default function Recovery() {
  const [losses, setLosses] = useState<LossId[]>([]);
  const [done, setDone] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const restore = () => {
      try {
        const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
        if (s && Array.isArray(s.losses) && Array.isArray(s.done)) {
          setLosses(s.losses.filter((l) => LOSSES.some((x) => x.id === l)));
          setDone(s.done.filter((d) => typeof d === "string"));
        }
      } catch {
        /* private mode: start with an empty checklist */
      }
      setLoaded(true);
    };
    restore();
  }, []);

  useEffect(() => {
    if (!loaded) return; // never overwrite saved progress with the empty first render
    try {
      if (losses.length || done.length) localStorage.setItem(KEY, JSON.stringify({ losses, done } satisfies Saved));
      else localStorage.removeItem(KEY);
    } catch {}
  }, [losses, done, loaded]);

  const steps = plan(losses);
  const finished = steps.filter((s) => done.includes(s.id)).length;
  const toggleLoss = (id: LossId) => setLosses((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const toggleDone = (id: string) => setDone((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));

  return (
    <div className="bg-beige text-ink">
      <section id="recover" aria-labelledby="recover-title" className="mx-auto w-full max-w-7xl scroll-mt-4 px-4 pb-24 sm:px-8">
        <span className="inline-flex items-center gap-2 font-mono text-sm text-muted">
          <Asterisk size="0.9em" /> /Recovery/
        </span>
        <h2 id="recover-title" className="mt-4 max-w-3xl sec-title leading-[1] tracking-[-0.05em]">
          Already lost something? <span className="text-taupe">Here is what to do, in order.</span>
        </h2>
        <p className="mt-4 max-w-2xl text-lg text-muted">Tap everything that happened. Your checklist is saved on this phone, so you can come back to it.</p>

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="group" aria-label="What did you lose?">
          {LOSSES.map((l) => {
            const on = losses.includes(l.id);
            return (
              <button
                key={l.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggleLoss(l.id)}
                className={`min-h-20 border p-4 text-left transition-colors ${on ? "border-maroon bg-maroon text-cream" : "border-chip-line bg-paper hover:border-maroon"}`}
              >
                <span className="block text-lg font-medium">
                  {on ? "✓ " : ""}
                  {l.label}
                </span>
                <span className={`block text-sm ${on ? "text-cream/80" : "text-muted"}`}>{l.hint}</span>
              </button>
            );
          })}
        </div>

        {losses.includes("money") && (
          <div className="mt-6 flex flex-col gap-4 bg-oxblood p-6 text-cream sm:flex-row sm:items-center sm:justify-between" role="alert">
            <p className="text-xl font-medium">Money sent? Call 1930 right now. The first hours matter most.</p>
            <a href="tel:1930" className="sq sq-maroon min-h-13 shrink-0 px-6 py-3 text-lg">
              📞 Call 1930
            </a>
          </div>
        )}

        {steps.length > 0 && (
          <div className="mt-8 border border-chip-line bg-paper p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-sm text-muted" aria-live="polite">
                {finished} of {steps.length} done
              </p>
              <button
                type="button"
                className="font-mono text-sm text-muted underline"
                onClick={() => {
                  setLosses([]);
                  setDone([]);
                }}
              >
                Start over
              </button>
            </div>
            <div className="mt-2 h-2 bg-chip" aria-hidden="true">
              <div className="h-full bg-maroon transition-all" style={{ width: `${(finished / steps.length) * 100}%` }} />
            </div>
            {(["now", "today", "week"] as When[]).map((w) => {
              const group = steps.filter((s) => s.when === w);
              if (!group.length) return null;
              return (
                <div key={w} className="mt-6">
                  <h3 className="font-mono text-sm tracking-wide text-maroon uppercase">{WHEN_LABEL[w]}</h3>
                  <ol className="mt-3 grid gap-3">
                    {group.map((s) => {
                      const ok = done.includes(s.id);
                      return (
                        <li key={s.id} className={`flex gap-4 border-t border-chip-line pt-3 ${ok ? "opacity-60" : ""}`}>
                          <input id={`step-${s.id}`} type="checkbox" checked={ok} onChange={() => toggleDone(s.id)} className="mt-1 size-6 shrink-0 accent-[#7b3237]" />
                          <div className="min-w-0 flex-1">
                            <label htmlFor={`step-${s.id}`} className={`text-lg font-medium ${ok ? "line-through" : ""}`}>
                              {s.title}
                            </label>
                            <p className="mt-1 text-muted">{s.why}</p>
                            {s.href && (
                              <a
                                href={s.href}
                                {...(s.href.startsWith("https")
                                  ? {
                                      target: "_blank",
                                      rel: "noopener noreferrer",
                                    }
                                  : {})}
                                className="sq sq-white mt-3 inline-flex min-h-11 px-4 py-2"
                              >
                                {s.cta} {s.href.startsWith("https") ? "↗" : ""}
                              </a>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
