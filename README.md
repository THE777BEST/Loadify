# Loadify — Telegram Serverless edition

Loadify's Serverless-only edition runs on Telegram's managed Serverless runtime. It does not use Azure, Railway, Vercel, a VPS, a persistent Node.js worker, webhooks managed by the project, or Telegram long polling.

## Current scope

- Responds to `/start` and `/help`.
- Extracts and validates HTTP(S) links from messages.
- Identifies known media platforms: YouTube, Instagram, TikTok, Facebook, X/Twitter, Pinterest, Vimeo, Dailymotion and LinkedIn.
- Uses Telegram Serverless' managed update handlers and Bot API.
- Does not download, convert, or upload media files.

## Important limitation

Telegram Serverless runs JavaScript in an isolated V8 environment. Its modules can import only the built-in `sdk` and project modules. Runtime npm packages, filesystem access, and external executables such as `yt-dlp` and `FFmpeg` are not available. Therefore the former downloader implementation cannot run in this Serverless-only edition. This is an intentional scope reduction, not a working video downloader.

## Project layout

```
tgcloud/
  handlers/message.js
  lib/links.js
tgcloud.jsonc
```

## Local checks

Requires Node.js 18 or newer.

```bash
npm install
npm test
```

## Connect to BotFather Serverless

1. In @BotFather, open the bot and enable **Serverless**.
2. Open **Serverless → CLI Access** and copy the CLI access token. This is separate from the Telegram bot API token; never commit it.
3. In this repository, run:

```bash
npm install
npx tgcloud login
npx tgcloud status
npx tgcloud run handlers/message '{ chat: { id: 123 }, text: "/start" }'
npx tgcloud push
npx tgcloud webhook
```

The CLI login token is stored in the local ignored `.tgcloud/` directory. Do not paste it into chat or commit it.

Telegram Serverless manages the webhook automatically based on deployed handlers. Do not run the old long-polling worker at the same time.

## Tests

The local tests cover URL parsing and platform recognition. They do not prove that the bot is deployed or that media downloads work.
