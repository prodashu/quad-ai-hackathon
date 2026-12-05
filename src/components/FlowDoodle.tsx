/**
 * "How and where it works" as four hand-drawn doodles with short notes instead of paragraphs.
 * Numbers match the code: 7 TACTICS (rules.ts), ANALYZE_EVERY_MS 15 s (Dashboard.tsx).
 */
import Logo, { GeminiMark } from "./Logo";

const VAANI_LOGO = "https://www.vaani.dev/vaani/vaani-ai-logo.png";
const CREAM = "#efe6d8";
const PULSE = "#b98a55";
const ORANGE = "#f26a2c";

// Shared stroke style for every doodle.
const ink = { fill: "none", stroke: CREAM, strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const hot = { ...ink, stroke: ORANGE };
const warm = { ...ink, stroke: PULSE };

function Note({ x, y, children, color = CREAM, size = 19, rotate = 0 }: { x: number; y: number; children: React.ReactNode; color?: string; size?: number; rotate?: number }) {
  return (
    <text x={x} y={y} fill={color} fontSize={size} className="font-hand" transform={rotate ? `rotate(${rotate} ${x} ${y})` : undefined}>
      {children}
    </text>
  );
}

const STAGES = [
  {
    title: "Where",
    by: { logos: ["vaani"], text: "Vaani telephony + WebRTC" },
    label: "Works on a normal phone call (tap Merge) and on WhatsApp or video calls (speaker on, browser listens).",
    art: (
      <>
        <g filter="url(#rough)">
          <rect x="22" y="46" width="64" height="118" rx="12" {...ink} />
          <path d="M44 57h20" {...ink} />
          <circle cx="54" cy="86" r="11" {...ink} />
          <rect x="32" y="124" width="44" height="20" rx="10" {...hot} />
          <rect x="132" y="74" width="84" height="56" rx="5" {...ink} />
          <path d="M120 136h108l-8 10h-92z" {...ink} />
          <path d="M152 90h40v20h-26l-9 8v-8h-5z" {...warm} />
          <path d="M228 78q8 11 0 22M236 70q14 19 0 38" {...warm} />
          <path d="M56 190q-4-18 0-40" {...hot} />
          <path d="M50 156l6-8 6 8" {...hot} />
        </g>
        <Note x={14} y={32}>phone call</Note>
        <Note x={128} y={60}>WhatsApp / video</Note>
        <Note x={70} y={206} color={ORANGE}>tap Merge</Note>
        <Note x={140} y={176}>speaker on</Note>
      </>
    ),
  },
  {
    title: "Listens",
    by: { logos: ["vaani"], text: "Vaani Voice AI" },
    label: "Vaani Voice AI hears every word and turns it into live captions.",
    art: (
      <>
        <g filter="url(#rough)">
          <path d="M100 64c0-34 58-34 58 4 0 22-22 28-22 50 0 18-24 20-30 6" {...ink} />
          <path d="M115 74c0-14 26-14 26 2 0 12-12 12-12 22" {...ink} />
          <path d="M80 72q-10 16 0 32M66 62q-18 26 0 52" {...warm} />
          <rect x="34" y="148" width="176" height="46" rx="6" {...ink} />
          <path d="M48 164h96M48 180h130" {...ink} strokeOpacity={0.55} />
        </g>
        <Note x={124} y={26}>hears every word</Note>
        <Note x={40} y={222}>live captions · Vaani</Note>
      </>
    ),
  },
  {
    title: "Spots the trick",
    by: { logos: ["pauseline", "gemini"], text: "PauseLine + Gemini" },
    label: "Checks 7 scam tactics on every line instantly; Gemini double-checks the whole call every 15 seconds.",
    art: (
      <>
        <g filter="url(#rough)">
          <path d="M24 28h150a10 10 0 0 1 10 10v58a10 10 0 0 1-10 10H62l-22 18v-18H24a10 10 0 0 1-10-10V38a10 10 0 0 1 10-10z" {...ink} />
          <ellipse cx="66" cy="54" rx="34" ry="16" {...hot} />
          <path d="M100 88h64" {...hot} />
          <circle cx="186" cy="158" r="30" {...ink} />
          <path d="M208 180l22 22" {...ink} strokeWidth={5} />
        </g>
        <Note x={36} y={60}>“I am CBI.</Note>
        <Note x={30} y={86}>Pay now or arrest!”</Note>
        <Note x={14} y={160} color={ORANGE}>7 tactics, instant</Note>
        <Note x={14} y={192}>+ Gemini check</Note>
        <Note x={14} y={216}>every 15 s</Note>
      </>
    ),
  },
  {
    title: "Acts",
    by: { logos: ["pauseline"], text: "PauseLine voice" },
    label: "Warns out loud to hang up, alerts family and drafts the 1930 complaint.",
    art: (
      <>
        <g filter="url(#rough)">
          <path d="M22 62l54-22v64l-54-22z" {...ink} />
          <path d="M22 62v20M34 86l6 24h12l-4-18" {...ink} />
          <path d="M88 56q10-6 18-4M90 72h20M88 88q10 6 18 4" {...warm} />
          <circle cx="40" cy="150" r="9" {...ink} />
          <path d="M40 159v24M28 168h24M40 183l-10 16M40 183l10 16" {...ink} />
          <circle cx="76" cy="156" r="7" {...ink} />
          <path d="M76 163v18M66 170h20M76 181l-8 13M76 181l8 13" {...ink} />
          <rect x="150" y="128" width="62" height="78" rx="4" {...ink} />
          <path d="M162 170h38M162 184h28" {...ink} strokeOpacity={0.55} />
        </g>
        <Note x={118} y={58} color={ORANGE} size={26} rotate={-8}>HANG UP!</Note>
        <Note x={118} y={96}>says it out loud</Note>
        <Note x={14} y={226}>family alerted</Note>
        <Note x={158} y={158} size={20}>1930</Note>
        <Note x={146} y={226}>complaint</Note>
      </>
    ),
  },
];

export default function FlowDoodle() {
  return (
    <>
      {/* Wobble filter: makes clean SVG strokes look hand-drawn. */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <filter id="rough">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" />
          <feDisplacementMap in="SourceGraphic" scale="3.5" />
        </filter>
      </svg>
      <ol className="flow mt-10">
        {STAGES.map((s, i) => (
          <li key={s.title} className="border border-dashed border-cream/25 p-4">
            <p className="font-hand text-3xl text-pulse">
              {i + 1}. {s.title}
            </p>
            <p className="mt-1 flex items-center gap-2 font-mono text-xs text-cream/70">
              {s.by.logos.map((l) =>
                l === "vaani" ? (
                  // eslint-disable-next-line @next/next/no-img-element -- remote partner logo
                  <img key={l} src={VAANI_LOGO} alt="" className="h-4 w-4" />
                ) : l === "gemini" ? (
                  <GeminiMark key={l} size="1rem" />
                ) : (
                  <Logo key={l} size="1rem" />
                ),
              )}
              {s.by.text}
            </p>
            <svg viewBox="0 0 244 236" className="mt-2 w-full" role="img" aria-label={s.label}>
              {s.art}
            </svg>
          </li>
        ))}
      </ol>
    </>
  );
}
