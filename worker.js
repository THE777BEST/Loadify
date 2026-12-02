const { handleUpdate } = require("./lib/bot");
const { telegram, getMe } = require("./lib/telegram");

const TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
const POLL_TIMEOUT_SECONDS = 50;
const RETRY_DELAY_MS = 3000;
const MAX_RETRY_DELAY_MS = 30000;

let stopping = false;
let offset = 0;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function callTelegram(method, payload = {}, timeoutMs = 70000) {
  const response = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) {
    throw new Error(data.description || `Telegram ${method} failed: HTTP ${response.status}`);
  }
  return data.result;
}

async function pollOnce() {
  const updates = await callTelegram("getUpdates", {
    offset,
    timeout: POLL_TIMEOUT_SECONDS,
    allowed_updates: ["message"]
  }, (POLL_TIMEOUT_SECONDS + 15) * 1000);

  for (const update of updates || []) {
    if (stopping) break;
    try {
      await handleUpdate(update, TOKEN);
    } catch (error) {
      console.error(`[Loadify] Update ${update.update_id} failed:`, error?.stack || error);
    } finally {
      // Move past this update even if one message failed, so one bad update
      // cannot block all later messages forever.
      offset = Math.max(offset, Number(update.update_id) + 1);
    }
  }
}

async function main() {
  if (!TOKEN) {
    console.error("[Loadify] TELEGRAM_BOT_TOKEN is missing.");
    process.exitCode = 1;
    return;
  }

  const bot = await getMe(TOKEN);
  console.info(`[Loadify] Starting @${bot.username} on Railway; Node ${process.version}`);

  // Telegram cannot deliver updates to a webhook and getUpdates polling at
  // the same time. Preserve queued updates while switching to Railway polling.
  await callTelegram("deleteWebhook", { drop_pending_updates: false });
  console.info("[Loadify] Webhook cleared; long polling is active.");

  let retryDelay = RETRY_DELAY_MS;
  while (!stopping) {
    try {
      await pollOnce();
      retryDelay = RETRY_DELAY_MS;
    } catch (error) {
      console.error("[Loadify] Polling error:", error?.stack || error);
      if (!stopping) {
        await sleep(retryDelay);
        retryDelay = Math.min(MAX_RETRY_DELAY_MS, retryDelay * 2);
      }
    }
  }
  console.info("[Loadify] Polling stopped.");
}

function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.info(`[Loadify] ${signal} received; shutting down.`);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

main().catch(error => {
  console.error("[Loadify] Fatal startup error:", error?.stack || error);
  process.exitCode = 1;
});
