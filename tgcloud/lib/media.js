// Only pass a narrow subset of URLs to Telegram. Do not fetch user input here.
// This is a syntax check, not DNS resolution or redirect validation.
export function directMedia(url) {
  if (url.length > 2048 || /[^\x21-\x7e]|[\\<>"`]/.test(url)) return null;
  const match = /^https:\/\/([^/?#]+)(\/[^?#]*)(?:\?[^#]*)?$/i.exec(url);
  if (!match) return null;
  const [, host, path] = match;
  const labels = host.split(".");
  if (host.length > 253 || labels.length < 2 ||
      !labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
      !/^[a-z]{2,63}$/i.test(labels[labels.length - 1]) ||
      /\.(localhost|local|internal|home|lan|arpa|onion|invalid|test|example)$/i.test(host)) return null;

  if (/\.(jpe?g|png)$/i.test(path)) return "photo";
  if (/\.mp4$/i.test(path)) return "video";
  return null;
}
