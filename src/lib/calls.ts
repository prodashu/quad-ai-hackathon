/** Call history kept on this device only (localStorage). id = the call's start time in ms. */
import type { Analysis } from "./api.ts";
import type { Speaker } from "./demo.ts";
import type { TacticHit } from "./rules.ts";

export const CALLS_KEY = "pauseline-calls";
export const MAX_CALLS = 20; // shortcut: oldest call dropped after 20, move to a server store if the owner needs more

export type SavedCall = {
  id: number;
  caller: string;
  told: boolean;
  lines: { speaker: Speaker; text: string }[];
  server: Analysis | null;
  risk: number;
  tactics: string[];
};

export const readCalls = (): SavedCall[] => {
  try {
    const c = JSON.parse(localStorage.getItem(CALLS_KEY) ?? "[]");
    return Array.isArray(c) ? c.filter((x) => x && typeof x.id === "number" && Array.isArray(x.lines)) : [];
  } catch {
    return [];
  }
};

export const when = (t: number) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const who = (s: Speaker) => (s === "agent" ? "PauseLine" : s === "scammer" ? "Caller" : "On the call");

/** The tactic whose quoted words appear in this line, so the report can mark the line. */
export function tacticFor(text: string, tactics: TacticHit[]): TacticHit | undefined {
  const t = text.toLowerCase();
  return tactics.find((h) => h.evidence && t.includes(h.evidence.toLowerCase()));
}
