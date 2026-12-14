"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable, Writable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { createSizeLimiter, execFileAsync, MAX_BYTES } = require("../lib/downloader");

test("streaming size limiter accepts data up to the cap", async () => {
  let received = 0;
  const sink = new Writable({ write(chunk, encoding, callback) { received += chunk.length; callback(); } });
  await pipeline(Readable.from([Buffer.from("123"), Buffer.from("45")]), createSizeLimiter(5), sink);
  assert.equal(received, 5);
});

test("streaming size limiter aborts as soon as the cap is exceeded", async () => {
  let received = 0;
  const sink = new Writable({ write(chunk, encoding, callback) { received += chunk.length; callback(); } });
  await assert.rejects(
    pipeline(Readable.from([Buffer.from("123"), Buffer.from("456")]), createSizeLimiter(5), sink),
    /limit/
  );
  assert.equal(received, 3);
});

test("configured download cap is hard-limited to 49 MiB", () => {
  assert.ok(MAX_BYTES <= 49 * 1024 * 1024);
  assert.ok(MAX_BYTES > 0);
});

test("subprocess timeout terminates a long-running process", async () => {
  await assert.rejects(
    execFileAsync(process.execPath, ["-e", "setTimeout(() => {}, 10000)"], { timeout: 100 }),
    /timed out/
  );
});

test("subprocess helper preserves stdout for successful commands", async () => {
  const result = await execFileAsync(process.execPath, ["-e", "process.stdout.write('loadify-ok')"], { timeout: 2000 });
  assert.equal(result.stdout, "loadify-ok");
});
