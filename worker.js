"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { handleUpdate } = require("./lib/bot");
const { getMe } = require("./lib/telegram");
const { readOffset, processBatch } = require("./lib/poller");

const TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
const POLL_TIMEOUT_SECONDS = 50;
const POLL_REQUEST_TIMEOUT_MS = 70_000;
const RETRY_DELAY_MS = 2_000;
const MAX_RETRY_DELAY_MS = 30_000;
const BATCH_SIZE = 3;
const STATE_DIR = process.env.LOADIFY_STATE_DIR || path.join(os.homedir(), ".local", "state", "loadify");
const STATE_FILE = path.join(STATE_DIR, "polling-state.json");
const TEMP_PREFIX = "loadify-";
let stopping = false;
let offset = 0;
let lockPath = null;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function loadPollingOffset(stateFile = STATE_FILE) {
  return readOffset(stateFile);
}

async function acquireWorkerLock() {
  await fs.promises.mkdir(STATE_DIR, { recursive: true, mode: 0o700 });
  lockPath = path.join(STATE_DIR, "worker.lock");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const handle = await fs.promises.open(lockPath, "wx", 0o600);
      await handle.writeFile(String(process.pid) + "\n");
      await handle.close();
      return;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      let lockContents = (await fs.promises.readFile(lockPath, "utf8").catch(() => "")).trim();
      if (!lockContents) { await sleep(100); lockContents = (await fs.promises.readFile(lockPath, "utf8").catch(() => "")).trim(); }
      const existingPid = Number(lockContents);
      if (Number.isInteger(existingPid) && existingPid > 0) {
        try { process.kill(existingPid, 0); throw new Error("Another Loadify worker is already running (PID " + existingPid + ")."); }
        catch (checkError) { if (checkError.code !== "ESRCH") throw checkError; }
      }
      await fs.promises.rm(lockPath, { force: true });
    }
  }
  throw new Error("Could not acquire the Loadify worker lock.");
}

async function releaseWorkerLock() {
  if (!lockPath) return;
  try {
    const pid = Number((await fs.promises.readFile(lockPath, "utf8")).trim());
    if (pid === process.pid) await fs.promises.rm(lockPath, { force: true });
  } catch {}
}

async function cleanupStaleTempFiles() {
  const now = Date.now();
  const entries = await fs.promises.readdir(os.tmpdir(), { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.startsWith(TEMP_PREFIX)) continue;
    const file = path.join(os.tmpdir(), entry.name);
    try {
      const stat = await fs.promises.stat(file);
      if (now - stat.mtimeMs > 6 * 60 * 60 * 1000) await fs.promises.rm(file, { force: true });
    } catch {}
  }
}

async function callTelegram(method, payload = {}, timeoutMs = POLL_REQUEST_TIMEOUT_MS) {
  const response = await fetch("https://api.telegram.org/bot" + TOKEN + "/" + method, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) {
    const retryAfter = Number(data.parameters?.retry_after);
    const error = new Error(data.description || ("Telegram " + method + " failed: HTTP " + response.status));
    error.retryAfter = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null;
    throw error;
  }
  return data.result;
}

async function processUpdate(update) {
  let lastError;
  for (let attempt = 1; attempt <= 2 && !stopping; attempt++) {
    try { await handleUpdate(update, TOKEN); return; }
    catch (error) {
      lastError = error;
      console.error("[Loadify] Update " + update.update_id + ", attempt " + attempt + " failed:", error?.stack || error);
      if (attempt < 2) await sleep(500 * attempt);
    }
  }
  if (lastError) throw lastError;
  if (stopping) throw new Error("Worker is stopping before update completion.");
}

async function pollOnce() {
  const updates = await callTelegram("getUpdates", {
    offset, limit: BATCH_SIZE, timeout: POLL_TIMEOUT_SECONDS, allowed_updates: ["message"]
  }, POLL_REQUEST_TIMEOUT_MS);
  if (!Array.isArray(updates) || updates.length === 0) return;
  offset = await processBatch(updates, {
    stateFile: STATE_FILE,
    currentOffset: offset,
    concurrency: BATCH_SIZE,
    handleUpdate: processUpdate
  });
}

function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.info("[Loadify] " + signal + " received; waiting for current batch to finish.");
}

function installSignalHandlers() {
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
}

async function main() {
  if (!TOKEN) throw new Error("TELEGRAM_BOT_TOKEN is missing.");
  installSignalHandlers();
  await acquireWorkerLock();
  offset = await loadPollingOffset();
  await cleanupStaleTempFiles();
  const bot = await getMe(TOKEN);
  console.info("[Loadify] Starting @" + bot.username + "; Node " + process.version + "; concurrency=" + BATCH_SIZE);
  console.info("[Loadify] Long polling enabled; persisted offset=" + offset + "; state=" + STATE_FILE);
  let retryDelay = RETRY_DELAY_MS;
  while (!stopping) {
    try { await pollOnce(); retryDelay = RETRY_DELAY_MS; }
    catch (error) {
      if (stopping) break;
      const delay = error.retryAfter ? error.retryAfter * 1000 : retryDelay;
      console.error("[Loadify] Polling error; retrying in " + delay + "ms:", error?.stack || error);
      await sleep(delay);
      retryDelay = Math.min(MAX_RETRY_DELAY_MS, retryDelay * 2);
    }
  }
  console.info("[Loadify] Polling stopped.");
}

if (require.main === module) {
  main().catch(error => {
    console.error("[Loadify] Fatal startup error:", error?.stack || error);
    process.exitCode = 1;
  }).finally(releaseWorkerLock);
}

module.exports = { main, pollOnce, processUpdate, callTelegram, cleanupStaleTempFiles, acquireWorkerLock, releaseWorkerLock, loadPollingOffset };
