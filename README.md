# Loadify

Telegram media downloader bot built for Vercel Node.js Functions.

## Features

- Telegram webhook endpoint: `/api/webhook`
- `/start`, `/help`, and `/about` commands
- Platform-aware two-stage downloader:
  1. For recognized YouTube, Instagram, TikTok, and X/Twitter URLs, try yt-dlp first to avoid mistaking preview metadata for the original media
  2. For other links, use the direct media / Open Graph metadata extractor first
  3. Keep the alternate extractor as a fallback in both cases
- Exact hostname matching for platform detection; lookalike domains are not treated as supported platforms
- Prefers H.264/AAC MP4 where available, with safe format fallbacks
- YouTube has a second `web_embedded` extraction attempt for public videos that allow embedding
- Bundled FFmpeg converts non-MP4 videos to H.264/AAC MP4 when possible
- Temporary files and cookie files are removed after use
- Webhook secret is derived server-side from the bot token; no separate webhook secret is required
- No Apify dependency and no bot token in source code

## Deploy to Vercel

1. Import `THE777BEST/Loadify` into Vercel. The project pins Node.js `26.x` so yt-dlp can use a supported JavaScript runtime.
2. Add the environment variable:
   - `TELEGRAM_BOT_TOKEN` — token from BotFather
3. Optional settings:
   - `MAX_DOWNLOAD_MB` — maximum downloaded file size in MB (default: 45)
   - `YTDLP_COOKIES` — optional Netscape-format cookies for sites that require authentication. Treat this as a sensitive session credential; never commit it or share it.
4. Deploy the project.
5. Open `https://<your-vercel-domain>/api/setup-page` to register the Telegram webhook. The page calls the setup endpoint automatically.

## Important limitations

- The direct extractor only handles direct media URLs and pages exposing standard Open Graph / Twitter video metadata. It is not a universal social-media extractor.
- Platform recognition only selects the extraction order; it does not guarantee that a platform will allow downloads. yt-dlp support, public access, cookies, and platform-side restrictions still apply.
- yt-dlp is best-effort. Some platforms require authentication, browser challenges, signatures, or additional dependencies.
- YouTube may block requests from datacenter IP addresses. Some formats also require PO Tokens. The `web_embedded` fallback only works for videos that allow embedding; it is not a general workaround for private, restricted, or non-embeddable videos. Cookies can sometimes help with access restrictions, but do not guarantee access.
- yt-dlp failure output is now preserved in Vercel runtime logs; the bot gives more specific messages for bot checks, PO Token failures, and JavaScript challenge errors.
- Vercel functions have finite execution time and temporary storage. Large or long downloads may time out.
- The bot uses Telegram's hosted Bot API, so uploads are limited to 50 MB. The default 45 MB download cap leaves room for the multipart upload.
- FFmpeg conversion can take additional time. If conversion fails, Loadify keeps the original file when possible.
- Only download content you have the right to access and redistribute. Respect platform terms and copyright rules.

## Local syntax check

```bash
npm run check
```
