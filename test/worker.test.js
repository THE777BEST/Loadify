"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadPollingOffset } = require("../worker");

test("worker reads the persisted offset using its state-file path", async t => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), "loadify-worker-test-"));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));

  const stateFile = path.join(directory, "polling-state.json");
  await fs.promises.writeFile(stateFile, JSON.stringify({ offset: 314 }));

  assert.equal(await loadPollingOffset(stateFile), 314);
});

test("worker starts with offset zero when no state file exists", async t => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), "loadify-worker-test-"));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));

  assert.equal(await loadPollingOffset(path.join(directory, "missing.json")), 0);
});
