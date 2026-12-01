const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getYouTubeFallbackPlan,
  getYouTubeVideoId
} = require("../lib/downloader");

test("YouTube fallback plan tries default, video-bound mweb PO Token, Safari HLS, then embedded", () => {
  const plan = getYouTubeFallbackPlan();

  assert.deepEqual(plan.map(item => item.name), [
    "yt-dlp-default",
    "yt-dlp-mweb-po-token",
    "yt-dlp-web-safari",
    "yt-dlp-web-embedded"
  ]);
  assert.equal(plan[0].options.youtubePlayerClient, undefined);
  assert.equal(plan[1].options.youtubePlayerClient, "mweb");
  assert.equal(plan[1].options.generatePoToken, true);
  assert.equal(plan[2].options.youtubePlayerClient, "web_safari");
  assert.equal(plan[2].options.useCookies, false);
  assert.equal(plan[3].options.youtubePlayerClient, "web_embedded");
  assert.equal(plan[3].options.useCookies, false);
});

test("YouTube fallback timeouts fit within the 300-second function budget", () => {
  const plan = getYouTubeFallbackPlan();
  const timeouts = plan.map(item => item.options.timeoutMs);

  assert.deepEqual(timeouts, [45000, 45000, 20000, 20000]);
  // Reserve 170 seconds for cold binary verification/download, PO Token generation, FFmpeg and Telegram upload.
  assert.ok(timeouts.reduce((sum, timeout) => sum + timeout, 0) + 170000 <= 300000);
});

test("extracts video IDs from supported YouTube URL forms", () => {
  assert.equal(getYouTubeVideoId("https://youtu.be/_o0arl1VhNk?si=abc"), "_o0arl1VhNk");
  assert.equal(getYouTubeVideoId("https://www.youtube.com/watch?v=_o0arl1VhNk"), "_o0arl1VhNk");
  assert.equal(getYouTubeVideoId("https://m.youtube.com/shorts/_o0arl1VhNk"), "_o0arl1VhNk");
  assert.equal(getYouTubeVideoId("https://youtube.com/embed/_o0arl1VhNk"), "_o0arl1VhNk");
});

test("rejects invalid YouTube video IDs", () => {
  assert.throws(() => getYouTubeVideoId("https://youtu.be/not-a-valid-id"), /video ID/);
  assert.throws(() => getYouTubeVideoId("https://example.com/watch?v=_o0arl1VhNk"), /video ID/);
});
