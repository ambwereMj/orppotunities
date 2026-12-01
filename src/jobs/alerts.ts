/**
 * Sections of the ONE daily 8:00 (Nairobi) message: deadline reminders, scholarship calendar,
 * and on Sundays the weekly summary. Nothing in this file sends a message by itself.
 */
import { aiEnabled, loadManualChecks, settings } from "../lib/config.js";
import type { Store } from "../db/store.js";
import { daysUntil } from "../pipeline/eligibility.js";
import { esc } from "../telegram/format.js";
import { CALENDAR, cycleKey, daysToOpen, isOpen, windowText, type CalendarEntry } from "../pipeline/calendar.js";
import { TRACK_LABEL } from "../lib/track.js";
import type { RunStats } from "../pipeline/why.js";

/** "This week: 900 listings checked → 120 pages read → 4 leads" (proof the agent is working). */
export function weekRuns(runs: RunStats[] | null): string[] {
  const week = (runs ?? []).slice(-7);
  if (!week.length) return [];
  const sum = (k: "listings" | "read" | "leads" | "maybes") => week.reduce((a, r) => a + r[k], 0);
  return [`Checked this week: ${sum("listings")} new listings → ${sum("read")} official pages read → ${sum("leads")} leads, ${sum("maybes")} maybes`];
}

const calLine = (e: CalendarEntry) => `• <a href="${esc(e.url)}">${esc(e.name)}</a> — ${windowText(e)}`;

/** Full calendar (the /calendar command). */
export function calendarText(now = new Date()): string {
  const rows = [...CALENDAR].sort((a, b) => daysToOpen(a, now) - daysToOpen(b, now));
  return [
    "📅 <b>Scholarship calendar</b> (typical windows — always confirm on the official page)",
    ...rows.map((e) => `${calLine(e)}${isOpen(e, now) ? " 🟢 <b>open now</b>" : ` (opens in ~${daysToOpen(e, now)} days)`}\n   ${esc(e.note)}`),
  ].join("\n");
}

/** A note when a programme is ~3 weeks from opening, and when its window opens (once each per cycle). */
export async function calendarLines(store: Store, now = new Date()): Promise<string[]> {
  const out: string[] = [];
  for (const e of CALENDAR) {
    if (e.opens === "01-01" && e.closes === "12-31") continue; // rolling: listed in /calendar
    const stage = isOpen(e, now) ? "open" : daysToOpen(e, now) <= 21 ? "soon" : null;
    if (!stage) continue;
    const key = cycleKey(e, stage, now);
    if (await store.getSetting(key)) continue;
    out.push(
      [
        stage === "open" ? `🟢 <b>Window open now: ${esc(e.name)}</b>` : `🔜 <b>Opening in ~${daysToOpen(e, now)} days: ${esc(e.name)}</b>`,
        `${esc(e.country)} · ${windowText(e)} — confirm exact dates on the official page.`,
        TRACK_LABEL[e.track],
        esc(e.note),
        `<a href="${esc(e.url)}">Official page</a>`,
      ].join("\n"),
    );
    await store.setSetting(key, { sent: now.toISOString() });
  }
  return out.length ? ["📅 <b>Scholarship calendar</b>", ...out] : [];
}

const REMINDER_DAYS = [14, 7, 3, 1];

/** Saved items crossing 14/7/3/1 days before their deadline (each threshold mentioned once). */
export async function reminderLines(store: Store): Promise<string[]> {
  const out: string[] = [];
  for (const row of await store.deadlinesWithin(14)) {
    const d = daysUntil(row.deadline!);
    const due = REMINDER_DAYS.filter((t) => d <= t).pop();
    if (due === undefined || (await store.reminderSent(row.key, due))) continue;
    out.push(
      `• <b>${esc(row.title)}</b> — ${d <= 1 ? "due today/tomorrow" : `${d} days left`} (${esc(row.status)})` +
        `${row.blocking ? `\n   Blocking: ${esc(row.blocking)}` : ""}\n   <a href="${esc(row.official_url)}">Official page</a>`,
    );
    await store.recordReminder(row.key, due);
  }
  return out.length ? ["⏰ <b>Deadlines</b>", ...out] : [];
}

/** Sunday section: the week in numbers, the "maybe" list, sites to check by hand, health. */
export async function weeklyLines(store: Store): Promise<string[]> {
  const s = await store.weeklyStats();
  const spent = await store.aiSpentThisMonth();
  const broken = await store.brokenSources(3);
  return [
    "📊 <b>Weekly summary</b>",
    ...weekRuns(await store.getSetting<RunStats[]>("runs")),
    `Found this week: ${s.found_this_week ?? 0}`,
    `Saved: ${s.saved ?? 0} · Preparing: ${s.preparing ?? 0} · Waiting on you: ${s.waiting_on_me ?? 0}`,
    `Submitted: ${s.submitted ?? 0} · Interview: ${s.interview ?? 0} · Results: ${s.result ?? 0}`,
    ...(await maybeList(store)),
    ...upcoming(),
    ...(await refereeNudge()),
    ...manualChecks(),
    ...(broken.length ? ["", `🛠 Sources failing for 3+ days (I keep retrying): ${broken.map(esc).join(", ")}`] : []),
    aiEnabled() ? `AI spend this month: $${spent.toFixed(2)} of $${settings.aiMonthlyCapUsd}` : "Mode: free (no AI, $0)",
  ];
}

/** "Maybe" items: might fit, but something needs confirming. Listed once, never in the daily list. */
async function maybeList(store: Store): Promise<string[]> {
  const rows = await store.maybes(8);
  if (!rows.length) return [];
  await store.markDigested(rows.map((r) => r.key));
  return [
    "",
    "🤔 <b>Maybe</b> (not in the daily list because something needs confirming):",
    ...rows.map(
      (r) =>
        `• <a href="${esc(r.official_url)}">${esc(r.title)}</a> — ${esc(r.eligibility.reasons.filter((x) => /confirm|check|not stated|unclear/i.test(x)).slice(0, 2).join("; ") || "check details")}`,
    ),
  ];
}

/** Calendar entries open now or opening within 60 days. */
function upcoming(now = new Date()): string[] {
  const soon = CALENDAR.filter((e) => daysToOpen(e, now) <= 60);
  return soon.length ? ["", "📅 <b>Open now / opening soon</b> (/calendar for all):", ...soon.map((e) => `${calLine(e)}${isOpen(e, now) ? " 🟢" : ""}`)] : [];
}

/** Sites that forbid or block bots: a weekly list of links to check by hand. */
function manualChecks(): string[] {
  try {
    const list = loadManualChecks();
    if (!list.length) return [];
    const names: Record<string, string> = {
      afterschoolafrica: "AfterSchoolAfrica scholarships",
      remotive: "Remotive remote dev jobs",
      safaricom_careers: "Safaricom careers",
      kplc_careers: "Kenya Power careers",
      mext_kenya: "MEXT (Japan) scholarships – Kenya embassy",
      gks_korea: "Global Korea Scholarship (opens ~Sep)",
    };
    return ["", "👀 <b>Check these yourself</b> (they don't allow bots):", ...list.map((m) => `• <a href="${esc(m.url)}">${esc(names[m.id] ?? m.id)}</a>`)];
  } catch {
    return [];
  }
}

/** Reminder until an academic referee is on the profile (scholarships usually need one). */
async function refereeNudge(): Promise<string[]> {
  try {
    const { loadProfile } = await import("../lib/config.js");
    const p = loadProfile();
    const academic = p.referees.some((r) => /lecturer|professor|instructor|teacher|principal|dr\.?\b|tutor|dean|head of department/i.test(`${r.name} ${r.occupation ?? ""}`));
    return academic ? [] : ["", "🎓 Reminder: add an academic referee (a secondary-school teacher or principal, or a Moringa instructor). Most scholarships need one."];
  } catch {
    return [];
  }
}
