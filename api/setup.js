const crypto = require("node:crypto");

function getWebhookSecret(token) {
  const configured = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (configured) {
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(configured)) throw new Error("Invalid TELEGRAM_WEBHOOK_SECRET format.");
    return configured;
  }
  return crypto.createHmac("sha256", token).update("loadify:telegram-webhook:v1").digest("hex");
}

module.exports = async function setup(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return res.status(500).json({ ok: false, error: "TELEGRAM_BOT_TOKEN is not configured" });

  let secret;
  try { secret = getWebhookSecret(token); }
  catch (error) {
    console.error("Webhook secret configuration error:", error.message);
    return res.status(500).json({ ok: false, error: "Webhook secret configuration is invalid" });
  }

  // Always use the stable production alias, never a preview deployment hostname.
  const baseUrl = "https://loadify-bbest.vercel.app";
  const api = `https://api.telegram.org/bot${token}`;
  try {
    const meResponse = await fetch(`${api}/getMe`, { signal: AbortSignal.timeout(10000) });
    const me = await meResponse.json();
    if (!meResponse.ok || !me.ok) return res.status(502).json({ ok: false, stage: "getMe", error: me.description || "Telegram token validation failed" });

    const hookResponse = await fetch(`${api}/setWebhook`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: `${baseUrl}/api/webhook`, secret_token: secret, allowed_updates: ["message"], drop_pending_updates: false }),
      signal: AbortSignal.timeout(15000)
    });
    const hook = await hookResponse.json();
    if (!hookResponse.ok || !hook.ok) return res.status(502).json({ ok: false, stage: "setWebhook", bot: me.result.username, error: hook.description || "Webhook registration failed" });

    const infoResponse = await fetch(`${api}/getWebhookInfo`, { signal: AbortSignal.timeout(10000) });
    const info = await infoResponse.json();
    if (!infoResponse.ok || !info.ok) return res.status(502).json({ ok: false, stage: "getWebhookInfo", bot: me.result.username, error: info.description || "Could not verify webhook" });

    const webhookInfo = info.result || {};
    const expectedUrl = `${baseUrl}/api/webhook`;
    const registered = webhookInfo.url === expectedUrl;
    return res.status(registered ? 200 : 502).json({
      ok: registered,
      bot: { username: me.result.username, first_name: me.result.first_name },
      webhook: { registered, url: webhookInfo.url || null, expected_url: expectedUrl, pending_update_count: webhookInfo.pending_update_count ?? null, last_error_date: webhookInfo.last_error_date ?? null, last_error_message: webhookInfo.last_error_message ?? null }
    });
  } catch (error) {
    console.error("Setup error:", error?.stack || error);
    return res.status(502).json({ ok: false, error: "Could not contact Telegram API" });
  }
}
