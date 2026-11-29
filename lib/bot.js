const fs = require("node:fs");
const { getMe, sendMessage, sendVideo, sendPhoto } = require("./telegram");
const { downloadMedia } = require("./downloader");

function extractUrl(text) {
  return text?.match(/https?:\/\/[^\s<>]+/i)?.[0]?.replace(/[),.!?]+$/, "");
}

function userFacingError(error) {
  const message = String(error?.message || error || "");
  if (/Sign in to confirm you're not a bot|confirm you're not a bot|HTTP Error 403/i.test(message)) {
    return "⚠️ YouTube serverimizdan avtomatik yuklab olishni vaqtincha chekladi. Birozdan keyin qayta urinib ko‘ring.";
  }
  if (/Requested format is not available/i.test(message)) {
    return "⚠️ Bu videoning yuklab olish mumkin bo‘lgan formatini topa olmadim. Boshqa havolani sinab ko‘ring.";
  }
  if (/hajm limitidan katta|hajm limitidan oshdi|hajmi belgilangan limitdan katta|file is too large|maximum size/i.test(message)) {
    return "⚠️ Video 45 MB limitidan katta. Kichikroq sifat yoki qisqaroq videoni sinab ko‘ring.";
  }
  if (/No video could be found|No video formats found|Havoladan rasm yoki video topilmadi|ochiq rasm yoki video manzili topilmadi/i.test(message)) {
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
    await sendMessage(token, chatId, userFacingError(error));
  } finally {
    if (result?.filePath) {
      await fs.promises.rm(result.filePath, { force: true }).catch(() => {});
    }
  }
}

module.exports = { handleUpdate };
