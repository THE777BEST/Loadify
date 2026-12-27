import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { directMedia } from "../tgcloud/lib/media.js";

// Load the actual entry point with only the Telegram SDK replaced.
const calls = [];
const keys = new Set();
const api = {};
for (const method of ["sendPhoto", "sendVideo", "sendMessage"]) {
  api[method] = async params => calls.push({ method, ...params });
}
const cache = {
  async add(key, value, options) {
    assert.deepEqual(options, { ttl: 8 });
    if (keys.has(key)) return false;
    keys.add(key);
    return true;
  }
};
globalThis.loadifyMock = { api, cache };
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier !== "sdk") return next(specifier, context);
    return { shortCircuit: true, url: "data:text/javascript,export const {api,cache}=globalThis.loadifyMock" };
  }
});
const { default: handle } = await import("../tgcloud/handlers/message.js");
hook.deregister();
delete globalThis.loadifyMock;

const send = (text, id = 42, chat = -9) => handle({ text, chat: { id: chat }, from: { id } });
test.beforeEach(() => { calls.length = 0; keys.clear(); });

test("ignores non-text messages, bot senders and other bots' commands", async () => {
  await handle({});
  await send(undefined);
  await handle({ chat: { id: 1 }, from: { is_bot: true }, text: "/start" });
  await send("/start@otherbot");
  assert.deepEqual(calls, []);
});

test("start, invite, help and about reflect this bot's actual capabilities", async () => {
  await send("/start@LoadifyMediaBot group");
  assert.equal(calls[0].reply_markup.inline_keyboard[0][0].url, "https://t.me/LoadifyMediaBot?startgroup=true");
  for (const command of ["/help", "/about", "Salom"]) {
    await send(command);
    assert.match(calls.at(-1).text, /5 MB.*20 MB/);
  }
});

test("preserves query strings and routes photos and videos to the correct chat", async () => {
  const photo = "https://cdn.example.org/1.JPEG?w=100&h=30";
  const video = "https://cdn.example.org/movie.mp4";
  await send("Rasm: (" + photo + ").");
  await send(video, 99);
  assert.deepEqual(calls, [
    { method: "sendPhoto", chat_id: -9, photo },
    { method: "sendVideo", chat_id: -9, video, supports_streaming: true }
  ]);
});

test("rejects unsafe authorities, ambiguous paths and unsupported formats", () => {
  for (const host of ["localhost", "a.local", "10.0.0.1", "[::1]", "0x7f000001",
    "user@host.org", "host.org:443", "host.org\\@other.org", "host..org", "host%2eorg"]) {
    assert.equal(directMedia("https://" + host + "/a.png"), null, host);
  }
  for (const path of ["watch?file=x.mp4", "a.mkv", "a.mp4#x", "a.jpg/next", "a".repeat(2048) + ".png"]) {
    assert.equal(directMedia("https://example.org/" + path), null);
  }
  assert.equal(directMedia("http://example.org/a.jpg"), null);
});

test("post links explain the limitation without attempting media calls", async () => {
  for (const url of ["https://youtu.be/abc", "https://instagram.com/reel/123", "https://tiktok.com/@u/video/1"]) {
    await send(url);
    assert.equal(calls.at(-1).method, "sendMessage");
    assert.match(calls.at(-1).text, /mavjud emas/);
  }
  assert.equal(keys.size, 0);
});

test("concurrent requests share the user cooldown across chats", async () => {
  const url = "https://example.org/a.png";
  await Promise.all([send(url), send(url, 42, 15)]);
  assert.equal(calls.filter(call => call.method === "sendPhoto").length, 1);
  assert.ok(calls.some(call => call.text?.includes("kuting")));
});

test("bad media produces safe feedback and rate limit errors propagate", async t => {
  const url = "https://example.org/a.mp4?private=123";
  const fail = t.mock.method(api, "sendVideo", async () => { throw { code: 400, description: url }; });
  await send(url);
  assert.match(calls[0].text, /yubora olmadi/);
  assert.ok(!calls[0].text.includes("private"));
  fail.mock.mockImplementation(async () => { throw { code: 429 }; });
  await assert.rejects(send(url, 77), e => e.code === 429);
});
