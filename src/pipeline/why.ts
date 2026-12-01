/**
 * Plain-language reasons an item didn't make the list, so an empty morning still shows the agent
 * did its work ("checked 140 listings — main reasons: not fully funded (12), …").
 */
import type { Opportunity } from "../types.js";

const RULES: [RegExp, string][] = [
  [/scam filter|fee/i, "asks for a fee / scam signs"],
  [/expired|page says/i, "closed or deadline passed"],
  [/master|phd/i, "Master's / PhD level"],
  [/not fully funded|funding not stated/i, "not fully funded"],
  [/country list/i, "study country not on your list"],
  [/engineering field|field mismatch/i, "not engineering"],
  [/full-time/i, "full-time job"],
  [/senior|mid-career|years of experience|licen[cs]e|needs a degree|teaching role/i, "needs more experience or another degree"],
  [/restricted|only|other nationals|another region|location|based in|not remote/i, "not open to Kenyans / location-locked"],
  [/ai-training|bootcamp|online course|training without pay/i, "types you said no to"],
  [/over age limit/i, "age limit"],
  [/bars current|completed bachelor/i, "enrolment / degree rules"],
  [/travel or build/i, "no travel or growth"],
];

export function whyNot(reasons: string[]): string {
  for (const r of reasons) for (const [re, label] of RULES) if (re.test(r)) return label;
  return "other";
}

export interface RunStats {
  date: string; // Nairobi date
  listings: number; // new listings found today
  screened: number; // dropped quickly by title/type rules
  read: number; // official pages read in full
  leads: number;
  maybes: number;
  why: [string, number][]; // top reasons, most common first
}

export function runStats(date: string, listings: number, screened: number, stored: Opportunity[]): RunStats {
  const counts = new Map<string, number>();
  for (const o of stored) {
    if (o.eligibility.verdict !== "ineligible") continue;
    const k = whyNot(o.eligibility.reasons);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return {
    date,
    listings,
    screened,
    read: stored.length,
    leads: stored.filter((o) => o.eligibility.verdict === "eligible").length,
    maybes: stored.filter((o) => o.eligibility.verdict === "check").length,
    why: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3),
  };
}

export function statsLine(s: RunStats): string {
  const why = s.why.length ? ` Main reasons items were left out: ${s.why.map(([k, n]) => `${k} (${n})`).join(", ")}.` : "";
  return `🔍 Today I checked ${s.listings} new listing${s.listings === 1 ? "" : "s"}: ${s.screened} screened out by title, ${s.read} official page${s.read === 1 ? "" : "s"} read in full → ${s.leads} lead${s.leads === 1 ? "" : "s"}, ${s.maybes} maybe.${why}`;
}
