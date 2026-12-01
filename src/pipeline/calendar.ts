/**
 * Annual calendar of big fully funded programmes that fit you, with reminders before they open.
 * Windows are TYPICAL (from past cycles) — always confirm on the official page.
 */
import type { Track } from "../lib/track.js";

export interface CalendarEntry {
  id: string;
  name: string;
  country: string;
  url: string;
  /** Typical opening and closing, "MM-DD". Closing may fall in the next calendar year. */
  opens: string;
  closes: string;
  track: Track;
  note: string;
}

export const CALENDAR: CalendarEntry[] = [
  {
    id: "stipendium_hungaricum",
    name: "Stipendium Hungaricum (Bachelor's, engineering)",
    country: "Hungary",
    url: "https://stipendiumhungaricum.hu/apply/",
    opens: "11-01",
    closes: "01-15",
    track: "hs",
    note: "TOP PRIORITY. Kenya nominates through the Ministry of Education (about 200 places last cycle). Two steps: the online application AND the Ministry's nomination, whose local deadline can be earlier. Tuition, monthly stipend, housing and insurance covered.",
  },
  {
    id: "csc_china",
    name: "Chinese Government Scholarship (CSC) – Bachelor's",
    country: "China",
    url: "https://www.campuschina.org/",
    opens: "01-05",
    closes: "03-31",
    track: "hs",
    note: "Apply via the Chinese Embassy in Kenya (Type A) or directly to a university (Type B). Bachelor's applicants must be under 25. Many engineering programmes are taught in Chinese after a preparatory year — pick English-taught ones.",
  },
  {
    id: "mext_japan",
    name: "MEXT Japanese Government Scholarship – Undergraduate (Embassy of Japan in Kenya)",
    country: "Japan",
    url: "https://www.ke.emb-japan.go.jp/itpr_en/Undergraduate.html",
    opens: "04-20",
    closes: "05-19",
    track: "hs",
    note: "Applications go to the Embassy in Nairobi (last cycle: 20 Apr – 19 May). Written exams (Maths, Physics, Chemistry, English) in June, then an interview. Age limit under 25 — you qualify. Revise KCSE maths/physics early.",
  },
  {
    id: "gks_korea",
    name: "Global Korea Scholarship (GKS) – Undergraduate",
    country: "South Korea",
    url: "https://www.studyinkorea.go.kr/",
    opens: "09-15",
    closes: "10-31",
    track: "hs",
    note: "Embassy or university track; age under 25. Includes a year of Korean language before the degree. Check Kenya is on this cycle's embassy-track list.",
  },
  {
    id: "kaust_vsrp",
    name: "KAUST Visiting Student Research Program (VSRP)",
    country: "Saudi Arabia (KAUST)",
    url: "https://vsrp.kaust.edu.sa/",
    opens: "01-01",
    closes: "12-31",
    track: "student",
    note: "Rolling, all year. 3–6 month research internship with stipend, travel and housing. Student track: states your university enrolment; needs an engineering professor to agree to host you.",
  },
];

const mmdd = (d: Date) => `${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

/** Whether `now` falls inside the entry's window (handles windows that cross New Year). */
export function isOpen(e: CalendarEntry, now = new Date()): boolean {
  const t = mmdd(now);
  return e.opens <= e.closes ? t >= e.opens && t <= e.closes : t >= e.opens || t <= e.closes;
}

/** Days until the next typical opening (0 if open now). */
export function daysToOpen(e: CalendarEntry, now = new Date()): number {
  if (isOpen(e, now)) return 0;
  const [m, d] = e.opens.split("-").map(Number);
  let next = Date.UTC(now.getUTCFullYear(), m - 1, d);
  if (next < now.getTime()) next = Date.UTC(now.getUTCFullYear() + 1, m - 1, d);
  return Math.ceil((next - now.getTime()) / 86_400_000);
}

/** A key for "reminder already sent" that is unique per entry, stage and cycle. */
export function cycleKey(e: CalendarEntry, stage: "soon" | "open", now = new Date()): string {
  // A cycle is identified by the year in which it opens.
  const [m] = e.opens.split("-").map(Number);
  const year = isOpen(e, now) && now.getUTCMonth() + 1 < m ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
  return `calendar:${e.id}:${year}:${stage}`;
}

const fmt = (mmddStr: string) => {
  const [m, d] = mmddStr.split("-").map(Number);
  return new Date(Date.UTC(2000, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
};

export function windowText(e: CalendarEntry): string {
  return e.opens === "01-01" && e.closes === "12-31" ? "rolling (all year)" : `typically ${fmt(e.opens)} – ${fmt(e.closes)}`;
}
