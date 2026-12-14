"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { readOffset, persistOffset, mapWithConcurrency, processBatch } = require("../lib/poller");

async function tempDir(t) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "loadify-poller-test-"));
  t.after(() => fs.promises.rm(dir, { recursive: true, force: true }));
  return dir;
}

test("polling offset persists atomically and survives process restart", async t => {
  const dir = await tempDir(t);
  const file = path.join(dir, "state.json");
  assert.equal(await readOffset(file), 0);
  await persistOffset(file, 42);
  assert.equal(await readOffset(file), 42);
  const stat = await fs.promises.stat(file);
  assert.equal(stat.mode & 0o777, 0o600);
  assert.deepEqual(Object.keys(JSON.parse(await fs.promises.readFile(file, "utf8"))).sort(), ["offset", "updatedAt"]);
});

test("bounded update runner never exceeds configured concurrency", async () => {
  let active = 0;
  let maximum = 0;
  const items = Array.from({ length: 11 }, (_, i) => i);
  const results = await mapWithConcurrency(items, 3, async item => {
    active++;
    maximum = Math.max(maximum, active);
    await new Promise(resolve => setTimeout(resolve, 4));
    active--;
    return item * 2;
  });
  assert.equal(maximum, 3);
  assert.deepEqual(results, items.map(item => item * 2));
});

test("batch commits offset only after every update succeeds", async t => {
  const dir = await tempDir(t);
  const file = path.join(dir, "state.json");
  await persistOffset(file, 7);
  const updates = [{ update_id: 9 }, { update_id: 7 }, { update_id: 8 }];
  let handled = [];
  const next = await processBatch(updates, {
    stateFile: file,
    currentOffset: 7,
    concurrency: 2,
    handleUpdate: async update => { handled.push(update.update_id); }
  });
  assert.equal(next, 10);
  assert.equal(await readOffset(file), 10);
  assert.deepEqual(handled.sort(), [7, 8, 9]);
});

test("failed update leaves persisted offset unchanged for Telegram redelivery", async t => {
  const dir = await tempDir(t);
  const file = path.join(dir, "state.json");
  await persistOffset(file, 21);
  await assert.rejects(processBatch([{ update_id: 21 }, { update_id: 22 }], {
    stateFile: file,
    currentOffset: 21,
    concurrency: 2,
    handleUpdate: async update => {
      if (update.update_id === 22) throw new Error("simulated Telegram send failure");
    }
  }), AggregateError);
  assert.equal(await readOffset(file), 21);
});

test("empty update batch does not alter the persisted offset", async t => {
  const dir = await tempDir(t);
  const file = path.join(dir, "state.json");
  await persistOffset(file, 123);
  assert.equal(await processBatch([], {
    stateFile: file,
    currentOffset: 123,
    concurrency: 3,
    handleUpdate: async () => {}
  }), 123);
  assert.equal(await readOffset(file), 123);
});

test("rejects invalid offsets and update IDs", async t => {
  const dir = await tempDir(t);
  const file = path.join(dir, "state.json");
  await assert.rejects(persistOffset(file, -1), /Invalid next polling offset/);
  await fs.promises.writeFile(file, JSON.stringify({ offset: -4 }));
  await assert.rejects(readOffset(file), /Polling state is invalid/);
  await assert.rejects(processBatch([{ update_id: "bad" }], {
    stateFile: file,
    currentOffset: 0,
    concurrency: 1,
    handleUpdate: async () => {}
  }), /invalid update_id/);
});
