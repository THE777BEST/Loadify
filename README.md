# Loadify

Loadify is a Telegram media-downloader bot. **Railway is the primary production runtime**: a persistent Node.js worker uses Telegram long polling, so no browser tab or manual webhook setup is needed.

## Railway runtime

1. Railway deploys this GitHub repository's `main` branch.
2. The start command runs `npm start` → `node worker.js`.
3. On startup, the worker validates the bot token and calls Telegram `deleteWebhook` with `drop_pending_updates: false`, preserving queued updates.
4. The worker continuously calls Telegram `getUpdates` (long polling), then passes each message to the shared `lib/bot.js` handler.
5. Downloads and temporary media files are processed on the persistent Railway service.

**Do not enable the Vercel webhook at the same time as Railway polling.** Telegram supports one update-delivery mode per bot. The Railway worker intentionally removes the webhook when it starts.

## Deploy on Railway

The Railway project is connected to `THE777BEST/Loadify`, branch `main`. Pushes to `main` trigger deployments.

Required Railway Production variable:

- `TELEGRAM_BOT_TOKEN` — token from BotFather.

Optional variables:

- `MAX_DOWNLOAD_MB` — maximum downloaded file size in MB (default 45; capped at 49).
- `YTDLP_PROXY` — sticky residential HTTP(S) proxy.
- `YTDLP_COOKIES` — Netscape-format cookies for sites that require authentication.
- `YTDLP_PATH` — optional path to a yt-dlp binary.
- `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_USER_ID`, `INSTAGRAM_GRAPH_API_VERSION` — Meta Graph API configuration for the connected professional Instagram account.

Set variables in Railway → Loadify → Variables. Railway redeploys the service after variable changes. The service must remain running for long polling.

## Features

- Telegram commands: `/start`, `/help`, and `/about`
- Media links from YouTube, Instagram, TikTok, and X/Twitter
- TikTok short-link redirect resolution
- yt-dlp and direct-media/Open Graph fallback extraction
- YouTube player-client fallbacks and PO Token generation
- FFmpeg conversion to H.264/AAC MP4 when possible
- Optional Instagram Stories for the connected professional account (Business/Creator) through Meta Graph API
- Temporary media files are removed after processing

## Runtime behavior

- Long polling uses a 50-second Telegram wait and exponential retry backoff when Telegram/network errors occur.
- Updates are processed sequentially to avoid duplicate concurrent downloads from one worker.
- The polling offset advances after each update, including failed messages, so a single bad update cannot block the queue.
- Railway restarts the process according to its deployment restart policy.
- The worker validates `TELEGRAM_BOT_TOKEN` at startup and logs the bot username, never the token.
- The default download cap is 45 MB to stay below Telegram's hosted Bot API upload limit with headroom.
- YouTube may block datacenter IPs. A proxy or cookies may help in some cases, but neither guarantees access.
- Instagram Stories are available only for the professional account connected to the authorized Meta app, not arbitrary profiles.

## Vercel webhook compatibility

The `api/webhook.js` and `api/setup.js` files remain for the optional Vercel webhook deployment. Do not register or enable that webhook while the Railway worker is running: it will conflict with `getUpdates` polling. If switching back to Vercel, stop the Railway worker first, then register the webhook.

## Local checks

```bash
npm install
npm run check
npm test
npm start
``

Only download content you have the right to access and redistribute. Respect platform terms and copyright rules.
