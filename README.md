# Loadify

Loadify has two separate runtimes. The full Telegram media downloader runs on one persistent Linux VPS using long polling. The [Telegram Serverless beta port](SERVERLESS.md) supports commands and direct public photo and MP4 links only. The instructions below apply to the VPS.

## Runtime architecture

1. worker.js runs as one persistent Node.js process under systemd or PM2.
2. Telegram updates are fetched with getUpdates in batches of at most three.
3. Each batch is processed with bounded concurrency; media downloads are limited per Telegram user.
4. The polling offset is persisted atomically in LOADIFY_STATE_DIR after the batch finishes.
5. Media downloads stream to private temporary files, are uploaded to Telegram from disk, and are deleted in finally cleanup.
6. yt-dlp and FFmpeg run as child processes with hard timeouts and process-group termination.

## Supported platforms

- YouTube
- Instagram public posts and Reels
- TikTok, including short links
- X / Twitter
- Facebook
- Pinterest
- Vimeo
- Dailymotion
- LinkedIn
- Direct public image/video URLs

Platform extraction is performed by yt-dlp for recognized platforms. Unknown hosts use the direct-media extractor only.

## Requirements

- Ubuntu 24.04 or another supported Linux distribution
- Node.js 26.x
- yt-dlp available in PATH or configured with YTDLP_PATH
- FFmpeg (the npm ffmpeg-static package is used when conversion is required)
- A Telegram bot token from BotFather

## Environment

Copy .env.example to a private environment file. Required:

- TELEGRAM_BOT_TOKEN — Telegram bot token.

Optional:

- MAX_DOWNLOAD_MB — download cap, default 45 MB, hard-capped at 49 MB.
- USER_COOLDOWN_MS — per-user media request cooldown, default 8000 ms.
- LOADIFY_STATE_DIR — persistent polling-state directory, default ~/.local/state/loadify.
- YTDLP_COOKIES — Netscape-format cookies content; keep secret.
- YTDLP_COOKIES_FILE — path to a private Netscape-format cookie file.
- YTDLP_PROXY — optional HTTP(S) proxy.
- YTDLP_PATH — optional absolute path to yt-dlp.

Never commit .env, bot tokens, cookies, or proxy credentials.

## Install on Azure Ubuntu

The following assumes the repository is at /home/azureuser/Loadify and the service account is azureuser.

~~~bash
cd /home/azureuser/Loadify
npm install --no-audit --no-fund
npm run check
npm test
sudo install -d -m 0750 -o root -g azureuser /etc/loadify
sudo install -m 0640 -o root -g azureuser .env.example /etc/loadify/loadify.env
sudoedit /etc/loadify/loadify.env
sudo install -d -m 0755 /etc/systemd/journald.conf.d
sudo install -m 0644 deploy/journald.conf /etc/systemd/journald.conf.d/loadify.conf
sudo systemctl restart systemd-journald
sudo install -m 0644 deploy/loadify.service /etc/systemd/system/loadify.service
sudo systemctl daemon-reload
sudo systemctl enable --now loadify
sudo systemctl status loadify --no-pager
~~~

Set the actual bot token in /etc/loadify/loadify.env before starting the service. Do not paste it into shell history or commit it.

## systemd operations

~~~bash
sudo systemctl restart loadify
sudo systemctl stop loadify
sudo systemctl status loadify --no-pager
sudo journalctl -u loadify -n 200 --no-pager
sudo journalctl -u loadify -f
~~~

The service runs as azureuser, restarts on failure, stores polling state in /var/lib/loadify, and uses journald for logs.

## PM2 alternative

Use PM2 instead of systemd, never both for the same worker:

~~~bash
sudo npm install --global pm2
cd /home/azureuser/Loadify
set -a; source /etc/loadify/loadify.env; set +a
pm2 start deploy/ecosystem.config.cjs
pm2 save
pm2 startup systemd
~~~

Run the exact sudo env PATH=... pm2 startup ... command printed by PM2. Configure TELEGRAM_BOT_TOKEN and other variables in the PM2 environment before starting. For log rotation:

~~~bash
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 10M
pm2 set pm2-logrotate:retain 7
pm2 set pm2-logrotate:compress true
~~~

## Development checks

~~~bash
npm install
npm run check
npm test
npm start
~~~

## Reliability and security notes

- Keep exactly one worker instance for a bot token; Telegram polling does not support competing consumers.
- The offset file is atomically replaced and fsynced. If a process stops mid-batch, unfinished updates may be delivered again; update processing is therefore at-least-once, not exactly-once.
- Direct media HTTP requests resolve DNS, reject private/reserved address ranges, pin the resolved address for the connection, and revalidate every redirect.
- yt-dlp is invoked only for recognized platform hosts. The supplied systemd unit applies outbound IP filters to the worker and its yt-dlp/FFmpeg child processes, denying private, loopback, link-local, shared, multicast and reserved ranges. It permits the local systemd-resolved stub at 127.0.0.53 so DNS resolution continues to work. Keep the systemd unit enabled in production; PM2 alone does not apply these cgroup network filters.
- Direct HTTP connections independently resolve DNS, reject any mixed public/private DNS answer set, pin the selected public IP for the connection, and revalidate every redirect.
- The direct downloader streams to disk and enforces the configured size cap while receiving bytes.
- A 49 MB cap does not guarantee every Telegram media type or account can accept a file of that size. Leave headroom where necessary.
- YouTube and other platforms can impose IP, authentication, regional, or format restrictions. The bot cannot guarantee extraction for every public URL.
- Only download content you have the right to access and redistribute. Respect platform terms and copyright rules.
