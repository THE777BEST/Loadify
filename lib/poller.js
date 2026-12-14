"use strict";

const fs = require("node:fs");
const path = require("node:path");

async function readOffset(stateFile) {
  try {
    const parsed = JSON.parse(await fs.promises.readFile(stateFile, "utf8"));
    const value = Number(parsed.offset);
    if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid persisted offset");
    return value;
  } catch (error) {
    if (error.code === "ENOENT") return 0;
    throw new Error("Polling state is invalid (" + stateFile + "): " + error.message, { cause: error });
  }
}

async function persistOffset(stateFile, nextOffset) {
  if (!Number.isSafeInteger(nextOffset) || nextOffset < 0) throw new TypeError("Invalid next polling offset.");
  const directory = path.dirname(stateFile);
  await fs.promises.mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = stateFile + "." + process.pid + "." + require("node:crypto").randomBytes(6).toString("hex") + ".tmp";
  const data = JSON.stringify({ offset: nextOffset, updatedAt: new Date().toISOString() }) + "\n";
  try {
    const handle = await fs.promises.open(temporary, "wx", 0o600);
    try {
      await handle.writeFile(data, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.promises.rename(temporary, stateFile);
    await fs.promises.chmod(stateFile, 0o600);
    try {
      const dir = await fs.promises.open(directory, "r");
      try { await dir.sync(); } finally { await dir.close(); }
    } catch {}
  } catch (error) {
    await fs.promises.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

async function mapWithConcurrency(items, concurrency, handler) {
  if (!Array.isArray(items)) throw new TypeError("items must be an array");
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new TypeError("concurrency must be a positive integer");
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await handler(items[index], index);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  const settled = await Promise.allSettled(workers);
  const failures = settled.filter(result => result.status === "rejected").map(result => result.reason);
  if (failures.length) throw new AggregateError(failures, "One or more Telegram updates failed; polling offset was not advanced.");
  return results;
}

async function processBatch(updates, options) {
  const {
    stateFile,
    currentOffset = 0,
    concurrency = 3,
    handleUpdate
  } = options || {};
  if (typeof stateFile !== "string" || !stateFile) throw new TypeError("stateFile is required");
  if (typeof handleUpdate !== "function") throw new TypeError("handleUpdate is required");
  if (!Array.isArray(updates) || updates.length === 0) return currentOffset;

  const ordered = [...updates].sort((a, b) => Number(a.update_id) - Number(b.update_id));
  if (ordered.some(update => !Number.isSafeInteger(Number(update.update_id)) || Number(update.update_id) < 0)) {
    throw new TypeError("Telegram update contains an invalid update_id.");
  }

  await mapWithConcurrency(ordered, concurrency, handleUpdate);
  const nextOffset = Math.max(currentOffset, Number(ordered[ordered.length - 1].update_id) + 1);
  await persistOffset(stateFile, nextOffset);
  return nextOffset;
}

module.exports = { readOffset, persistOffset, mapWithConcurrency, processBatch };
