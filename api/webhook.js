const crypto = require("node:crypto");
const { handleUpdate } = require("../lib/bot");

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function getWebhookSecret(token) {
  return crypto.createHmac("sha256", token).update("loadify:telegram-webhook:v1").digest("hex");
}

module.exports = async function webhook(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    res.status(500).json({ ok: false, error: "TELEGRAM_BOT_TOKEN is not configured" });
    return;
  }

  const expectedSecret = getWebhookSecret(token);
  if (!safeEqual(req.headers["x-telegram-bot-api-secret-token"], expectedSecret)) {
    res.status(401).json({ ok: false, error: "Unauthorized webhook" });
    return;
  }

  try {
    await handleUpdate(req.body, token);
    res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Webhook error:", error?.stack || error);
    res.status(200).json({ ok: true, warning: "Update processing failed" });
  }
};
