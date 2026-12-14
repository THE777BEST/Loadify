"use strict";
const fs = require("node:fs");
const path = require("node:path");

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function telegramRequest(url, init, timeoutMs) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.ok) return data.result;
    const retryAfter = Number(data.parameters?.retry_after);
    if ((response.status === 429 || data.error_code === 429) && attempt < 3 && Number.isFinite(retryAfter) && retryAfter > 0) {
      await sleep(Math.min(retryAfter, 300) * 1000);
      continue;
    }
    const error = new Error(data.description || ("Telegram API request failed: " + response.status));
    error.retryAfter = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null;
    throw error;
  }
  throw new Error("Telegram API retry limit reached.");
}

async function telegram(token, method, payload = {}) {
  return telegramRequest("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  }, 30_000);
}
async function getMe(token) { return telegram(token, "getMe", {}); }
async function sendMessage(token, chatId, text, extra = {}) {
  return telegram(token, "sendMessage", { chat_id: chatId, text, disable_web_page_preview: true, ...extra });
}
function mimeForExtension(ext) {
  return ({
    ".mp4": "video/mp4", ".m4v": "video/x-m4v", ".mov": "video/quicktime",
    ".webm": "video/webm", ".mkv": "video/x-matroska", ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
    ".gif": "image/gif", ".avif": "image/avif"
  })[ext] || "application/octet-stream";
}
async function uploadFile(token, method, field, chatId, filePath, mimeType) {
  const form = new FormData();
  form.append("chat_id", String(chatId));
  if (method === "sendVideo") form.append("supports_streaming", "true");
  const blob = await fs.openAsBlob(filePath, { type: mimeType });
  form.append(field, blob, path.basename(filePath));
  return telegramRequest("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST",
    body: form
  }, 150_000);
}
async function sendVideo(token, chatId, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mimeType = mimeForExtension(ext);
  if (ext === ".mp4" || ext === ".m4v") return uploadFile(token, "sendVideo", "video", chatId, filePath, mimeType);
  return uploadFile(token, "sendDocument", "document", chatId, filePath, mimeType);
}
async function sendPhoto(token, chatId, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mimeType = mimeForExtension(ext);
  if ([".webp", ".gif", ".avif"].includes(ext)) return uploadFile(token, "sendDocument", "document", chatId, filePath, mimeType);
  try { return await uploadFile(token, "sendPhoto", "photo", chatId, filePath, mimeType); }
  catch (error) {
    if (!String(error?.message || "").includes("IMAGE_PROCESS_FAILED")) throw error;
    console.warn("[Loadify] Telegram rejected photo processing; retrying as document.");
    return uploadFile(token, "sendDocument", "document", chatId, filePath, mimeType);
  }
}
module.exports = { telegram, getMe, sendMessage, sendVideo, sendPhoto };
