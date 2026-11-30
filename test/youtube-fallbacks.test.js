const test = require("node:test");
const assert = require("node:assert/strict");
const { getYouTubeFallbackPlan } = require("../lib/downloader");

test("YouTube fallbacks try default, then Safari HLS, then embeddable player", () => {
  const plan = getYouTubeFallbackPlan();

  assert.deepEqual(plan.map(item => item.name), [
    "yt-dlp-default",
    "yt-dlp-web-safari",
    "yt-dlp-web-embedded"
  ]);
  assert.equal(plan[0].options.youtubePlayerClient, undefined);
  assert.equal(plan[1].options.youtubePlayerClient, "web_safari");
  assert.equal(plan[1].options.useCookies, false);
  assert.equal(plan[2].options.youtubePlayerClient, "web_embedded");
  assert.equal(plan[2].options.useCookies, false);
});

test("YouTube fallback timeouts stay within the Vercel function budget", () => {
  const plan = getYouTubeFallbackPlan();
  const explicitTimeouts = plan.slice(1).map(item => item.options.timeoutMs);

  assert.deepEqual(explicitTimeouts, [75000, 60000]);
  assert.ok(explicitTimeouts.every(timeout => timeout <= 90000));
});
