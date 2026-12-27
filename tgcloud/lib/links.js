const PLATFORMS = [
  ['youtube', /(^|\.)youtube\.com$|(^|\.)youtu\.be$/i],
  ['instagram', /(^|\.)instagram\.com$/i],
  ['tiktok', /(^|\.)tiktok\.com$/i],
  ['facebook', /(^|\.)facebook\.com$|(^|\.)fb\.watch$/i],
  ['x/twitter', /(^|\.)x\.com$|(^|\.)twitter\.com$/i],
  ['pinterest', /(^|\.)pinterest\.com$|(^|\.)pin\.it$/i],
  ['vimeo', /(^|\.)vimeo\.com$/i],
  ['dailymotion', /(^|\.)dailymotion\.com$/i],
  ['linkedin', /(^|\.)linkedin\.com$/i]
];

export function inspectLink(input) {
  let url;
  try {
    url = new URL(String(input));
  } catch {
    return { valid: false, platform: null };
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { valid: false, platform: null };
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname || hostname === 'localhost' || !hostname.includes('.')) {
    return { valid: false, platform: null };
  }

  const match = PLATFORMS.find(([, pattern]) => pattern.test(hostname));
  return { valid: true, platform: match?.[0] ?? 'direct link' };
}
