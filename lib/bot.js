const fs = require("node:fs");
const { sendMessage, sendVideo } = require("./telegram");
const { downloadVideo } = require("./downloader");

function extractUrl(text) {
  return text?.match(/https?:\\/\\/[^\\s<>]+/i)?.[0]?.replace(/[),.!?]+$/, "");
}

async function handleUpdate(update, token) {
  const message = update?.message;
  if (!message?.chat?.id || !message?.text) return;

  const chatId = message.chat.id;
  const text = message.text.trim();

  if (text.startsWith("/start")) {
    await sendMessage(token, chatId, "Salom! 👋\nVideo havolasini yuboring.");
    return;
  }

  const url = extractUrl(text);
  if (!url) {
    await sendMessage(token, chatId, "Video havolasini yuboring.");
    return;
  }

  let result;
  try {
    result = await downloadVideo(url);
    await sendVideo(token, chatId, result.filePath);
  } catch (error) {
    console.error("Download failed:", error?.stack || error);
    await sendMessage(token, chatId, "❌ Videoni yuklab bo‘lmadi. Boshqa havolani sinab ko‘ring.");
  } finally {
    if (result?.filePath) {
      await fs.promises.rm(result.filePath, { force: true }).catch(() => {});
    }
  }
}

module.exports = { handleUpdate };
