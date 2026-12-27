import { api, cache } from "sdk";
import { directMedia } from "../lib/media.js";

const hint = "Ochiq HTTPS havolasini yuboring. JPG yoki PNG rasm 5 MB, MP4 video 20 MB gacha.";
const help = "Loadify — Telegram Serverless beta. " + hint +
  "\nPost va Reels sahifalaridan video ajratish, YouTube videolarini yuklash va formatni o‘zgartirish bu versiyada mavjud emas.";

export default async function messageHandler(message) {
  const chat_id = message?.chat?.id;
  if (!chat_id || !message.text || message.from?.is_bot) return;
  const reply = (text, options = {}) => api.sendMessage({ chat_id, text, ...options });
  const text = message.text.trim();
  const command = /^\/(\w+)(?:@(\w+))?(?:\s|$)/i.exec(text);
  if (command) {
    if (command[2] && command[2].toLowerCase() !== "loadifymediabot") return;
    switch (command[1].toLowerCase()) {
      case "start":
        return reply("🎬 Salom! Men Loadify botiman. " + hint, {
          reply_markup: { inline_keyboard: [[{
            text: "➕ Guruhga qo‘shish", url: "https://t.me/LoadifyMediaBot?startgroup=true"
          }]] }
        });
      case "help":
      case "about":
        return reply(help);
    }
  }

  const url = text.match(/https?:\/\/[^\s<>]+/i)?.[0]?.replace(/[),.!?]+$/, "");
  if (!url) return reply(hint);
  const kind = directMedia(url);
  if (!kind) return reply(help);

  const user = message.from?.id ?? chat_id;
  if (!await cache.add("loadify:cooldown:" + user, 1, { ttl: 8 })) {
    return reply("⏳ Keyingi havolani yuborishdan oldin biroz kuting.");
  }

  // Telegram downloads the URL itself. No binary data crosses the V8 sandbox.
  try {
    if (kind === "photo") await api.sendPhoto({ chat_id, photo: url });
    else await api.sendVideo({ chat_id, video: url, supports_streaming: true });
  } catch (error) {
    if (error?.code !== 400) throw error;
    await reply("Telegram faylni yubora olmadi. Havola, format va hajmni tekshiring. " + hint);
  }
}
