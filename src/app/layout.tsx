import type { Metadata, Viewport } from "next";
import { Caveat, Inter_Tight, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const sans = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const hand = Caveat({ variable: "--font-caveat", subsets: ["latin"], weight: ["500", "700"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "PauseLine: stop digital-arrest scams live",
  description: "PauseLine is an AI voice guardian that joins a live scam call, warns you out loud and alerts your family before any money moves.",
};

export const viewport: Viewport = { themeColor: "#e4e0d1" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${hand.variable} antialiased`}>
      <body className="min-h-screen bg-oxblood font-sans text-ink">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-lg">
          Skip to main content
        </a>
        {children}
        <footer className="bg-oxblood text-cream">
          <div className="mx-auto max-w-6xl px-4 py-10 text-lg sm:px-6">
            <p>Real police never arrest anyone over a video call, never ask for money &ldquo;for verification&rdquo;, and never tell you to keep it secret.</p>
            <p className="mt-2 font-mono text-sm text-[#a8958d]">PauseLine stores nothing. Built for PromptWars x Quad AI with Gemini and Vaani Voice AI.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
