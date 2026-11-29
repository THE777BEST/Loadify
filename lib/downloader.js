const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);
const MAX_BYTES = Math.max(1, Number(process.env.MAX_DOWNLOAD_MB || 45)) * 1024 * 1024;
let ytDlpPathPromise;

function safeUrl(input) {
  let url;
  try { url = new URL(input); } catch { throw new Error("Havola noto‘g‘ri."); }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Faqat http/https havolalar qabul qilinadi.");
  if (["localhost", "127.0.0.1", "0.0.0.0", "::1"].includes(url.hostname)) throw new Error("Bu manzilga ruxsat yo‘q.");
  return url;
}

function parseMediaUrl(html, pageUrl) {
  const patterns = [
    /<meta[^>]+property=["']og:video(?::url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:video(?::url)?["']/i,
    /<meta[^>]+name=["']twitter:player:stream["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:player:stream["']/i
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) {
      try { return new URL(match[1].replace(/&amp;/g, "&"), pageUrl).toString(); } catch {}
    }
  }
  return null;
}

async function downloadDirect(url, output) {
  const page = await fetch(url, {
    redirect: "follow",
    headers: { "user-agent": "Mozilla/5.0 (compatible; LoadifyBot/1.0)" },
    signal: AbortSignal.timeout(20000)
  });
  if (!page.ok) throw new Error(`Sahifani ochib bo‘lmadi: HTTP ${page.status}`);
  const type = page.headers.get("content-type") || "";
  let mediaUrl = url;
  if (!type.startsWith("video/") && !type.includes("application/octet-stream")) {
    const html = await page.text();
    mediaUrl = parseMediaUrl(html, page.url);
    if (!mediaUrl) throw new Error("Direct JavaScript extractor bu saytdan video topa olmadi.");
  } else {
    const length = Number(page.headers.get("content-length") || 0);
    if (length > MAX_BYTES) throw new Error("Video hajmi belgilangan limitdan katta.");
    const bytes = Buffer.from(await page.arrayBuffer());
    if (bytes.length > MAX_BYTES) throw new Error("Video hajmi belgilangan limitdan katta.");
    await fs.promises.writeFile(output, bytes);
    return output;
  }

  const media = await fetch(mediaUrl, {
    redirect: "follow",
    headers: { "user-agent": "Mozilla/5.0 (compatible; LoadifyBot/1.0)" },
    signal: AbortSignal.timeout(60000)
  });
  if (!media.ok) throw new Error(`Videoni yuklab bo‘lmadi: HTTP ${media.status}`);
  const length = Number(media.headers.get("content-length") || 0);
  if (length > MAX_BYTES) throw new Error("Video hajmi belgilangan limitdan katta.");
  const bytes = Buffer.from(await media.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error("Video hajmi belgilangan limitdan katta.");
  await fs.promises.writeFile(output, bytes);
  return output;
}

async function getYtDlp() {
  if (!ytDlpPathPromise) {
    ytDlpPathPromise = (async () => {
      const binary = path.join(os.tmpdir(), "yt-dlp");
      try {
        await fs.promises.access(binary, fs.constants.X_OK);
        return binary;
      } catch {}
      const response = await fetch("https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux", {
        redirect: "follow",
        signal: AbortSignal.timeout(90000)
      });
      if (!response.ok) throw new Error("yt-dlp binary yuklab olinmadi.");
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > 100 * 1024 * 1024) throw new Error("yt-dlp binary kutilganidan katta.");
      await fs.promises.writeFile(binary, bytes, { mode: 0o700 });
      await fs.promises.chmod(binary, 0o700);
      return binary;
    })().catch(error => {
      ytDlpPathPromise = null;
      throw error;
    });
  }
  return ytDlpPathPromise;
}

async function downloadWithYtDlp(url, output) {
  const binary = await getYtDlp();
  await execFileAsync(binary, [
    "--no-playlist",
    "--no-warnings",
    "--no-progress",
    "--max-filesize", `${Math.floor(MAX_BYTES / (1024 * 1024))}M`,
    "-f", "best[ext=mp4]/best",
    "-o", output,
    url
  ], {
    timeout: 240000,
    maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, HOME: os.tmpdir() }
  });
  const stat = await fs.promises.stat(output);
  if (!stat.size || stat.size > MAX_BYTES) {
    await fs.promises.rm(output, { force: true });
    throw new Error("Yuklangan fayl bo‘sh yoki hajm limitidan katta.");
  }
  return output;
}

async function downloadVideo(input) {
  const url = safeUrl(input);
  const output = path.join(os.tmpdir(), `loadify-${Date.now()}-${Math.random().toString(16).slice(2)}.mp4`);
  let directError;
  try {
    await downloadDirect(url.toString(), output);
    return { filePath: output, method: "JavaScript" };
  } catch (error) {
    directError = error;
    await fs.promises.rm(output, { force: true }).catch(() => {});
  }

  try {
    await downloadWithYtDlp(url.toString(), output);
    return { filePath: output, method: "yt-dlp" };
  } catch (fallbackError) {
    await fs.promises.rm(output, { force: true }).catch(() => {});
    throw new Error(`JS downloader: ${directError.message} | yt-dlp: ${fallbackError.message}`);
  }
}

module.exports = { downloadVideo };
