/**
 * Step-by-step application plans for the big calendar programmes, with progress you tick off in
 * Telegram (/plan). Steps are the TYPICAL requirements from past cycles — the official guide for
 * the current year always wins. Document steps tick themselves when the files are in your vault.
 */
import { CALENDAR, daysToOpen, isOpen, type CalendarEntry } from "../pipeline/calendar.js";
import type { DocType } from "../vault/docs.js";
import type { InlineButton } from "../telegram/api.js";

export interface Step {
  text: string;
  /** Done automatically when all these documents are in the vault. */
  docs?: DocType[];
}

export const PLANS: Record<string, Step[]> = {
  stipendium_hungaricum: [
    { text: "Read this year's official Call for Applications and the Kenya (Ministry of Education) nomination rules" },
    { text: "Pick up to 2 English-taught Bachelor's programmes in the SH study finder (electrical / computer engineering first) and note each one's entrance exam" },
    { text: "Ask your secondary school for a letter confirming English was the language of instruction" },
    { text: "Get the recommendation letters your chosen programmes ask for (a teacher or the principal, and a Moringa instructor)" },
    { text: "Get the medical certificate on the official SH form, signed by a doctor" },
    { text: "Write your motivation letter in your own words (tap ✅ Apply on the item for an outline)" },
    { text: "Have scans of passport, KCSE certificate, KCSE result slip and school leaving certificate", docs: ["passport", "kcse", "kcse_results", "leaving_cert"] },
    { text: "Submit the online application on apply.stipendiumhungaricum.hu (deadline usually 15 Jan, 14:00 Central European Time)" },
    { text: "Complete the Kenya Ministry of Education nomination step — its local deadline can be EARLIER than the online one" },
    { text: "Prepare for the universities' entrance exams / interviews (usually online, Feb–May)" },
  ],
  mext_japan: [
    { text: "Read the Embassy of Japan in Kenya's notice and the MEXT undergraduate guidelines for this year" },
    { text: "Revise KCSE Maths, Physics and Chemistry, plus English — the written exams decide the shortlist" },
    { text: "Get a recommendation letter from your secondary school principal" },
    { text: "Have scans of passport, KCSE certificate, KCSE result slip and school leaving certificate", docs: ["passport", "kcse", "kcse_results", "leaving_cert"] },
    { text: "Fill in the application form and field-of-study preference (electrical / electronic engineering)" },
    { text: "Get the medical certificate on the MEXT form" },
    { text: "Hand in or email the application to the Embassy before the deadline (last cycle: 19 May, 4:30 pm)" },
    { text: "Sit the written exams and interview (usually June)" },
  ],
  csc_china: [
    { text: "Read this year's Chinese Government Scholarship notice (Embassy of China in Kenya / Campus China)" },
    { text: "Choose English-taught engineering Bachelor's programmes at up to 3 universities" },
    { text: "Get 2 recommendation letters (teacher / principal, Moringa instructor)" },
    { text: "Get the Foreigner Physical Examination Form completed by a doctor" },
    { text: "Have scans of passport, KCSE certificate, result slip and leaving certificate", docs: ["passport", "kcse", "kcse_results", "leaving_cert"] },
    { text: "Write your study plan in your own words" },
    { text: "Apply online on the CSC portal and submit to the Embassy / university before the deadline" },
  ],
};

export const planEntry = (id: string): CalendarEntry | undefined => CALENDAR.find((e) => e.id === id);

/** Plans worth working on now: open, or opening within `days`. Soonest first. */
export function activePlans(now = new Date(), days = 60): CalendarEntry[] {
  return CALENDAR.filter((e) => PLANS[e.id] && (isOpen(e, now) || daysToOpen(e, now) <= days)).sort((a, b) => daysToOpen(a, now) - daysToOpen(b, now));
}

export function isDone(step: Step, i: number, done: number[], vault: string[]): boolean {
  return done.includes(i) || (!!step.docs && step.docs.every((d) => vault.includes(d)));
}

/** Days until the window closes (null if not open). */
export function daysToClose(e: CalendarEntry, now = new Date()): number | null {
  if (!isOpen(e, now)) return null;
  const [m, d] = e.closes.split("-").map(Number);
  let close = Date.UTC(now.getUTCFullYear(), m - 1, d, 23, 59);
  if (close < now.getTime()) close = Date.UTC(now.getUTCFullYear() + 1, m - 1, d, 23, 59);
  return Math.ceil((close - now.getTime()) / 86_400_000);
}

export function planText(e: CalendarEntry, done: number[], vault: string[], now = new Date()): string {
  const steps = PLANS[e.id];
  const n = steps.filter((s, i) => isDone(s, i, done, vault)).length;
  const left = daysToClose(e, now);
  return [
    `🎯 <b>${e.name}</b>`,
    `${n}/${steps.length} steps done${left !== null ? ` · about ${left} days left (typical deadline — confirm)` : ` · opens in ~${daysToOpen(e, now)} days`}`,
    ...steps.map((s, i) => `${isDone(s, i, done, vault) ? "✅" : "⬜"} ${i + 1}. ${s.text}`),
    "",
    "Tap a number when you've done that step (tap again to undo). Steps are typical — the official guide wins.",
  ].join("\n");
}

export function planButtons(e: CalendarEntry, done: number[], vault: string[]): InlineButton[][] {
  const steps = PLANS[e.id];
  const btns = steps.map((s, i) => ({ text: `${isDone(s, i, done, vault) ? "✅" : "⬜"} ${i + 1}`, callback_data: `pl:${e.id}:${i}` }));
  const rows: InlineButton[][] = [];
  for (let i = 0; i < btns.length; i += 5) rows.push(btns.slice(i, i + 5));
  rows.push([{ text: "🔗 Official page", url: e.url }]);
  return rows;
}

/** One line per active plan for the morning message: progress and the next step. */
export function focusLine(e: CalendarEntry, done: number[], vault: string[], now = new Date()): string {
  const steps = PLANS[e.id];
  const next = steps.findIndex((s, i) => !isDone(s, i, done, vault));
  const n = steps.filter((s, i) => isDone(s, i, done, vault)).length;
  const left = daysToClose(e, now);
  const when = left !== null ? `~${left} days left` : `opens in ~${daysToOpen(e, now)} days`;
  return next < 0
    ? `🎯 <b>${e.name}</b>: all ${steps.length} steps done 🎉 (${when})`
    : `🎯 <b>${e.name}</b> — ${n}/${steps.length} done, ${when}\n   Next: ${steps[next].text}  (/plan)`;
}
