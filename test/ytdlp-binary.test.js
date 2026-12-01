const test = require("node:test");
const assert = require("node:assert/strict");
const { getYtDlpAssetName, parseYtDlpChecksum } = require("../lib/downloader");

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

test("parses only the checksum entry matching the selected release asset", () => {
  const hash = "a".repeat(64);
  const other = "b".repeat(64);
  const sums = `${other}  yt-dlp.exe
${hash}  yt-dlp_linux
${other} *folder/yt-dlp_macos`;
  assert.equal(parseYtDlpChecksum(sums, "yt-dlp_linux"), hash);
  assert.equal(parseYtDlpChecksum(sums, "yt-dlp_macos"), other);
  assert.equal(parseYtDlpChecksum(sums, "yt-dlp_linux_aarch64"), null);
  assert.equal(parseYtDlpChecksum("", "yt-dlp_linux"), null);
});
