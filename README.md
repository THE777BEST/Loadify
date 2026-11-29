# Loadify

Telegram media downloader bot built for Vercel Node.js Functions.

## Features

- Telegram webhook endpoint: `/api/webhook`
- `/start`, `/help`, and `/about` commands
- Two-stage downloader:
  1. Lightweight JavaScript direct-media / Open Graph extractor
  2. yt-dlp Linux binary fallback (downloaded into `/tmp` on demand)
- Temporary files are removed after upload
- Webhook secret validation is supported
- No Apify dependency and no bot token in source code

## Deploy to Vercel

1. Import `THE777BEST/Loadify` into Vercel.
2. Add environment variables:
   - `TELEGRAM_BOT_TOKEN` — token from BotFather
   - `TELEGRAM_WEBHOOK_SECRET` — optional random secret
   - `MAX_DOWNLOAD_MB` — optional, default 45
3. Deploy the project.
4. Register the webhook by opening this URL in a browser, replacing the placeholders:

```text
https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook?url=https://<YOUR-VERCEL-DOMAIN>/api/webhook&secret_token=<YOUR_WEBHOOK_SECRET>
```

If you do not set `TELEGRAM_WEBHOOK_SECRET`, omit the `secret_token` query parameter.

## Important limitations

- The JavaScript extractor only handles direct video URLs and pages exposing standard Open Graph / Twitter video metadata. It is not a universal social-media extractor.
- yt-dlp is a best-effort fallback. Some sites require cookies, browser challenges, signatures, or additional dependencies; those cases may fail.
- The function has a finite execution duration and temporary storage. Large/long downloads may time out. Vercel Hobby functions are limited to 5 minutes with Fluid Compute; actual limits depend on the Vercel plan and configuration.
- Telegram Bot API upload limits and the configured `MAX_DOWNLOAD_MB` also constrain file size.
- Only download content you have the right to access and redistribute. Respect each platform's terms and copyright rules.

## Local syntax check

```bash
npm run check
```

This repository does not contain the previous hosted bot source, so this is a clean initial implementation rather than a migration of old code.
