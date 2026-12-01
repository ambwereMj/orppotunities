/**
 * Runs every 3 hours: instant alerts, deadline reminders (14/7/3/1 days for saved items),
 * broken-source alerts, and the Sunday-evening weekly summary.
 */
import { aiEnabled, loadManualChecks, settings } from "../lib/config.js";
import { log } from "../lib/log.js";
import { Store } from "../db/store.js";
import { daysUntil } from "../pipeline/eligibility.js";
import { sendMessage } from "../telegram/api.js";
import { deadlineText, esc, formatOpp, oppButtons } from "../telegram/format.js";
import { CALENDAR, cycleKey, daysToOpen, isOpen, windowText, type CalendarEntry } from "../pipeline/calendar.js";
import { TRACK_LABEL } from "../lib/track.js";

const calLine = (e: CalendarEntry) => `• <a href="${esc(e.url)}">${esc(e.name)}</a> — ${windowText(e)}`;

export function calendarText(now = new Date()): string {
  const rows = [...CALENDAR].sort((a, b) => daysToOpen(a, now) - daysToOpen(b, now));
  return [
    "📅 <b>Scholarship calendar</b> (typical windows — always confirm on the official page)",
    ...rows.map((e) => `${calLine(e)}${isOpen(e, now) ? " 🟢 <b>open now</b>" : ` (opens in ~${daysToOpen(e, now)} days)`}\n   ${esc(e.note)}`),
  ].join("\n");
}

/** One message when a programme is ~3 weeks from opening, and one when its window opens. */
async function calendarReminders(store: Store, now = new Date()) {
  for (const e of CALENDAR) {
    if (e.opens === "01-01" && e.closes === "12-31") continue; // rolling: listed weekly instead
    const stage = isOpen(e, now) ? "open" : daysToOpen(e, now) <= 21 ? "soon" : null;
    if (!stage) continue;
    const key = cycleKey(e, stage, now);
    if (await store.getSetting(key)) continue;
    await sendMessage(
      [
        stage === "open" ? `📅 <b>Window open now: ${esc(e.name)}</b>` : `📅 <b>Opening in ~${daysToOpen(e, now)} days: ${esc(e.name)}</b>`,
        `${esc(e.country)} · ${windowText(e)} — confirm the exact dates on the official page.`,
        TRACK_LABEL[e.track],
        esc(e.note),
        `<a href="${esc(e.url)}">Official page</a>`,
      ].join("\n"),
    );
    await store.setSetting(key, { sent: now.toISOString() });
  }
}

export async function sendInstantAlerts(store: Store) {
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await store.db
    .from("opportunities")
    .select("*")
    .is("alerted_at", null)
    .is("digested_at", null)
    .eq("status", "found")
    .eq("verdict", "eligible") // "check" items wait for the digest instead of interrupting you
    .or(`score.gte.${settings.instantAlertScore},and(deadline.gte.${today},deadline.lte.${new Date(Date.now() + settings.urgentDays * 86_400_000).toISOString().slice(0, 10)})`);
  if (error) throw new Error(JSON.stringify(error));
  for (const row of data ?? []) {
    const urgent = row.deadline && daysUntil(row.deadline) <= settings.urgentDays;
    await sendMessage(`${urgent ? "⏰ <b>Closing soon</b>" : "🔥 <b>High match</b>"}\n\n${formatOpp(row)}`, oppButtons(row.key, row.official_url));
    await store.markAlerted(row.key);
    await store.markDigested([row.key]);
  }
}

const REMINDER_DAYS = [14, 7, 3, 1];

async function deadlineReminders(store: Store) {
  const rows = await store.deadlinesWithin(14);
  for (const row of rows) {
    const d = daysUntil(row.deadline!);
    // Smallest threshold this item has crossed, sent once.
    const due = REMINDER_DAYS.filter((t) => d <= t).pop();
    if (due === undefined || (await store.reminderSent(row.key, due))) continue;
    await sendMessage(
      `⏰ <b>Reminder: ${d <= 1 ? "due tomorrow or today" : `${d} days left`}</b>\n<b>${esc(row.title)}</b>\nStatus: ${row.status}${row.blocking ? `\nBlocking: ${esc(row.blocking)}` : ""}\n${deadlineText(row)}\n<a href="${esc(row.official_url)}">Official page</a>`,
    );
    await store.recordReminder(row.key, due);
  }
}

async function brokenSourceAlert(store: Store) {
  const today = new Date().toISOString().slice(0, 10);
  if ((await store.getSetting<string>("last_health_alert")) === today) return;
  const broken = await store.brokenSources(3);
  if (broken.length) {
    await sendMessage(`🛠 These sources failed or returned nothing for 3+ days:\n${broken.map((b) => `• ${b}`).join("\n")}\nI'll keep trying; you can switch them off in sources.yaml.`);
  }
  await store.setSetting("last_health_alert", today);
}

async function weeklySummary(store: Store) {
  const now = new Date();
  // Sunday 19:00+ Nairobi (UTC+3).
  const nairobi = new Date(now.getTime() + 3 * 3_600_000);
  if (nairobi.getUTCDay() !== 0 || nairobi.getUTCHours() < 19) return;
  const week = nairobi.toISOString().slice(0, 10);
  if ((await store.getSetting<string>("last_weekly")) === week) return;
  const s = await store.weeklyStats();
  const spent = await store.aiSpentThisMonth();
  await sendMessage(
    [
      "📊 <b>Weekly summary</b>",
      `Found this week: ${s.found_this_week ?? 0}`,
      `Saved: ${s.saved ?? 0} · Preparing: ${s.preparing ?? 0} · Waiting on you: ${s.waiting_on_me ?? 0}`,
      `Submitted: ${s.submitted ?? 0} · Interview: ${s.interview ?? 0} · Results: ${s.result ?? 0}`,
      ...(await maybeList(store)),
      ...upcoming(),
      ...(await refereeNudge()),
      ...manualChecks(),
      aiEnabled() ? `AI spend this month: $${spent.toFixed(2)} of $${settings.aiMonthlyCapUsd}` : "Mode: free (no AI, $0)",
    ].join("\n"),
  );
  await store.setSetting("last_weekly", week);
}

/** "Maybe" items: might fit, but something needs confirming. Listed once, never in the daily digest. */
async function maybeList(store: Store): Promise<string[]> {
  const rows = await store.maybes(8);
  if (!rows.length) return [];
  await store.markDigested(rows.map((r) => r.key));
  return [
    "",
    "🤔 <b>Maybe</b> (not in the daily list because something needs confirming):",
    ...rows.map((r) => `• <a href="${esc(r.official_url)}">${esc(r.title)}</a> — ${esc(r.eligibility.reasons.filter((x) => /confirm|check|not stated|unclear/i.test(x)).slice(0, 2).join("; ") || "check details")}`),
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

export async function runHourly() {
  const store = new Store();
  if (await store.isPaused()) return log.info("paused");
  await sendInstantAlerts(store);
  await deadlineReminders(store);
  await calendarReminders(store);
  await brokenSourceAlert(store);
  await weeklySummary(store);
}
