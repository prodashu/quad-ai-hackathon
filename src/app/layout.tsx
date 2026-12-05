import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "PauseLine: stop digital-arrest scams live",
  description: "PauseLine is an AI voice guardian that joins a live scam call, warns you out loud and alerts your family before any money moves.",
};

export const viewport: Viewport = { themeColor: "#0369a1" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} antialiased`}>
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-lg">
          Skip to main content
        </a>
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-6">
            <p className="flex items-center gap-2 text-2xl font-black text-slate-900">
              <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-xl bg-sky-700 text-lg text-white">II</span>
              PauseLine
            </p>
            <p className="text-lg text-slate-600">
              1930 helps after you lose money. <strong className="text-slate-900">PauseLine helps before.</strong>
            </p>
          </div>
        </header>
        {children}
        <footer className="border-t border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-6 text-lg text-slate-700 sm:px-6">
            <p>Real police never arrest anyone over a video call, never ask for money &ldquo;for verification&rdquo;, and never tell you to keep it secret.</p>
            <p className="mt-1 text-base text-slate-500">PauseLine stores nothing. Built for PromptWars x Quad AI with Gemini and Vaani Voice AI.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
