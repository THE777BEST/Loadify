"use strict";
const fs = require("node:fs");
const { getMe, sendMessage, sendVideo, sendPhoto } = require("./telegram");
const { downloadMedia } = require("./downloader");

const USER_COOLDOWN_MS = Math.max(3_000, Number(process.env.USER_COOLDOWN_MS) || 8_000);
const activeUsers = new Set();
const lastAcceptedAt = new Map();

function extractUrl(text) {
  return text?.match(/https?:\/\/[^\s<>]+/i)?.[0]?.replace(/[),.!?]+$/, "");
}

function userFacingError(error) {
  const message = String(error?.message || error || "");
  if (/Sign in to confirm you're not a bot|confirm you're not a bot|not a bot/i.test(message)) return "⚠️ YouTube server IP manzilini bot deb belgiladi. Birozdan keyin qayta urinib ko‘ring.";
  if (/PO.?Token|Proof of Origin|GVS.*403|token.*required/i.test(message)) return "⚠️ YouTube ushbu video uchun maxsus tasdiqlash tokenini talab qilyapti.";
  if (/JavaScript challenge|challenge solver|No supported JavaScript runtime|requires a JS runtime|unsupported.*Node\.js/i.test(message)) return "⚠️ YouTube xavfsizlik tekshiruvini bajarib bo‘lmadi.";
  if (/HTTP Error 403/i.test(message)) return "⚠️ Media manbasi 403 ruxsat xatosini qaytardi.";
  if (/Requested format is not available|No video formats found/i.test(message)) return "⚠️ Bu video uchun yuklab olish mumkin bo‘lgan format topilmadi.";
  if (/hajm limitidan katta|hajm limitidan oshdi|hajmi belgilangan limitdan katta|file is too large|maximum size/i.test(message)) return "⚠️ Fayl serverdagi hajm limitidan katta. Kichikroq sifat yoki qisqaroq videoni sinab ko‘ring.";
  if (/SSRF|private|reserved|unsafe redirect|ruxsat yo‘q/i.test(message)) return "⚠️ Xavfsizlik sababli ushbu havolani ochishga ruxsat berilmadi.";
  if (/No video could be found|No video formats found|Havoladan rasm yoki video topilmadi|ochiq rasm yoki video manzili topilmadi/i.test(message)) return "⚠️ Bu havolada ochiq rasm yoki video topilmadi. To‘g‘ridan-to‘g‘ri post yoki video havolasini yuboring.";
  return "❌ Media yuklab bo‘lmadi. Boshqa havolani sinab ko‘ring.";
}

async function handleUpdate(update, token) {
  const message = update?.message;
  if (!message?.chat?.id || !message?.text) return;
  const chatId = message.chat.id;
  const text = message.text.trim();
  const userId = String(message.from?.id ?? chatId);
  const now = Date.now();

  if (text.startsWith("/help") || text.startsWith("/about")) {
    await sendMessage(token, chatId, "Loadify — media havolalaridan rasm va videolarni yuklab beruvchi bot.\n\nHavolani yuboring. Fayl hajmi odatda 45 MB gacha (server sozlamasiga bog‘liq). Ayrim platformalar server tomonidan vaqtincha cheklanishi mumkin.");
    return;
  }
  if (text.startsWith("/start")) {
    let replyMarkup;
    try {
      const bot = await getMe(token);
      replyMarkup = { inline_keyboard: [[{ text: "➕ Guruhga qo‘shish", url: "https://t.me/" + bot.username + "?startgroup=true" }]] };
    } catch (error) { console.warn("[Loadify] Could not prepare group invite button:", error?.message || error); }
    await sendMessage(token, chatId,
      "🎬 Loadify — Video Downloader Bot\n\nSalom! 👋 Rasm yoki video havolasini yuboring.\nDo‘stlaringiz bilan ham foydalanish uchun meni guruhingizga qo‘shing!",
      replyMarkup ? { reply_markup: replyMarkup } : {});
    return;
  }

  const url = extractUrl(text);
  if (!url) { await sendMessage(token, chatId, "Rasm yoki video havolasini yuboring."); return; }
  const last = lastAcceptedAt.get(userId) || 0;
  if (activeUsers.has(userId) || now - last < USER_COOLDOWN_MS) {
    await sendMessage(token, chatId, "⏳ Iltimos, keyingi havolani yuborishdan oldin biroz kuting.");
    return;
  }

  activeUsers.add(userId);
  lastAcceptedAt.set(userId, now);
  if (lastAcceptedAt.size > 10_000) {
    const cutoff = now - USER_COOLDOWN_MS * 4;
    for (const [id, timestamp] of lastAcceptedAt) if (timestamp < cutoff && !activeUsers.has(id)) lastAcceptedAt.delete(id);
  }

  let result;
  try {
    result = await downloadMedia(url);
    if (result.mediaType === "photo") await sendPhoto(token, chatId, result.filePath);
    else await sendVideo(token, chatId, result.filePath);
  } catch (error) {
    console.error("[Loadify] Media job failed:", error?.stack || error);
    await sendMessage(token, chatId, userFacingError(error));
  } finally {
    if (result?.filePath) await fs.promises.rm(result.filePath, { force: true }).catch(() => {});
    activeUsers.delete(userId);
  }
}
module.exports = { handleUpdate, extractUrl, userFacingError };
