# Loadify

Telegram media downloader bot. The production bot runs as a persistent Node.js worker on a VPS using Telegram long polling. It does not require opening a website or keeping a browser tab open.

## Features

- Telegram commands: `/start`, `/help`, and `/about`
- Media links from YouTube, Instagram, TikTok, and X/Twitter
- Platform-aware extraction with yt-dlp and direct-media/Open Graph fallback
- Prefers H.264/AAC MP4 where available
- YouTube WebPO token generation and fallback extractors
- Optional Instagram Stories for the connected professional account (Business/Creator) through Meta Graph API
- FFmpeg conversion to H.264/AAC MP4 when possible
- Temporary media and cookie files are removed after processing
- No Apify dependency and no secrets committed to source control

## Deploy to a VPS (recommended)

The VPS worker uses long polling. It runs continuously in the background and receives Telegram messages directly. No public URL, domain, webhook setup page, or inbound port is required.

### 1. Requirements

- Ubuntu 22.04/24.04 VPS (or another Linux server)
- Node.js 26.x
- Git
- Enough disk space for temporary video downloads and FFmpeg

### 2. Install and configure

```bash
sudo apt update
sudo apt install -y git curl ffmpeg
```

Install Node.js 26.x using the official NodeSource setup or your preferred Node version manager, then:

```bash
git clone https://github.com/THE777BEST/Loadify.git
cd Loadify
npm install
cp .env.example .env
nano .env
```

Set at least:

```env
TELEGRAM_BOT_TOKEN=your_botfather_token
```

Keep `.env` private. Never commit it or paste the token into chat.

### 3. Start it permanently with PM2

```bash
sudo npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

Run the command printed by `pm2 startup` (it creates the system service), then verify:

```bash
pm2 status
pm2 logs loadify
```

PM2 restarts the worker if it crashes and starts it again after a VPS reboot.

### 4. Telegram mode

Telegram supports either a webhook or long polling for a bot, not both. When the VPS worker starts, it calls `deleteWebhook` and begins long polling. From that point, Telegram sends updates to the VPS worker. The Vercel webhook is not used.

You do **not** need to open `/api/setup-page` or any website for the VPS worker to keep running.

## Optional: Vercel webhook mode

The repository retains `api/webhook.js`, `api/setup.js`, and `api/setup-page.js` for deployments that intentionally use Vercel Functions instead of the VPS worker.

To switch back to Vercel webhook mode:
1. Stop the VPS worker: `pm2 stop loadify`.
2. Open `https://<your-vercel-domain>/api/setup-page` once to register the webhook again.

Do not run the VPS polling worker and Vercel webhook at the same time.

## Environment variables

Required:
- `TELEGRAM_BOT_TOKEN` — token from BotFather.

Optional:
- `MAX_DOWNLOAD_MB` — maximum downloaded file size in MB (default: 45).
- `YTDLP_COOKIES` — Netscape-format cookies for sites that require authentication. Treat as a sensitive session credential.
- `YTDLP_PROXY` — sticky residential HTTP(S) proxy. Use the same egress IP for PO Token generation and yt-dlp media requests.
- `YTDLP_COOKIES_FILE` — path to a Netscape cookies file.
- `YTDLP_PATH` — path to a specific yt-dlp binary.
- `LOCAL_MAX_PARALLEL` — simultaneous downloads (default: 2).
- `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_USER_ID`, `INSTAGRAM_GRAPH_API_VERSION` — optional Meta Graph API configuration for the connected professional Instagram account.

## Instagram Stories limitations

The Stories feature uses Meta's official Instagram Graph API. It can read Stories only for the Instagram professional account (Business or Creator) that authorized the Meta app and is connected to it. It cannot retrieve Stories from arbitrary Instagram profiles.

## Important limitations

- Platform recognition only selects extraction order; it does not guarantee a platform allows downloads.
- Some platforms require authentication, browser challenges, signatures, or additional dependencies.
- YouTube may block datacenter IPs. A VPS IP can also be blocked; a sticky residential proxy may be needed. PO Tokens and cookies do not guarantee access.
- The direct extractor handles direct media URLs and pages exposing standard Open Graph/Twitter video metadata; it is not a universal downloader.
- The default download cap is 45 MB to leave room below Telegram's hosted Bot API upload ceiling.
- Only download content you have the right to access and redistribute. Respect platform terms and copyright rules.

## Checks

```bash
npm run check
npm test
```
