/**
 * The ONE daily message, 08:00 Nairobi (EAT): new leads (top 8), deadline reminders, scholarship
 * calendar, and on Sundays the weekly summary. Telegram caps a message at 4096 characters, so a long
 * day is sent as consecutive parts of the same message. Nothing else texts you on a schedule;
 * the bot only answers when you message or tap it.
 */
import { settings } from "../lib/config.js";
import { log } from "../lib/log.js";
import { Store } from "../db/store.js";
import { sendMessage } from "../telegram/api.js";
import { esc } from "../telegram/format.js";
import { chunks, leadButtons, leadText } from "../telegram/morning.js";
import { calendarLines, reminderLines, weeklyLines } from "./alerts.js";
import { activePlans, focusLine } from "../apply/plans.js";
import { statsLine, type RunStats } from "../pipeline/why.js";
import type { StoredDoc } from "../vault/docs.js";

const SEND_AT_UTC_HOUR = 5; // 08:00 EAT

const nairobiDate = (now = new Date()) => new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);

async function main() {
  const store = new Store();
  if (await store.isPaused()) return log.info("paused");

  // GitHub starts scheduled jobs early or late; wait for 08:00 if early, and send once per day.
  const now = new Date();
  const target = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), SEND_AT_UTC_HOUR);
  if (process.env.GITHUB_EVENT_NAME === "schedule" && now.getTime() < target) await new Promise((r) => setTimeout(r, target - now.getTime()));
  const today = nairobiDate();
  if (process.env.GITHUB_EVENT_NAME === "schedule" && (await store.getSetting<string>("last_morning")) === today) return log.info("already sent today");

  const rows = await store.digestCandidates(settings.digestSize);
  const date = new Date().toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi", weekday: "long", day: "numeric", month: "long" });
  const sunday = new Date(Date.now() + 3 * 3_600_000).getUTCDay() === 0;
  const daily = (await store.getSetting<{ date: string; error: string }>("last_daily_error")) ?? null;
  const run = ((await store.getSetting<RunStats[]>("runs")) ?? []).find((r) => r.date === today);
  // Today's focus: the next step of each scholarship plan that is open or opens within 3 weeks.
  const vault = Object.values((await store.getSetting<Record<string, StoredDoc>>("documents")) ?? {}).map((d) => d.type);
  const focus: string[] = [];
  for (const e of activePlans(new Date(), 21)) focus.push(focusLine(e, (await store.getSetting<number[]>(`plan:${e.id}`)) ?? [], vault));

  const sections = [
    `☀️ <b>Good morning — ${date}</b>`,
    rows.length ? `🎯 <b>${rows.length} new lead${rows.length === 1 ? "" : "s"}</b>, best first (buttons at the bottom):` : "🎯 No new leads that pass all your filters today.",
    ...rows.map((r, i) => leadText(r, i + 1)),
    run ? statsLine(run) : "",
    focus.length ? ["📌 <b>Today's focus</b>", ...focus].join("\n") : "",
    (await reminderLines(store)).join("\n"),
    (await calendarLines(store)).join("\n\n"),
    sunday ? (await weeklyLines(store)).join("\n") : "",
    daily && daily.date === today ? `🚨 This morning's search failed: <code>${esc(daily.error.slice(0, 200))}</code>` : "",
  ].filter(Boolean);

  const parts = chunks(sections);
  for (const [i, part] of parts.entries()) {
    await sendMessage(part, i === parts.length - 1 && rows.length ? leadButtons(rows) : undefined);
  }
  if (rows.length) await store.markDigested(rows.map((r) => r.key));
  await store.setSetting("last_morning", today);
}

main().catch((e) => {
  log.error("morning message failed", { err: String(e) });
  process.exit(1);
});
