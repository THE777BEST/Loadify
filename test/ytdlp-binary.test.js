const test = require("node:test");
const assert = require("node:assert/strict");
const { getYtDlpAssetName } = require("../lib/downloader");

test("picks the right yt-dlp release asset per platform", () => {
  assert.equal(getYtDlpAssetName("win32", "x64"), "yt-dlp.exe");
  assert.equal(getYtDlpAssetName("darwin", "arm64"), "yt-dlp_macos");
  assert.equal(getYtDlpAssetName("linux", "x64"), "yt-dlp_linux");
  assert.equal(getYtDlpAssetName("linux", "arm64"), "yt-dlp_linux_aarch64");
  assert.equal(getYtDlpAssetName("linux", "arm"), "yt-dlp_linux_armv7l");
});

test("rejects platforms without a yt-dlp binary", () => {
  assert.throws(() => getYtDlpAssetName("freebsd", "x64"), /YTDLP_PATH/);
});
