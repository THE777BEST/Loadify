const fs = require("node:fs");
const path = require("node:path");

async function telegram(token, method, payload) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) {
    throw new Error(data.description || `Telegram API request failed: ${response.status}`);
  }
  return data.result;
}

async function getMe(token) {
  return telegram(token, "getMe", {});
}

async function sendMessage(token, chatId, text, extra = {}) {
  return telegram(token, "sendMessage", {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
    ...extra
  });
}

async function uploadFile(token, method, field, chatId, filePath, mimeType) {
  const bytes = await fs.promises.readFile(filePath);
  const form = new FormData();
  form.append("chat_id", String(chatId));
  if (method === "sendVideo") form.append("supports_streaming", "true");
  form.append(field, new Blob([bytes], { type: mimeType }), path.basename(filePath));
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    body: form
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) {
    throw new Error(data.description || `Telegram upload failed: ${response.status}`);
  }
  return data.result;
}

async function sendVideo(token, chatId, filePath) {
  return uploadFile(token, "sendVideo", "video", chatId, filePath, "video/mp4");
}

async function sendPhoto(token, chatId, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".webp" || ext === ".gif") {
    return uploadFile(token, "sendDocument", "document", chatId, filePath, ext === ".gif" ? "image/gif" : "image/webp");
  }
  const mimeType = ext === ".png" ? "image/png" : "image/jpeg";
  return uploadFile(token, "sendPhoto", "photo", chatId, filePath, mimeType);
}

module.exports = { telegram, getMe, sendMessage, sendVideo, sendPhoto };
