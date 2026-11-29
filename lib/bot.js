const fs = require("node:fs");
const { sendMessage, sendVideo } = require("./telegram");
const { downloadVideo } = require("./downloader");

function extractUrl(text) {
  return text?.match(/https?:\/\/[^\s<>]+/i)?.[0]?.replace(/[),.!?]+$/, "");
}

async function handleUpdate(update, token) {
  const message = update?.message;
  if (!message?.chat?.id || !message?.text) return;
  const chatId = message.chat.id;
  const text = message.text.trim();

  if (text.startsWith("/start")) {
    await sendMessage(token, chatId,
      "Salom! Men Loadify — havoladan video yuklab beruvchi botman.\n\n" +
      "Video havolasini yuboring.\n" +
      "/help — yordam\n" +
      "/about — bot haqida\n\n" +
      "Eslatma: barcha saytlar va yopiq/private videolar qo‘llab-quvvatlanishi kafolatlanmaydi."
    );
    return;
  }

  if (text.startsWith("/help")) {
    await sendMessage(token, chatId,
      "Ishlatish: video havolasini yuboring.\n" +
      "Bot avval JavaScript direct extractor’ni, u ishlamasa yt-dlp’ni sinaydi.\n" +
      "Hajm limiti: " + (process.env.MAX_DOWNLOAD_MB || "45") + " MB."
    );
    return;
  }

  if (text.startsWith("/about")) {
    await sendMessage(token, chatId, "Loadify — Vercel serverless muhitida ishlaydigan Telegram media downloader.");
    return;
  }

  const url = extractUrl(text);
  if (!url) {
    await sendMessage(token, chatId, "Video havolasini yuboring. Masalan: https://example.com/video");
    return;
  }

  await sendMessage(token, chatId, "⏳ Havola tekshirilmoqda, video yuklanmoqda...");
  let result;
  try {
    result = await downloadVideo(url);
    await sendVideo(token, chatId, result.filePath, `Loadify • ${result.method}`);
    await sendMessage(token, chatId, "✅ Tayyor!");
  } catch (error) {
    console.error("Download failed:", error?.stack || error);
    await sendMessage(token, chatId,
      "❌ Videoni yuklab bo‘lmadi. Sayt himoyasi, video hajmi yoki Vercel vaqt limiti sabab bo‘lishi mumkin.\n\n" +
      "Texnik sabab: " + String(error.message || "Noma’lum xato").slice(0, 700)
    );
  } finally {
    if (result?.filePath) await fs.promises.rm(result.filePath, { force: true }).catch(() => {});
  }
}

module.exports = { handleUpdate };
