/** Manual run of the 08:00 message (GitHub Actions → Run workflow → digest). Always sends. */
import { log } from "../lib/log.js";
import { sendMorning } from "./morning-core.js";

sendMorning({ force: true })
  .then((r) => log.info("morning message", { result: r }))
  .catch((e) => {
    log.error("morning message failed", { err: String(e) });
    process.exit(1);
  });
