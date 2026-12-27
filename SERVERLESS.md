# Loadify on Telegram Serverless beta

Target bot **@LoadifyMediaBot**. This is a partial port for evaluation. It has
no bot credentials, live connection or deployment. Keep the VPS version for
full social media extraction.

## What runs where

| Feature | Serverless version |
|---|---|
| Updates | Telegram delivers a Message directly to `tgcloud/handlers/message.js`. No polling process, offset file, local lock file or systemd service. |
| Commands | Uzbek /start, group invitation, /about and /help. The invite and command mentions use the target bot username. |
| Direct links | First link in text, public HTTPS DNS name, JPG/JPEG/PNG or MP4 path, optional query. Telegram downloads it via sendPhoto or sendVideo. Requires a correct MIME type and Telegram access to the file. |
| Limits | URL delivery allows 5 MB photos and 20 MB videos. The VPS default of 45 MB does not apply. No document fallback for arbitrary formats. |
| Social pages | No extraction from YouTube, Instagram, TikTok, X, Facebook, Pinterest, Vimeo, Dailymotion or LinkedIn. The bot explains the limitation. |
| Rate control | Atomic SDK cache.add per user for 8 seconds across calls. Cache can evict entries. Unlike the VPS active-user lock, this does not exclude requests for the entire duration of a slow send. |

The isolated V8 runtime supports project JavaScript and the SDK. It lacks
Node.js child processes, local files and runtime npm packages. The existing
yt-dlp executable, FFmpeg conversion, cookie files, proxy setup and YouTube
PO token helper cannot run as implemented. Background tasks use the same
runtime. SDK fetch documents text responses and a 30 MB total cap even for
streams. InputFile supports uploads of existing bytes (10 MB photo, 50 MB
other), but does not extract media or convert a public page to video.

Telegram handles hosting, scaling, updates and Bot API authentication.
The SDK also offers durable KV, a SQL database, tasks and schedules.
This port needs only api and cache, with no schema migration or external
media service. Full parity would require a separate trusted extraction and
conversion service or retaining the VPS worker. No such service is connected.

## Boundaries and verification

- Only tgcloud JavaScript modules run on Telegram. The nested package.json
  marks ES modules for local Node tests. The root tgcloud.jsonc manages no
  schedules or Mini App assets. Keep .tgcloud/ private.
- The handler passes URLs to Telegram, never to SDK fetch. It rejects literal
  IPs, credentials, ports and malformed hosts. DNS and redirect handling are
  delegated to Telegram. This does not reproduce the VPS DNS pinning or
  systemd egress filters. Use public URLs only. No URL is stored in cache.
- Run `node --test test/serverless.test.mjs` locally with modern Node
  (project target 26). Tests substitute the SDK and exercise the actual
  handler. `npm run check` and `npm test` cover both runtimes.
- Platform validation remains outstanding. The official CLI's run command
  executes on Telegram with real side effects even without a deployment.
  In a later authorized test, verify the invite, MIME handling, size boundaries,
  concurrent requests, rate limits and delivery failures in a controlled chat.
- A managed webhook and getUpdates are mutually exclusive for the same bot.
  Before any authorized cutover, inspect existing cloud modules and webhook
  state, plan pending-update handling and rollback, and coordinate stopping
  polling with webhook activation. Do not copy polling-state.json into the
  handler. Restoring polling requires releasing the webhook first.

## Official references

- [Telegram Serverless runtime and modules](https://core.telegram.org/bots/serverless#the-module-system)
- [SDK, files, HTTP and cache](https://core.telegram.org/bots/serverless#the-sdk)
- [CLI run](https://core.telegram.org/bots/serverless#run) and [managed webhook](https://core.telegram.org/bots/serverless#webhook)
- [Bot API file delivery](https://core.telegram.org/bots/api#sending-files) and [update delivery](https://core.telegram.org/bots/api#getting-updates)
