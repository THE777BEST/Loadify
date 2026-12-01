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
- YouTube tries the default extractor, then generates a video-bound WebPO token for the `mweb` client, then falls back to `web_safari` HLS and `web_embedded`
- Instagram profile URLs can return the latest active Stories (up to 10) from the connected Business/Creator account via Meta Graph API
- Bundled FFmpeg converts non-MP4 videos to H.264/AAC MP4 when possible
- Temporary files and cookie files are removed after use
- Webhook secret is derived server-side from the bot token; no separate webhook secret is required
- No Apify dependency and no bot token in source code

## Instagram Stories (optional)

The profile-link feature uses Meta's official Instagram Graph API. It can read Stories only for the Instagram professional account (Business or Creator) that has authorized and is connected to the Meta app. It does **not** retrieve Stories from arbitrary users' profiles.

1. Create/configure a Meta app with Instagram Graph API using Facebook Login.
2. Connect the Business/Creator Instagram account to a Facebook Page managed by the authorizing Facebook user.
3. Grant the app the required Instagram/Page read permissions (commonly `instagram_basic`, `pages_show_list`, and `pages_read_engagement`) and generate a Page access token for the connected Page.
4. In Vercel → Project → Settings → Environment Variables, set:
   - `INSTAGRAM_ACCESS_TOKEN` — Page access token (keep it private)
   - `INSTAGRAM_USER_ID` — connected Instagram User ID
   - `INSTAGRAM_GRAPH_API_VERSION` — optional; defaults to `v27.0`
5. Redeploy the project after adding the variables.

Then send the connected account's profile URL to the bot. Loadify checks the account username against the connected account, fetches active Stories, filters to the last 24 hours, and sends up to the 10 newest image/video items. Stories are not available when the connected account has none active. Private or unrelated profiles are not fetched.

Do not paste access tokens into Telegram or commit them to GitHub.

## Deploy to Vercel

1. Import `THE777BEST/Loadify` into Vercel. The project pins Node.js `26.x` so yt-dlp can use a supported JavaScript runtime.
2. Add the environment variable:
   - `TELEGRAM_BOT_TOKEN` — token from BotFather
3. Optional settings:
   - `MAX_DOWNLOAD_MB` — maximum downloaded file size in MB (default: 45)
   - `YTDLP_COOKIES` — optional Netscape-format cookies for sites that require authentication. Treat this as a sensitive session credential; never commit it or share it.
   - `YTDLP_PROXY` — optional sticky residential HTTP(S) proxy URL. The same proxy is used for PO Token generation and yt-dlp media requests; a rotating proxy that changes IP mid-download can invalidate the video-bound token. Store credentials as an encrypted Vercel environment variable. SOCKS5 is not supported by the current PO Token proxy client.
4. Deploy the project.
5. Open `https://<your-vercel-domain>/api/setup-page` to register the Telegram webhook. The page calls the setup endpoint automatically.

## Run on your own computer (recommended for YouTube)

YouTube blocks Vercel's datacenter IPs, but accepts normal home connections. The same bot can run locally with Telegram long polling, so no proxy is needed.

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. `git clone https://github.com/THE777BEST/Loadify.git && cd Loadify && npm install`
3. Copy `.env.example` to `.env` and set `TELEGRAM_BOT_TOKEN`.
4. `npm start` and leave the window open.

yt-dlp is found on your `PATH`, or downloaded automatically for Windows, macOS, Linux and ARM and refreshed every 12 hours. Optional settings in `.env`:

- `YTDLP_COOKIES_FILE` - path to a Netscape cookies file (no size limit, unlike an environment variable).
- `YTDLP_PATH` - use a specific yt-dlp binary.
- `LOCAL_MAX_PARALLEL` - simultaneous downloads (default 2).

Telegram allows only one of webhook or polling. `npm start` deletes the webhook, so the Vercel deployment stops receiving messages. To switch back, stop the local bot and open `https://<your-vercel-domain>/api/setup-page`.

## Important limitations

- The direct extractor only handles direct media URLs and pages exposing standard Open Graph / Twitter video metadata. It is not a universal social-media extractor.
- Platform recognition only selects the extraction order; it does not guarantee that a platform will allow downloads. yt-dlp support, public access, cookies, and platform-side restrictions still apply.
- yt-dlp is best-effort. Some platforms require authentication, browser challenges, signatures, or additional dependencies.
- YouTube may block requests from datacenter IP addresses. Loadify now generates a per-video WebPO token using `bgutils-js` and supplies it to yt-dlp's `mweb` client. This may restore formats that require a GVS PO Token, but it does not guarantee access from a datacenter IP that YouTube has blocked. If the server IP is blocked, configure a sticky residential proxy with `YTDLP_PROXY` so token generation and media requests leave through the same IP. `web_safari` HLS is a further fallback; YouTube can change its behavior or withhold formats. `web_embedded` only works for videos that allow embedding. Cookies may still be needed for account restrictions, and neither tokens nor cookies guarantee access from a blocked IP.
- yt-dlp failure output is now preserved in Vercel runtime logs; the bot gives more specific messages for bot checks, PO Token failures, and JavaScript challenge errors.
- Vercel Functions run the downloader inside the function itself; no separate worker/server is required. The yt-dlp Linux executable is downloaded on the first cold invocation into writable `/tmp`, then reused while that instance stays warm. The download is verified against the official release SHA-256 manifest before execution; if verification cannot be completed, the binary is rejected.
- Vercel Functions have a read-only deployment filesystem and writable `/tmp` scratch space (up to 500 MB). Loadify uses this scratch space for yt-dlp, media files, cookies, and FFmpeg output. Large or concurrent downloads can exhaust scratch space or memory.
- On the current Hobby plan, the webhook Function has a 300-second maximum duration. The yt-dlp fallback attempts, token generation, optional FFmpeg conversion, and Telegram upload all share that same request budget; a slow platform can still time out.
- The app's default download cap is 45 MB (configurable up to 49 MB) to leave room below Telegram's hosted Bot API upload ceiling. This is an application/Telegram constraint, not a Vercel 45 MB media limit.
- The bot uses Telegram's hosted Bot API, so uploads are limited to 50 MB. The default 45 MB download cap leaves room for the multipart upload.
- FFmpeg conversion can take additional time. If conversion fails, Loadify keeps the original file when possible.
- Only download content you have the right to access and redistribute. Respect platform terms and copyright rules.

## Local syntax check

```bash
npm run check
```
