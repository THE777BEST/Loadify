const crypto = require("node:crypto");

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

module.exports = async function setup(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!token || !secret) {
    return res.status(500).json({ ok: false, error: "Bot token or webhook secret is not configured" });
  }

  if (!safeEqual(req.headers["x-setup-secret"], secret)) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  const host = String(req.headers.host || "");
  if (!/^[a-z0-9.-]+$/i.test(host) || !host.endsWith(".vercel.app")) {
    return res.status(400).json({ ok: false, error: "Unexpected deployment host" });
  }

  const baseUrl = `https://${host}`;
  const api = `https://api.telegram.org/bot${token}`;

  try {
    const meResponse = await fetch(`${api}/getMe`, { signal: AbortSignal.timeout(10000) });
    const me = await meResponse.json();
    if (!meResponse.ok || !me.ok) {
      return res.status(502).json({ ok: false, stage: "getMe", error: me.description || "Telegram token validation failed" });
    }

    const hookResponse = await fetch(`${api}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: `${baseUrl}/api/webhook`,
        secret_token: secret,
        allowed_updates: ["message"],
        drop_pending_updates: false
      }),
      signal: AbortSignal.timeout(15000)
    });
    const hook = await hookResponse.json();
    if (!hookResponse.ok || !hook.ok) {
      return res.status(502).json({ ok: false, stage: "setWebhook", bot: me.result.username, error: hook.description || "Webhook registration failed" });
    }

    const infoResponse = await fetch(`${api}/getWebhookInfo`, { signal: AbortSignal.timeout(10000) });
    const info = await infoResponse.json();
    return res.status(200).json({
      ok: true,
      bot: { username: me.result.username, first_name: me.result.first_name },
      webhook: {
        registered: hook.result === true,
        url: info?.result?.url || `${baseUrl}/api/webhook`,
        pending_update_count: info?.result?.pending_update_count ?? null,
        last_error_date: info?.result?.last_error_date ?? null,
        last_error_message: info?.result?.last_error_message ?? null
      }
    });
  } catch (error) {
    console.error("Setup error:", error?.stack || error);
    return res.status(502).json({ ok: false, error: "Could not contact Telegram API" });
  }
};
