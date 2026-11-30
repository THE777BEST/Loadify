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
