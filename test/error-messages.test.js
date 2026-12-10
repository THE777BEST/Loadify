const test = require("node:test");
const assert = require("node:assert/strict");
const { userFacingError } = require("../lib/bot");

test("Instagram no-format errors are never described as YouTube failures", () => {
  const message = userFacingError(
    new Error("yt-dlp failed: [Instagram] No video formats found"),
    "https://www.instagram.com/p/DcgxqDkFIf0/"
  );
  assert.match(message, /Instagram/);
  assert.doesNotMatch(message, /YouTube/);
});

test("YouTube no-format errors retain the YouTube-specific explanation", () => {
  const message = userFacingError(
    new Error("yt-dlp failed: [youtube] No video formats found"),
    "https://www.youtube.com/watch?v=abcdefghijk"
  );
  assert.match(message, /YouTube/);
});

test("unrelated platforms do not receive YouTube-specific errors", () => {
  const message = userFacingError(
    new Error("No video formats found"),
    "https://www.tiktok.com/@creator/video/1234567890123456789"
  );
  assert.doesNotMatch(message, /YouTube/);
});
