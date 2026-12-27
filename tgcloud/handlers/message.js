import { api } from 'sdk';
import { inspectLink } from '../lib/links.js';

const HELP = [
  '🎬 Loadify — Telegram Serverless edition',
  '',
  'Havolani yuboring — Loadify uning platformasini aniqlaydi.',
  '',
  '⚠️ Muhim: ushbu Serverless versiyada video yuklab olish yo‘q. Telegram Serverless tashqi npm paketlari, fayl tizimi va yt-dlp/FFmpeg executable dasturlarini qo‘llamaydi.',
  '',
  'Buyruqlar: /start, /help'
].join('\n');

export default async function (message) {
  const chatId = message?.chat?.id;
  if (!chatId) return;

  const text = String(message.text ?? '').trim();
  if (!text) {
    await api.sendMessage({ chat_id: chatId, text: 'Iltimos, matn yoki media havolasini yuboring. /help' });
    return;
  }

  if (/^\/(start|help)(?:@\w+)?(?:\s|$)/i.test(text)) {
    await api.sendMessage({ chat_id: chatId, text: HELP });
    return;
  }

  const match = text.match(/https?:\/\/[^\s<>]+/i);
  if (!match) {
    await api.sendMessage({ chat_id: chatId, text: 'Media havolasini yuboring. Qo‘llanma: /help' });
    return;
  }

  const result = inspectLink(match[0]);
  if (!result.valid) {
    await api.sendMessage({ chat_id: chatId, text: '⚠️ Havola noto‘g‘ri yoki qo‘llab-quvvatlanmaydigan manzil.' });
    return;
  }

  await api.sendMessage({
    chat_id: chatId,
    text: '🔎 Havola aniqlandi: ' + result.platform + '\n\nHozirgi Serverless versiyada faqat havolani tekshirish va bot bilan muloqot ishlaydi. Video faylni yuklab olish funksiyasi bu rejimda mavjud emas.'
  });
}
