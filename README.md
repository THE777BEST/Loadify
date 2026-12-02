# Loadify

Loadify is a Telegram media-downloader bot hosted entirely on **Vercel Functions**. Telegram sends updates to a Vercel webhook. There is no VPS, permanent Node.js worker, PM2 process, or browser tab that must stay open.

## How it runs

1. Telegram stores the webhook URL https://loadify-bbest.vercel.app/api/webhook.
2. When a user sends a message, Telegram makes an HTTPS POST request to that URL.
3. Vercel starts api/webhook.js, validates Telegram's secret header, and acknowledges the update.
4. The function continues processing the message using Vercel waitUntil(), subject to the configured 300-second maximum duration.
5. The bot downloads media, uploads it to Telegram, and removes temporary files.

Vercel Functions scale down while idle. Telegram wakes the function by calling the webhook when a new update arrives. Do not use long polling or run getUpdates alongside this webhook.

## Features

- Telegram commands: /start, /help, and /about
- Media links from YouTube, Instagram, TikTok, and X/Twitter
- TikTok short-link redirect resolution
- yt-dlp and direct-media/Open Graph fallback extraction
- YouTube player-client fallbacks and PO Token generation
- FFmpeg conversion to H.264/AAC MP4 when possible
- Optional Instagram Stories for the connected professional account (Business/Creator) through Meta Graph API
- Temporary media files are removed after processing

## Vercel environment variables

Required Production variable:
- TELEGRAM_BOT_TOKEN — token from BotFather.

Recommended Production variable:
- TELEGRAM_WEBHOOK_SECRET — 1–256 characters, only letters, digits, underscore, or hyphen. If omitted, the app derives an HMAC secret from the bot token.

Optional variables:
- MAX_DOWNLOAD_MB — maximum downloaded file size in MB (default 45; capped at 49).
- YTDLP_PROXY — sticky residential HTTP(S) proxy.
- YTDLP_COOKIES — Netscape-format cookies for sites that require authentication.
- YTDLP_PATH — optional path to a yt-dlp binary.
- INSTAGRAM_ACCESS_TOKEN, INSTAGRAM_USER_ID, INSTAGRAM_GRAPH_API_VERSION — Meta Graph API configuration for the connected professional Instagram account.

After changing environment variables, redeploy so the functions receive the new values.

## Register or verify the Telegram webhook

This is normally a one-time setup. Open https://loadify-bbest.vercel.app/api/setup-page and click the webhook check/reconnect button. The endpoint registers the stable production URL and verifies it using Telegram getWebhookInfo. Pending updates are preserved.

After successful registration, you do not need to revisit this page. Telegram keeps the webhook registered until it is changed or deleted.

## Local checks

Run npm install, npm run check, and npm test.

There is deliberately no npm start polling worker in this repository. Do not run getUpdates polling or call deleteWebhook while using production webhook mode.

## Operational limits

- Vercel Functions are request-driven, not permanently running processes. Telegram webhook delivery wakes the function.
- The webhook acknowledges quickly; processing continues through waitUntil() and remains subject to the function's 300-second maximum duration. Very slow downloads/uploads can still exceed that limit.
- Vercel temporary storage is not durable. Downloaded media is stored in the function's temporary directory and removed after use.
- Serverless invocations can run concurrently. Do not rely on in-memory state for persistent queues, locks, or sessions.
- The default download cap is 45 MB to stay below Telegram's hosted Bot API upload limit with headroom.
- YouTube may block datacenter IPs. A proxy or cookies may help, but neither guarantees access.
- Platform support does not guarantee that a particular post is downloadable.
- Instagram Stories are available only for the professional account connected to the authorized Meta app, not arbitrary profiles.
- Only download content you have the right to access and redistribute. Respect platform terms and copyright rules.