/**
 * The ONE daily message, 08:00 Nairobi (EAT): new leads (top 8), search numbers, today's focus,
 * deadline reminders, scholarship calendar, and on Sundays the weekly summary.
 *
 * Triggered at 08:00 by a Supabase timer (pg_cron) calling api/morning on Vercel, with a Vercel
 * cron in the 09:00 hour as a backup. Sent at most once per day whatever calls it.
 */
import { settings } from "../lib/config.js";
import { Store } from "../db/store.js";
import { sendMessage } from "../telegram/api.js";
import { esc } from "../telegram/format.js";
import { chunks, leadButtons, leadText } from "../telegram/morning.js";
import { calendarLines, reminderLines, weeklyLines } from "./alerts.js";
import { activePlans, focusLine } from "../apply/plans.js";
import { statsLine, type RunStats } from "../pipeline/why.js";
import type { StoredDoc } from "../vault/docs.js";

export const nairobiDate = (now = new Date()) => new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);

/** Returns what happened: "sent", "already sent today" or "paused". `force` sends even if already sent. */
export async function sendMorning(opts: { force?: boolean } = {}, store = new Store()): Promise<string> {
  if (await store.isPaused()) return "paused";
  const today = nairobiDate();
  if (!opts.force && (await store.getSetting<string>("last_morning")) === today) return "already sent today";
  // Claim the day first, so two triggers close together can't both send.
  const previous = await store.getSetting<string>("last_morning");
  await store.setSetting("last_morning", today);

  try {
    const rows = await store.digestCandidates(settings.digestSize);
    const date = new Date().toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi", weekday: "long", day: "numeric", month: "long" });
    const sunday = new Date(Date.now() + 3 * 3_600_000).getUTCDay() === 0;
    const daily = (await store.getSetting<{ date: string; error: string }>("last_daily_error")) ?? null;
    const run = ((await store.getSetting<RunStats[]>("runs")) ?? []).at(-1);
    const lastSearch = await store.getSetting<string>("last_search_at");
    const searchAgeH = lastSearch ? (Date.now() - Date.parse(lastSearch)) / 3_600_000 : Infinity;
    const vault = Object.values((await store.getSetting<Record<string, StoredDoc>>("documents")) ?? {}).map((d) => d.type);
    const focus: string[] = [];
    for (const e of activePlans(new Date(), 21)) focus.push(focusLine(e, (await store.getSetting<number[]>(`plan:${e.id}`)) ?? [], vault));

    const sections = [
      `☀️ <b>Good morning — ${date}</b>`,
      rows.length ? `🎯 <b>${rows.length} new lead${rows.length === 1 ? "" : "s"}</b>, best first (buttons at the bottom):` : "🎯 No new leads that pass all your filters today.",
      ...rows.map((r, i) => leadText(r, i + 1)),
      run && searchAgeH < 30 ? statsLine(run) : "",
      searchAgeH >= 30
        ? `⏳ The search hasn't run for ${Number.isFinite(searchAgeH) ? `${Math.round(searchAgeH)} hours` : "a while"} (GitHub delays its scheduled jobs at busy times). It will catch up; nothing is lost.`
        : "",
      focus.length ? ["📌 <b>Today's focus</b>", ...focus].join("\n") : "",
      (await reminderLines(store)).join("\n"),
      (await calendarLines(store)).join("\n\n"),
      sunday ? (await weeklyLines(store)).join("\n") : "",
      daily && daily.date >= nairobiDate(new Date(Date.now() - 86_400_000)) ? `🚨 The last search failed: <code>${esc(daily.error.slice(0, 200))}</code>` : "",
    ].filter(Boolean);

    const parts = chunks(sections);
    for (const [i, part] of parts.entries()) {
      const r = await sendMessage(part, i === parts.length - 1 && rows.length ? leadButtons(rows) : undefined);
      if (!r.ok) throw new Error("Telegram refused the message");
    }
    if (rows.length) await store.markDigested(rows.map((r) => r.key));
    return "sent";
  } catch (e) {
    await store.setSetting("last_morning", previous ?? "none"); // let the backup trigger try again
    throw e;
  }
}
