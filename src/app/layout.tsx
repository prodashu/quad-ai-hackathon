import type { Metadata, Viewport } from "next";
import { Caveat, Inter_Tight, JetBrains_Mono } from "next/font/google";
import Footer from "@/components/Footer";
import "./globals.css";

const sans = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const hand = Caveat({ variable: "--font-caveat", subsets: ["latin"], weight: ["500", "700"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"], weight: ["400", "500"] });

const description =
  "PauseLine is an AI voice guardian that joins a live digital-arrest scam call, warns you out loud and alerts your family before any money moves.";

export const metadata: Metadata = {
  metadataBase: new URL("https://pauseline-687882963065.asia-south1.run.app"),
  title: "PauseLine: stop digital-arrest scams live",
  description,
  applicationName: "PauseLine",
  keywords: ["digital arrest scam", "scam call", "fraud", "India", "1930", "AI voice guardian", "Gemini", "Vaani Voice AI"],
  openGraph: { type: "website", siteName: "PauseLine", title: "PauseLine: stop scam calls before you pay", description, locale: "en_IN", url: "/" },
  twitter: { card: "summary_large_image", title: "PauseLine: stop scam calls before you pay", description },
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
        <Footer />
      </body>
    </html>
  );
}
