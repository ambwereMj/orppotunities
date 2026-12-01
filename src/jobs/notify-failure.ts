/**
 * Runs only when a scheduled job fails (GitHub Actions `if: failure()`), so a broken morning never
 * goes unnoticed. This is the one exception to "one message a day", and it only happens on errors.
 */
import { sendMessage } from "../telegram/api.js";
import { log } from "../lib/log.js";

const job = process.argv[2] ?? "a job";
const run = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null;
const what: Record<string, string> = {
  digest: "Your 08:00 message failed to send. The 09:20 backup will try again",
  daily: "This morning's search failed; tomorrow's run retries everything it missed",
};

sendMessage(`🚨 ${what[job] ?? `The ${job} job failed`}.${run ? `\n<a href="${run}">Details on GitHub</a>` : ""}`).catch((e) => {
  log.error("could not send failure notice", { err: String(e) });
});
