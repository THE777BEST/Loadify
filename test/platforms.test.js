const test = require("node:test");
const assert = require("node:assert/strict");
const { detectPlatform, getExtractorOrder } = require("../lib/platforms");

test("detects supported platforms on their real domains and subdomains", () => {
  const cases = [
    ["https://www.youtube.com/watch?v=abc", "youtube"],
    ["https://youtu.be/abc", "youtube"],
    ["https://www.instagram.com/reel/abc/", "instagram"],
    ["https://m.tiktok.com/@user/video/123", "tiktok"],
    ["https://twitter.com/user/status/123", "x"],
    ["https://mobile.x.com/user/status/123", "x"]
  ];

  for (const [url, expected] of cases) {
    assert.equal(detectPlatform(url), expected, url);
  }
});

test("does not classify lookalike or unrelated domains", () => {
  const cases = [
    "https://instagram.com.evil.example/video",
    "https://notx.com/video",
    "https://youtube.com.example.org/watch?v=abc",
    "https://example.com/?next=https://tiktok.com/video",
    "ftp://youtube.com/video",
    "not a url"
  ];

  for (const url of cases) {
    assert.equal(detectPlatform(url), null, url);
  }
});


test("chooses yt-dlp first for known social platforms and direct first for generic links", () => {
  assert.deepEqual(getExtractorOrder("https://www.youtube.com/watch?v=abc"), ["yt-dlp", "direct"]);
  assert.deepEqual(getExtractorOrder("https://www.instagram.com/reel/abc/"), ["yt-dlp", "direct"]);
  assert.deepEqual(getExtractorOrder("https://cdn.example.com/video.mp4"), ["direct", "yt-dlp"]);
});

test("resolves TikTok short links to the canonical TikTok URL", async () => {
  const { resolveShortTikTokUrl } = require("../lib/downloader");
  const originalFetch = global.fetch;
  let requestedUrl;
  global.fetch = async (url, options) => {
    requestedUrl = String(url);
    assert.equal(options.redirect, "follow");
    return {
      ok: true, status: 200,
      url: "https://www.tiktok.com/@creator/video/1234567890123456789",
      body: { cancel: async () => {} }
    };
  };
  try {
    const resolved = await resolveShortTikTokUrl("https://vt.tiktok.com/ZSsPeeUy9/");
    assert.equal(requestedUrl, "https://vt.tiktok.com/ZSsPeeUy9/");
    assert.equal(resolved.hostname, "www.tiktok.com");
    assert.equal(resolved.pathname, "/@creator/video/1234567890123456789");
  } finally {
    global.fetch = originalFetch;
  }
});

test("does not request redirect resolution for normal TikTok URLs", async () => {
  const { resolveShortTikTokUrl } = require("../lib/downloader");
  const resolved = await resolveShortTikTokUrl("https://www.tiktok.com/@creator/video/1234567890123456789");
  assert.equal(resolved.hostname, "www.tiktok.com");
});