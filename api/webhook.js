const crypto = require("node:crypto");
const { waitUntil } = require("@vercel/functions");
const { handleUpdate } = require("../lib/bot");

function getWebhookSecret(token) {
  const configured = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (configured) {
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(configured)) throw new Error("Invalid TELEGRAM_WEBHOOK_SECRET format.");
    return configured;
  }
  return crypto.createHmac("sha256", token).update("loadify:telegram-webhook:v1").digest("hex");
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

module.exports = function webhook(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return res.status(500).json({ ok: false, error: "TELEGRAM_BOT_TOKEN is not configured" });

  let expectedSecret;
  try { expectedSecret = getWebhookSecret(token); }
  catch (error) {
    console.error("Webhook secret configuration error:", error.message);
    return res.status(500).json({ ok: false, error: "Webhook secret configuration is invalid" });
  }
  if (!safeEqual(req.headers["x-telegram-bot-api-secret-token"], expectedSecret)) {
    return res.status(401).json({ ok: false, error: "Unauthorized webhook" });
  }

  // Acknowledge Telegram immediately; Vercel keeps this promise alive up to maxDuration.
  const processing = Promise.resolve().then(() => handleUpdate(req.body, token)).catch(error => {
    console.error("Webhook update processing failed:", error?.stack || error);
  });
  waitUntil(processing);
  return res.status(200).json({ ok: true, accepted: true });
}
