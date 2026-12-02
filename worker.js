#!/usr/bin/env node
/*
 * Loadify persistent Telegram worker for a VPS.
 * Uses long polling; no browser visits or public webhook are required.
 *
 * Setup:
 *   npm install
 *   cp .env.example .env
 *   # set TELEGRAM_BOT_TOKEN in .env
 *   npm start
 */
const fs = require("node:fs");
const path = require("node:path");

function loadEnvFile(file) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch { return; }
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim().replace(/^export\s+/, "");
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile(path.join(__dirname, ".env"));

const { telegram, getMe } = require("./lib/telegram");
const { handleUpdate } = require("./lib/bot");

const POLL_TIMEOUT_SECONDS = 50;
const MAX_PARALLEL_JOBS = Math.max(1, Number(process.env.LOCAL_MAX_PARALLEL) || 2);

let stopping = false;
let running = 0;
const waiting = [];

function acquireSlot() {
  if (running < MAX_PARALLEL_JOBS) {
    running += 1;
    return Promise.resolve();
  }
  return new Promise(resolve => waiting.push(resolve));
}

function releaseSlot() {
  const next = waiting.shift();
  if (next) next();
  else running -= 1;
}

async function processUpdate(update, token) {
  await acquireSlot();
  try {
    await handleUpdate(update, token);
  } catch (error) {
    console.error("[Loadify] Update failed:", error?.stack || error);
  } finally {
    releaseSlot();
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    console.error("TELEGRAM_BOT_TOKEN topilmadi. .env faylga yozing.");
    process.exit(1);
  }

  let me;
  try {
    me = await getMe(token);
  } catch (error) {
    console.error(`Telegram tokeni noto‘g‘ri yoki internet yo‘q: ${error?.message || error}`);
    process.exit(1);
  }

  // Telegram cannot use webhook and getUpdates polling at the same time.
  // Starting the VPS worker switches the bot to polling mode.
  await telegram(token, "deleteWebhook", { drop_pending_updates: false });

  const via = process.env.YTDLP_PROXY?.trim() ? "proxy orqali" : "VPS IP orqali";
  console.info(`[Loadify] @${me.username} VPS worker ishga tushdi, YouTube ${via}. Ctrl+C bilan to‘xtatish mumkin.`);

  let offset = 0;
  let failures = 0;
  while (!stopping) {
    try {
      const updates = await telegram(token, "getUpdates", {
        offset,
        timeout: POLL_TIMEOUT_SECONDS,
        allowed_updates: ["message"]
      });
      failures = 0;
      for (const update of updates) {
        offset = update.update_id + 1;
        void processUpdate(update, token);
      }
    } catch (error) {
      failures += 1;
      const delay = Math.min(30000, 1000 * 2 ** Math.min(failures, 5));
      console.warn(`[Loadify] getUpdates xatosi (${error?.message || error}); ${Math.round(delay / 1000)} soniyadan keyin qayta uriniladi.`);
      await sleep(delay);
    }
  }
}

function shutdown() {
  if (stopping) {
    console.error("[Loadify] Majburiy to‘xtatish.");
    process.exit(1);
  }
  stopping = true;
  console.info("\n[Loadify] To‘xtatilmoqda…");
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

main().catch(error => {
  console.error("[Loadify] Fatal:", error?.stack || error);
  process.exit(1);
});
