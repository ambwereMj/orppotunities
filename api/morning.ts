import type { VercelRequest, VercelResponse } from "@vercel/node";
import { timingSafeEqual } from "node:crypto";
import { sendMorning } from "../src/jobs/morning-core.js";

/**
 * Sends the 08:00 message. Called by the Supabase timer at 08:00 EAT and by the Vercel cron
 * (09:00 hour) as a backup; both send `Authorization: Bearer <CRON_SECRET>`. Sends once per day.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET ?? "";
  const got = String(req.headers.authorization ?? "");
  const want = `Bearer ${secret}`;
  if (!secret || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) return res.status(401).end();
  try {
    const result = await sendMorning();
    return res.status(200).json({ ok: true, result });
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "morning message failed", err: String(e) }));
    return res.status(500).json({ ok: false });
  }
}
