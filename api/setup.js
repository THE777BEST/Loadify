const crypto = require("node:crypto");

function getWebhookSecret(token) {
  return crypto.createHmac("sha256", token).update("loadify:telegram-webhook:v1").digest("hex");
}

async function readBotAndWebhook(token) {
  const api = `https://api.telegram.org/bot${token}`;
  const [meResponse, infoResponse] = await Promise.all([
    fetch(`${api}/getMe`, { signal: AbortSignal.timeout(10000) }),
    fetch(`${api}/getWebhookInfo`, { signal: AbortSignal.timeout(10000) })
  ]);
  const [me, info] = await Promise.all([meResponse.json(), infoResponse.json()]);
  if (!meResponse.ok || !me.ok) throw Object.assign(new Error(me.description || "Telegram token validation failed"), { stage: "getMe" });
  if (!infoResponse.ok || !info.ok) throw Object.assign(new Error(info.description || "Could not read webhook status"), { stage: "getWebhookInfo" });
  return { me: me.result, info: info.result || {} };
}

module.exports = async function setup(req, res) {
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return res.status(500).json({ ok: false, error: "TELEGRAM_BOT_TOKEN is not configured" });

  const baseUrl = "https://loadify-bbest.vercel.app";
  const expectedUrl = `${baseUrl}/api/webhook`;
  const api = `https://api.telegram.org/bot${token}`;

  try {
    // GET is read-only and lets us inspect Telegram's current webhook without
    // changing it. POST is the explicit one-time registration/reconnect action.
    if (req.method === "POST") {
      const hookResponse = await fetch(`${api}/setWebhook`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: expectedUrl,
          secret_token: getWebhookSecret(token),
          allowed_updates: ["message"],
          drop_pending_updates: false
        }),
        signal: AbortSignal.timeout(15000)
      });
      const hook = await hookResponse.json();
      if (!hookResponse.ok || !hook.ok) {
        return res.status(502).json({ ok: false, stage: "setWebhook", error: hook.description || "Webhook registration failed" });
      }
    }

    const { me, info } = await readBotAndWebhook(token);
    const registered = info.url === expectedUrl;
    return res.status(registered ? 200 : 409).json({
      ok: registered,
      bot: { username: me.username, first_name: me.first_name },
      webhook: {
        registered,
        url: info.url || null,
        expected_url: expectedUrl,
        pending_update_count: info.pending_update_count ?? null,
        last_error_date: info.last_error_date ?? null,
        last_error_message: info.last_error_message ?? null
      }
    });
  } catch (error) {
    console.error("Setup/status error:", error?.stack || error);
    return res.status(502).json({ ok: false, stage: error.stage || "telegram", error: error.message || "Could not contact Telegram API" });
  }
};
