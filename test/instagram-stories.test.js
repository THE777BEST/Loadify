const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseInstagramProfileUrl,
  filterRecentStories,
  isInstagramCdnUrl,
  getRecentStories
} = require("../lib/instagram-stories");

test("recognizes Instagram profile URLs only", () => {
  assert.equal(parseInstagramProfileUrl("https://www.instagram.com/azizbek.dev/"), "azizbek.dev");
  assert.equal(parseInstagramProfileUrl("https://instagram.com/Azizbek/?igsh=abc"), "azizbek");
  assert.equal(parseInstagramProfileUrl("https://m.instagram.com/user_123"), "user_123");
  assert.equal(parseInstagramProfileUrl("https://instagram.com/p/ABC123/"), null);
  assert.equal(parseInstagramProfileUrl("https://instagram.com/reel/ABC123/"), null);
  assert.equal(parseInstagramProfileUrl("https://instagram.com.evil.example/user"), null);
  assert.equal(parseInstagramProfileUrl("ftp://instagram.com/user"), null);
  assert.equal(parseInstagramProfileUrl("not a url"), null);
});

test("keeps only valid IMAGE and VIDEO stories from the last 24 hours", () => {
  const now = Date.parse("2026-11-30T09:00:00Z");
  const stories = [
    { id: "old", media_type: "IMAGE", media_url: "https://scontent.cdninstagram.com/a.jpg", timestamp: "2026-11-29T08:59:59Z" },
    { id: "recent-photo", media_type: "IMAGE", media_url: "https://scontent.cdninstagram.com/b.jpg", timestamp: "2026-11-29T09:00:00Z" },
    { id: "recent-video", media_type: "VIDEO", media_url: "https://scontent.cdninstagram.com/c.mp4", timestamp: "2026-11-30T08:30:00Z" },
    { id: "future", media_type: "IMAGE", media_url: "https://scontent.cdninstagram.com/d.jpg", timestamp: "2026-11-30T09:05:00Z" },
    { id: "missing-media", media_type: "IMAGE", timestamp: "2026-11-30T08:00:00Z" },
    { id: "unsupported", media_type: "CAROUSEL_ALBUM", media_url: "https://scontent.cdninstagram.com/e.jpg", timestamp: "2026-11-30T08:00:00Z" },
    { id: "invalid-time", media_type: "VIDEO", media_url: "https://scontent.cdninstagram.com/f.mp4", timestamp: "not-a-date" }
  ];

  const result = filterRecentStories(stories, now);
  assert.deepEqual(result.map(story => story.id), ["recent-photo", "recent-video"]);
});

test("only trusts HTTPS Instagram CDN media URLs", () => {
  assert.equal(isInstagramCdnUrl("https://scontent.cdninstagram.com/media.jpg"), true);
  assert.equal(isInstagramCdnUrl("https://video.xx.fbcdn.net/media.mp4"), true);
  assert.equal(isInstagramCdnUrl("http://scontent.cdninstagram.com/media.jpg"), false);
  assert.equal(isInstagramCdnUrl("https://cdninstagram.com.evil.example/media.jpg"), false);
  assert.equal(isInstagramCdnUrl("https://example.com/media.jpg"), false);
});

test("requires linked account to match the submitted profile and uses a bearer token", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), authorization: options.headers.authorization });
    if (String(url).includes("/123456?")) {
      return { ok: true, json: async () => ({ id: "123456", username: "my_shop" }) };
    }
    return {
      ok: true,
      json: async () => ({
        data: [
          { id: "story1", media_type: "IMAGE", media_url: "https://scontent.cdninstagram.com/story.jpg", timestamp: "2026-11-30T08:00:00Z" }
        ]
      })
    };
  };

  const result = await getRecentStories("https://instagram.com/my_shop/", {
    env: { INSTAGRAM_ACCESS_TOKEN: "test-token", INSTAGRAM_USER_ID: "123456" },
    fetchImpl,
    now: Date.parse("2026-11-30T09:00:00Z")
  });

  assert.equal(result.username, "my_shop");
  assert.equal(result.stories.length, 1);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.authorization === "Bearer test-token"));
  assert.ok(calls.every(call => !call.url.includes("test-token")));
});

test("rejects a different profile before requesting its stories", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return { ok: true, json: async () => ({ id: "123456", username: "my_shop" }) };
  };

  await assert.rejects(
    getRecentStories("https://instagram.com/someone_else/", {
      env: { INSTAGRAM_ACCESS_TOKEN: "test-token", INSTAGRAM_USER_ID: "123456" },
      fetchImpl
    }),
    /PROFILE_MISMATCH/
  );
  assert.equal(calls, 1);
});
