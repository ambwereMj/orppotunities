/**
 * Daily finder (05:00 Nairobi): sources -> dedupe -> pre-filter -> verify on official page ->
 * eligibility/scam/payout -> rank -> store. Silent: the 08:00 message (digest.ts) reports everything.
 */
import { loadProfile, loadSources, settings } from "../lib/config.js";
import { Budget, BudgetExceeded } from "../lib/ai.js";
import { log } from "../lib/log.js";
import { Store } from "../db/store.js";
import { fetchAll } from "../sources/index.js";
import { dedupeLeads, hash, normalizeUrl } from "../pipeline/dedupe.js";
import { prefilter, roundRobin } from "../pipeline/prefilter.js";
import { pool, processLead } from "../pipeline/process.js";
import type { Opportunity } from "../types.js";
import { runStats, type RunStats } from "../pipeline/why.js";

async function main() {
  const profile = loadProfile();
  const sources = loadSources();
  const store = settings.dryRun ? null : new Store();

  if (store && (await store.isPaused())) {
    log.info("agent paused — exiting");
    return;
  }
  // GitHub runs this at three times a day because it often delays or drops scheduled jobs;
  // only the first one that actually starts does the search.
  const last = store ? await store.getSetting<string>("last_search_at") : null;
  if (process.env.GITHUB_EVENT_NAME === "schedule" && last && Date.now() - Date.parse(last) < 12 * 3_600_000) {
    log.info("searched less than 12 hours ago — skipping", { last });
    return;
  }

  const budget = new Budget(store ? await store.aiSpentThisMonth() : 0);
  const weights = store ? await store.weights() : {};

  const { leads, runs } = await fetchAll(sources);
  await store?.recordSourceHealth(runs);
  log.info("fetched", { leads: leads.length, sources: runs.length, failed: runs.filter((r) => !r.ok).length });

  const unique = dedupeLeads(leads);
  // Programme pages (recheck) get a new "seen" key every week, so a call that opens later is noticed.
  const week = `${new Date().getUTCFullYear()}-w${Math.ceil(((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7)}`;
  const hashOf = (l: { url: string; recheck?: boolean }) => hash(normalizeUrl(l.url) + (l.recheck ? `#${week}` : ""));
  const seen = store ? await store.seenHashes(unique.map(hashOf)) : new Set<string>();
  const fresh = unique.filter((l) => !seen.has(hashOf(l)));

  const pre = fresh.map((l) => ({ l, r: prefilter(l) }));
  await store?.markSeen(pre.filter((p) => !p.r.keep).map((p) => ({ url_hash: hashOf(p.l), url: p.l.url, outcome: "prefiltered" })));
  // Round-robin across sources (max 12 each) so one big source cannot use up the whole run.
  const candidates = roundRobin(pre.filter((p) => p.r.keep).map((p) => p.l), 12, settings.maxExtractionsPerRun);
  log.info("candidates", { unique: unique.length, fresh: fresh.length, toVerify: candidates.length });

  const stored: Opportunity[] = [];
  const errorsByHost = new Map<string, number>();
  let budgetHit = false;
  await pool(candidates, 4, async (lead) => {
    if (budgetHit) return;
    try {
      const out = await processLead(lead, profile, budget, weights);
      if (out.kind === "stored") {
        stored.push(out.opp);
        if (store) await store.upsertOpportunity(out.opp);
        await store?.markSeen([{ url_hash: hashOf(lead), url: lead.url, outcome: out.opp.eligibility.verdict === "ineligible" ? "ineligible" : "stored", opp_key: out.opp.key }]);
      } else {
        // Errors are not marked seen so they are retried tomorrow.
        if (out.kind !== "error") await store?.markSeen([{ url_hash: hashOf(lead), url: lead.url, outcome: out.kind }]);
        log.debug("lead skipped", { url: lead.url, ...out });
        if (out.kind === "error") {
          const host = new URL(lead.url).hostname.replace(/^www\./, "").split(".").slice(-2).join(".");
          const k = `${host}: ${out.reason.slice(0, 60)}`;
          errorsByHost.set(k, (errorsByHost.get(k) ?? 0) + 1);
        }
      }
    } catch (e) {
      if (e instanceof BudgetExceeded) budgetHit = true;
      else log.error("lead failed", { url: lead.url, err: String(e) });
    }
  });

  if (errorsByHost.size) log.info("page errors (retried tomorrow)", Object.fromEntries(errorsByHost));
  await store?.recordAiCost("daily", budget.spentRun);
  if (budgetHit) {
    log.warn(
      `AI budget reached ($${budget.spentThisMonth.toFixed(2)} of $${budget.cap}). Verification stopped for this month; already-found items still get reminders. Raise AI_MONTHLY_CAP_USD to continue.`,
    );
  }

  const shown = stored.filter((o) => o.eligibility.verdict !== "ineligible");
  log.info("done", { stored: stored.length, shown: shown.length, aiUsd: budget.spentRun.toFixed(4), monthUsd: budget.spentThisMonth.toFixed(2) });

  if (store) {
    // Daily numbers for the 08:00 message and the Sunday summary (last 14 days kept).
    const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
    const stats = runStats(today, fresh.length, pre.filter((p) => !p.r.keep).length, stored);
    const runs = ((await store.getSetting<RunStats[]>("runs")) ?? []).filter((r) => r.date !== today);
    await store.setSetting("runs", [...runs, stats].slice(-14));
    await store.setSetting("last_search_at", new Date().toISOString());
  }

  if (settings.dryRun) {
    for (const o of shown.sort((a, b) => b.scored.score - a.scored.score).slice(0, 15)) {
      console.log(`${o.scored.score}\t${o.eligibility.verdict}\t${o.extracted.title}\t${o.extracted.officialUrl}`);
    }
    return;
  }
  // No message here: everything goes into the single 08:00 message.
}

main().catch(async (e) => {
  log.error("daily job crashed", { err: String(e), stack: (e as Error).stack });
  // Reported in the 08:00 message instead of a separate text.
  try {
    const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
    await new Store().setSetting("last_daily_error", { date: today, error: String(e).slice(0, 300) });
  } catch {}
  process.exit(1);
});
