/** Pieces of the single 08:00 message (pure functions, tested). */
import type { OppRow } from "../db/store.js";
import type { InlineButton } from "./api.js";
import { deadlineText, esc } from "./format.js";
import { TRACK_LABEL } from "../lib/track.js";

export function leadText(row: OppRow, i: number): string {
  const x = row.extracted;
  const money = row.type === "remote_work" ? (x.pay.value ?? "Paid") : row.funding === "full" ? "Fully funded" : (x.pay.value ?? row.funding ?? "");
  const notes = row.eligibility.reasons.filter((r) => /^(Destination|Kenya-based|Part-time|Funds travel|⚠️)/.test(r));
  return [
    `<b>${i}. ${esc(row.title)}</b>`,
    `${esc(row.provider ?? "")}${money ? ` · 💰 ${esc(money)}` : ""} · ⏰ ${esc(deadlineText(row))}`,
    ...(row.eligibility.track && row.type !== "remote_work" ? [TRACK_LABEL[row.eligibility.track]] : []),
    ...notes.map(esc),
    ...(row.flagged ? [`⚠️ ${esc(row.scam.reasons.join("; "))}`] : []),
    `<a href="${esc(row.official_url)}">Official page</a>`,
  ].join("\n");
}

export function leadButtons(rows: OppRow[]): InlineButton[][] {
  return rows.map((r, i) => [
    { text: `✅ ${i + 1} Apply`, callback_data: `apply:${r.key}` },
    { text: `💾 ${i + 1} Save`, callback_data: `save:${r.key}` },
    { text: `🚫 ${i + 1}`, callback_data: `ni:${r.key}` },
  ]);
}

/** Split into Telegram-sized parts on section boundaries. */
export function chunks(sections: string[], max = 3900): string[] {
  const out: string[] = [];
  let cur = "";
  for (const s of sections) {
    if (cur && cur.length + s.length + 2 > max) {
      out.push(cur);
      cur = "";
    }
    cur = cur ? `${cur}\n\n${s}` : s.slice(0, max);
  }
  if (cur) out.push(cur);
  return out;
}

