const fs = require("node:fs");
const { getMe, sendMessage, sendVideo, sendPhoto } = require("./telegram");
const { downloadMedia } = require("./downloader");
const { detectPlatform } = require("./platforms");
const {
  parseInstagramProfileUrl,
  sendInstagramProfileStories,
  storyErrorMessage
} = require("./instagram-stories");

function extractUrl(text) {
  return text?.match(/https?:\/\/[^\s<>]+/i)?.[0]?.replace(/[),.!?]+$/, "");
}

function userFacingError(error, inputUrl) {
  const message = String(error?.message || error || "");
  const platform = inputUrl ? detectPlatform(inputUrl) : null;

  // Instagram's extractor can report "No video formats found" for photo-only
  // posts, login-gated posts, or anonymous rate limits. Never label these as
  // YouTube errors; preserve the actual platform in the user-facing message.
  if (platform === "instagram" &&
      /No video formats found|Instagram sent an empty media response|login required|rate.?limit/i.test(message)) {
    return "⚠️ Instagram bu post uchun media bermadi. Post faqat rasm bo‘lishi, Instagram login talab qilishi yoki serverning anonim so‘rovlari vaqtincha cheklangan bo‘lishi mumkin.";
  }

  // YouTube-specific diagnostics must only be shown for YouTube URLs.
  if (platform === "youtube" &&
      /Sign in to confirm you're not a bot|confirm you're not a bot|not a bot/i.test(message)) {
    if (!process.env.VERCEL) {
      return "⚠️ YouTube bu server IP manzilini bot deb belgiladi. Birozdan keyin qayta urinib ko‘ring yoki YTDLP_COOKIES_FILE orqali cookie fayl sozlang.";
    }
    if (!process.env.YTDLP_PROXY?.trim()) {
      return "⚠️ YouTube Loadify serverining IP manzilini bloklayapti. Vercel’da bir xil sticky residential proxy manzilini YTDLP_PROXY sifatida sozlash kerak.";
    }
    return "⚠️ YouTube proxy orqali ham bot tekshiruvini qaytardi. Proxy IP manzili ham bloklangan bo‘lishi yoki cookie sessiyasi talab qilinishi mumkin.";
  }
  if (platform === "youtube" && /PO.?Token|Proof of Origin|GVS.*403|token.*required/i.test(message)) {
    return "⚠️ YouTube ushbu videoni uzatish uchun maxsus PO Token talab qilyapti.";
  }
  if (platform === "youtube" && /JavaScript challenge|challenge solver|No supported JavaScript runtime|requires a JS runtime|unsupported.*Node\.js/i.test(message)) {
    return "⚠️ YouTube xavfsizlik tekshiruvini yechib bo‘lmadi. Serverdagi yt-dlp yoki JavaScript runtime bilan bog‘liq xato qayd etildi.";
  }
  if (platform === "youtube" && /HTTP Error 403/i.test(message)) {
    return "⚠️ YouTube media oqimiga 403 ruxsat xatosini qaytardi. Bu PO Token yoki server IP cheklovi bilan bog‘liq bo‘lishi mumkin.";
  }
  if (platform === "youtube" && /web_embedded|embedding is disabled|not embeddable/i.test(message)) {
    return "⚠️ YouTube ushbu videoni tashqi player orqali ochishga ruxsat bermaydi. Default yuklab olish usuli ham ishlamadi.";
  }
  if (platform === "youtube" && /Requested format is not available|No video formats found/i.test(message)) {
    return "⚠️ YouTube bu video uchun hozir yuklab olish mumkin bo‘lgan format bermadi. Video cheklangan yoki qo‘llab-quvvatlanadigan format yo‘q.";
  }
  if (/hajm limitidan katta|hajm limitidan oshdi|hajmi belgilangan limitdan katta|file is too large|maximum size/i.test(message)) {
    return "⚠️ Video 45 MB limitidan katta. Kichikroq sifat yoki qisqaroq videoni sinab ko‘ring.";
  }
  if (/No video could be found|Havoladan rasm yoki video topilmadi|ochiq rasm yoki video manzili topilmadi/i.test(message)) {
    return "⚠️ Bu havolada ochiq rasm yoki video topilmadi. To‘g‘ridan-to‘g‘ri post yoki video havolasini yuboring.";
  }
  return "❌ Media yuklab bo‘lmadi. Boshqa havolani sinab ko‘ring.";
}

async function handleUpdate(update, token) {
  const message = update?.message;
  if (!message?.chat?.id || !message?.text) return;

  const chatId = message.chat.id;
  const text = message.text.trim();

  if (text.startsWith("/help") || text.startsWith("/about")) {
    await sendMessage(
      token,
      chatId,
      "Loadify — media havolalaridan rasm va videolarni yuklab beruvchi bot.\n\nHavolani yuboring. Hozircha fayl hajmi 45 MB gacha. Ayrim platformalar, ayniqsa YouTube, server tomonidan vaqtincha cheklanishi mumkin."
    );
    return;
  }

  if (text.startsWith("/start")) {
    let replyMarkup;
    try {
      const bot = await getMe(token);
      replyMarkup = {
        inline_keyboard: [[
          {
            text: "➕ Guruhga qo‘shish",
            url: `https://t.me/${bot.username}?startgroup=true`
          }
        ]]
      };
    } catch (error) {
      console.error("Could not create group invite button:", error?.message || error);
    }

    await sendMessage(
      token,
      chatId,
      "Salom! 👋\nRasm yoki video havolasini yuboring.\n\nDo‘stlaringiz bilan ham foydalanish uchun meni guruhingizga qo‘shing!",
      replyMarkup ? { reply_markup: replyMarkup } : {}
    );
    return;
  }

  const url = extractUrl(text);
  if (!url) {
    await sendMessage(token, chatId, "Rasm yoki video havolasini yuboring.");
    return;
  }

  // A bare Instagram profile URL requests active Stories from the Instagram
  // professional account connected to Loadify's Meta app. Post/Reel links
  // continue through the normal media downloader.
  if (parseInstagramProfileUrl(url)) {
    try {
      await sendInstagramProfileStories(token, chatId, url);
    } catch (error) {
      console.error("Instagram Stories request failed:", error?.stack || error);
      await sendMessage(token, chatId, storyErrorMessage(error));
    }
    return;
  }

  let result;
  try {
    result = await downloadMedia(url);
    if (result.mediaType === "photo") {
      await sendPhoto(token, chatId, result.filePath);
    } else {
      await sendVideo(token, chatId, result.filePath);
    }
  } catch (error) {
    console.error("Media download failed:", error?.stack || error);
    await sendMessage(token, chatId, userFacingError(error, url));
  } finally {
    if (result?.filePath) {
      await fs.promises.rm(result.filePath, { force: true }).catch(() => {});
    }
  }
}

module.exports = { handleUpdate, userFacingError };
