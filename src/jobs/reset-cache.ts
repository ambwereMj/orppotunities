/**
 * reset-cache: clears the finder's cache so improved rules re-check everything
 *   (seen_urls + untouched opportunities). Saved items, feedback and settings stay.
 * reset-all ("--all"): begin afresh — removes every opportunity (incl. saved/tracker items),
 *   feedback, learned ranking weights, reminders and bot state.
 *   KEPT: your documents vault, profile, Telegram registration and the pause switch.
 * Run from GitHub Actions → Opportunity Agent → Run workflow.
 */
import { Store } from "../db/store.js";
import { log } from "../lib/log.js";

const KEEP_SETTINGS = ["owner_chat_id", "documents", "profile_enc", "paused"];

async function main() {
  const { db } = new Store();
  const all = process.argv.includes("--all");
  const check = (r: { error: unknown }) => {
    if (r.error) throw new Error(JSON.stringify(r.error));
  };

  check(await db.from("seen_urls").delete().neq("url_hash", ""));

  if (all) {
    check(await db.from("reminders_sent").delete().neq("opp_key", ""));
    check(await db.from("feedback").delete().neq("opp_key", ""));
    check(await db.from("weights").delete().neq("key", ""));
    check(await db.from("opportunities").delete().neq("key", ""));
    const s = await db.from("agent_settings").select("key");
    check(s);
    const drop = (s.data ?? []).map((r: { key: string }) => r.key).filter((k) => !KEEP_SETTINGS.includes(k) && !k.startsWith("upload:"));
    if (drop.length) check(await db.from("agent_settings").delete().in("key", drop));
    log.info("reset all: starting afresh", { settingsRemoved: drop.length });
    return;
  }

  const fb = await db.from("feedback").select("opp_key");
  check(fb);
  const keep = new Set((fb.data ?? []).map((r: { opp_key: string }) => r.opp_key));
  const cand = await db.from("opportunities").select("key").eq("status", "found").is("digested_at", null).is("alerted_at", null);
  check(cand);
  const keys = (cand.data ?? []).map((r: { key: string }) => r.key).filter((k) => !keep.has(k));
  for (let i = 0; i < keys.length; i += 100) check(await db.from("opportunities").delete().in("key", keys.slice(i, i + 100)));
  log.info("cache cleared", { opportunitiesRemoved: keys.length });
}

main().catch((e) => {
  log.error("reset failed", { err: String(e) });
  process.exit(1);
});
