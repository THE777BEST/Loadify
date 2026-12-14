const PLATFORM_HOSTS = Object.freeze({
  youtube: ["youtube.com", "youtu.be"],
  instagram: ["instagram.com"],
  tiktok: ["tiktok.com"],
  x: ["x.com", "twitter.com"],
  facebook: ["facebook.com", "fb.watch"],
  pinterest: ["pinterest.com", "pin.it"],
  vimeo: ["vimeo.com"],
  dailymotion: ["dailymotion.com", "dai.ly"],
  linkedin: ["linkedin.com"]
});
function isHostOrSubdomain(hostname, domain) { return hostname === domain || hostname.endsWith("." + domain); }
function detectPlatform(input) {
  let url;
  try { url = input instanceof URL ? input : new URL(String(input)); } catch { return null; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  for (const [platform, domains] of Object.entries(PLATFORM_HOSTS)) {
    if (domains.some(domain => isHostOrSubdomain(hostname, domain))) return platform;
  }
  return null;
}
function getExtractorOrder(input) { return detectPlatform(input) ? ["yt-dlp", "direct"] : ["direct"]; }
module.exports = { detectPlatform, getExtractorOrder, PLATFORM_HOSTS };
