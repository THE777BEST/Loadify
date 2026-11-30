const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { sendMessage, sendPhoto, sendVideo } = require("./telegram");

const GRAPH_BASE = "https://graph.facebook.com";
const DEFAULT_GRAPH_VERSION = "v27.0";
const configuredMaxMb = Number(process.env.MAX_DOWNLOAD_MB || 45);
const MAX_STORY_BYTES = (
  Number.isFinite(configuredMaxMb)
    ? Math.min(49, Math.max(1, configuredMaxMb))
    : 45
) * 1024 * 1024;
const MAX_STORIES_TO_SEND = 10;
const RESERVED_PATHS = new Set([
  "about", "accounts", "ads", "audio", "challenge", "developer", "directory",
  "direct", "emails", "explore", "graphql", "legal", "locations", "login",
  "p", "privacy", "reel", "reels", "stories", "terms", "tv", "web"
]);

function parseInstagramProfileUrl(input) {
  let url;
  try {
    url = new URL(String(input));
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const hostname = url.hostname.toLowerCase().replace(/\\.$/, "");
  if (hostname !== "instagram.com" && !hostname.endsWith(".instagram.com")) return null;

  const segments = url.pathname.split("/").filter(Boolean);
  if (segments.length !== 1) return null;

  let username;
  try {
    username = decodeURIComponent(segments[0]);
  } catch {
    return null;
  }

  if (!/^[a-zA-Z0-9._]{1,30}$/.test(username)) return null;
  if (RESERVED_PATHS.has(username.toLowerCase())) return null;
  return username.toLowerCase();
}

function filterRecentStories(stories, now = Date.now()) {
  const cutoff = now - 24 * 60 * 60 * 1000;
  return (Array.isArray(stories) ? stories : [])
    .map(story => ({ ...story, _timestamp: Date.parse(story.timestamp || "") }))
    .filter(story =>
      Number.isFinite(story._timestamp) &&
      story._timestamp >= cutoff &&
      story._timestamp <= now + 2 * 60 * 1000 &&
      typeof story.media_url === "string" &&
      (story.media_type === "IMAGE" || story.media_type === "VIDEO")
    )
    .sort((a, b) => a._timestamp - b._timestamp)
    .map(({ _timestamp, ...story }) => story);
}

function getGraphApiVersion(env) {
  const version = String(env.INSTAGRAM_GRAPH_API_VERSION || DEFAULT_GRAPH_VERSION);
  if (!/^v\\d+\\.\\d+$/.test(version)) {
    throw new Error("INSTAGRAM_GRAPH_API_VERSION noto‘g‘ri formatda.");
  }
  return version;
}

async function graphGet(pathname, accessToken, version, fetchImpl) {
  const url = new URL(`${version}/${pathname}`, `${GRAPH_BASE}/`);
  const response = await fetchImpl(url, {
    method: "GET",
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json"
    },
    signal: AbortSignal.timeout(15000)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    const code = data.error?.code;
    const message = data.error?.message || `HTTP ${response.status}`;
    throw new Error(`Instagram Graph API xatosi${code ? ` (${code})` : ""}: ${message}`);
  }
  return data;
}

async function getRecentStories(profileUrl, options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || fetch;
  const username = parseInstagramProfileUrl(profileUrl);
  if (!username) throw new Error("Instagram profil havolasi noto‘g‘ri.");

  const accessToken = String(env.INSTAGRAM_ACCESS_TOKEN || "").trim();
  const instagramUserId = String(env.INSTAGRAM_USER_ID || "").trim();
  if (!accessToken || !/^\\d+$/.test(instagramUserId)) {
    throw new Error("Instagram Stories uchun Meta API sozlanmagan. INSTAGRAM_ACCESS_TOKEN va INSTAGRAM_USER_ID kerak.");
  }

  const version = getGraphApiVersion(env);
  const ownProfile = await graphGet(
    `${encodeURIComponent(instagramUserId)}?fields=id,username`,
    accessToken,
    version,
    fetchImpl
  );

  const connectedUsername = String(ownProfile.username || "").toLowerCase();
  if (!connectedUsername) {
    throw new Error("Meta API ulangan Instagram akkauntining username ma’lumotini qaytarmadi.");
  }
  if (connectedUsername !== username) {
    throw new Error(
      `PROFILE_MISMATCH: Loadify faqat ulangan @${connectedUsername} akkauntining Stories’ini olishi mumkin. @${username} boshqa profil.`
    );
  }

  const result = await graphGet(
    `${encodeURIComponent(instagramUserId)}/stories?fields=id,media_type,media_url,thumbnail_url,timestamp,permalink&limit=50`,
    accessToken,
    version,
    fetchImpl
  );

  const stories = filterRecentStories(result.data, options.now ?? Date.now());
  return { username: connectedUsername, stories };
}

function isInstagramCdnUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const hostname = url.hostname.toLowerCase();
  return hostname === "cdninstagram.com" ||
    hostname.endsWith(".cdninstagram.com") ||
    hostname === "fbcdn.net" ||
    hostname.endsWith(".fbcdn.net");
}

function extensionForStory(contentType, mediaType) {
  if (mediaType === "VIDEO") return "mp4";
  if (contentType.includes("png")) return "png";
  if (contentType.includes("webp")) return "webp";
  return "jpg";
}

async function downloadStoryAsset(mediaUrl, mediaType) {
  if (!isInstagramCdnUrl(mediaUrl)) {
    throw new Error("Instagram Story media manzili ruxsat etilgan CDN domenidan emas.");
  }

  const response = await fetch(mediaUrl, {
    redirect: "follow",
    headers: { "user-agent": "Loadify/1.0" },
    signal: AbortSignal.timeout(45000)
  });
  if (!response.ok) throw new Error(`Story faylini yuklab bo‘lmadi: HTTP ${response.status}`);
  if (!isInstagramCdnUrl(response.url)) {
    throw new Error("Story media boshqa, ruxsat etilmagan manzilga yo‘naltirildi.");
  }

  const contentType = String(response.headers.get("content-type") || "").toLowerCase();
  const expectedType = mediaType === "VIDEO" ? "video/" : "image/";
  if (!contentType.startsWith(expectedType)) {
    throw new Error("Instagram Story media turi kutilgan formatga mos emas.");
  }

  const contentLength = Number(response.headers.get("content-length") || 0);
  if (contentLength > MAX_STORY_BYTES) {
    throw new Error("Instagram Story 45 MB hajm chegarasidan katta.");
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length) throw new Error("Instagram Story fayli bo‘sh.");
  if (bytes.length > MAX_STORY_BYTES) {
    throw new Error("Instagram Story 45 MB hajm chegarasidan katta.");
  }

  const extension = extensionForStory(contentType, mediaType);
  const filePath = path.join(
    os.tmpdir(),
    `loadify-story-${Date.now()}-${Math.random().toString(16).slice(2)}.${extension}`
  );
  await fs.promises.writeFile(filePath, bytes);
  return { filePath, mediaType: mediaType === "VIDEO" ? "video" : "photo" };
}

function storySetupHelp() {
  return [
    "⚙️ Instagram Stories funksiyasi hali Meta API bilan ulanmagan.",
    "",
    "Vercel Environment Variables bo‘limiga quyidagilar qo‘shilishi kerak:",
    "• INSTAGRAM_ACCESS_TOKEN — Instagram professional akkauntiga tegishli Page/User access token",
    "• INSTAGRAM_USER_ID — shu akkauntning Instagram User ID raqami",
    "• (ixtiyoriy) INSTAGRAM_GRAPH_API_VERSION — default v27.0",
    "",
    "Akkaunt Business yoki Creator bo‘lishi va Meta ilovasiga kerakli ruxsatlar berilgan bo‘lishi kerak. Tokenni chatga yubormang."
  ].join("\\n");
}

function storyErrorMessage(error) {
  const message = String(error?.message || error || "");
  if (/Instagram Stories uchun Meta API sozlanmagan|INSTAGRAM_GRAPH_API_VERSION/.test(message)) {
    return storySetupHelp();
  }
  if (message.includes("PROFILE_MISMATCH:")) {
    return `🔒 ${message.replace("PROFILE_MISMATCH: ", "")}`;
  }
  if (/Instagram Graph API xatosi \\(190\\)|Invalid OAuth|access token/i.test(message)) {
    return "🔐 Instagram token yaroqsiz yoki muddati tugagan. Meta API tokenini yangilash kerak.";
  }
  if (/Instagram Graph API xatosi \\(200\\)|permission|permissions/i.test(message)) {
    return "⛔ Meta ilovasida Instagram Stories o‘qish uchun kerakli ruxsat yo‘q yoki akkaunt ilovaga ulanmagan.";
  }
  return `❌ Instagram Stories olinmadi: ${message.slice(0, 350)}`;
}

async function sendInstagramProfileStories(telegramToken, chatId, profileUrl) {
  const { username, stories } = await getRecentStories(profileUrl);
  if (!stories.length) {
    await sendMessage(
      telegramToken,
      chatId,
      `@\${username} profilida oxirgi 24 soat ichida hozircha faol Story topilmadi.`
    );
    return { sent: 0, total: 0 };
  }

  const selected = stories.slice(-MAX_STORIES_TO_SEND);
  await sendMessage(
    telegramToken,
    chatId,
    `📸 @\${username} — oxirgi 24 soatdagi \${stories.length} ta Story topildi. \${selected.length} tasi yuboriladi.`
  );

  let sent = 0;
  let failed = 0;
  for (let index = 0; index < selected.length; index++) {
    let asset;
    try {
      asset = await downloadStoryAsset(selected[index].media_url, selected[index].media_type);
      if (asset.mediaType === "video") {
        await sendVideo(telegramToken, chatId, asset.filePath);
      } else {
        await sendPhoto(telegramToken, chatId, asset.filePath);
      }
      sent++;
    } catch (error) {
      failed++;
      console.warn("[Loadify] Could not send Instagram Story:", error?.message || error);
    } finally {
      if (asset?.filePath) {
        await fs.promises.rm(asset.filePath, { force: true }).catch(() => {});
      }
    }
  }

  await sendMessage(
    telegramToken,
    chatId,
    sent
      ? `✅ @\${username}: \${sent} ta Story yuborildi.${failed ? ` \${failed} tasini yuborib bo‘lmadi.` : ""}`
      : `⚠️ @\${username}: Story topildi, lekin media fayllarini yuborib bo‘lmadi.`
  );

  return { sent, total: selected.length, failed };
}

module.exports = {
  parseInstagramProfileUrl,
  filterRecentStories,
  getRecentStories,
  isInstagramCdnUrl,
  storySetupHelp,
  storyErrorMessage,
  sendInstagramProfileStories
};
