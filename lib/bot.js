const fs = require("node:fs");
const { getMe, sendMessage, sendVideo, sendPhoto } = require("./telegram");
const { downloadMedia } = require("./downloader");

function extractUrl(text) {
  return text?.match(/https?:\/\/[^\s<>]+/i)?.[0]?.replace(/[),.!?]+$/, "");
}

async function handleUpdate(update, token) {
  const message = update?.message;
  if (!message?.chat?.id || !message?.text) return;

  const chatId = message.chat.id;
  const text = message.text.trim();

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
    await sendMessage(token, chatId, "❌ Media yuklab bo‘lmadi. Boshqa havolani sinab ko‘ring.");
  } finally {
    if (result?.filePath) {
      await fs.promises.rm(result.filePath, { force: true }).catch(() => {});
    }
  }
}

module.exports = { handleUpdate };
