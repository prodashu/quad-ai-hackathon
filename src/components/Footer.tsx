/** Footer: oxblood panel rising out of the beige board (mirrors the bronze panel), help links, giant wordmark. */
import Asterisk from "./Asterisk";

const COLS: { title: string; links: [string, string][] }[] = [
  {
    title: "On this page",
    links: [
      ["Join my call", "#hero-phone"],
      ["Live board", "#board"],
      ["Why it works", "#about"],
      ["Family alert", "#family"],
    ],
  },
  {
    title: "Get help now",
    links: [
      ["Call 1930 (cyber fraud helpline)", "tel:1930"],
      ["Report on cybercrime.gov.in", "https://cybercrime.gov.in/"],
      ["Report the number on Chakshu", "https://sancharsaathi.gov.in/sfc/"],
    ],
  },
  {
    title: "Built with",
    links: [
      ["Gemini", "https://ai.google.dev/"],
      ["Vaani Voice AI", "https://vaanivoice.ai/"],
      ["Google Cloud Run", "https://cloud.google.com/run"],
    ],
  },
];

export default function Footer() {
  return (
    <footer className="bg-beige">
      <div className="overflow-hidden rounded-t-[1.6rem] bg-oxblood px-4 pt-16 text-cream sm:px-8">
        <div className="mx-auto max-w-7xl">
          <p className="max-w-4xl text-3xl leading-[1.05] tracking-[-0.04em] sm:text-5xl">
            Real police never arrest anyone over a video call. <span className="text-[#b9aaa2]">They never ask for money or secrecy.</span>
          </p>

          <div className="mt-14 grid gap-10 sm:grid-cols-3">
            {COLS.map((c) => (
              <nav key={c.title} aria-label={c.title}>
                <p className="flex items-center gap-2 font-mono text-sm tracking-widest text-pulse">
                  <Asterisk size="0.9em" /> {c.title.toUpperCase()}
                </p>
                <ul className="mt-4 grid gap-2 text-lg">
                  {c.links.map(([label, href]) => (
                    <li key={label}>
                      <a
                        href={href}
                        {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                        className="underline-offset-4 hover:text-orange hover:underline"
                      >
                        {label}
                        {href.startsWith("http") ? " ↗" : ""}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>

          <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-cream/15 pt-6 font-mono text-sm text-[#a8958d]">
            <p>PauseLine stores nothing. No recordings, no accounts.</p>
            <p className="flex items-center gap-2">
              Built for PromptWars ×
              {/* eslint-disable-next-line @next/next/no-img-element -- remote logo, no next/image loader config */}
              <img src="https://www.quadcse.com/logos/quad-ai-logo-white.webp" alt="Quad AI" className="h-5 w-auto" />
            </p>
          </div>
        </div>

        <p aria-hidden="true" className="mt-6 -mb-[0.22em] select-none text-center text-[22vw] leading-none font-medium tracking-[-0.07em] text-cream/10">
          pauseline.
        </p>
      </div>
    </footer>
  );
}
