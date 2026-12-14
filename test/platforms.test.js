const test = require("node:test");
const assert = require("node:assert/strict");
const { detectPlatform, getExtractorOrder } = require("../lib/platforms");
const { resolveShortTikTokUrl, safeUrl, isBlockedAddress } = require("../lib/downloader");

test("detects supported platforms on their real domains and subdomains", () => {
  const cases = [
    ["https://www.youtube.com/watch?v=abc", "youtube"],
    ["https://youtu.be/abc", "youtube"],
    ["https://www.instagram.com/reel/abc/", "instagram"],
    ["https://m.tiktok.com/@user/video/123", "tiktok"],
    ["https://twitter.com/user/status/123", "x"],
    ["https://mobile.x.com/user/status/123", "x"]
  ];
  for (const [url, expected] of cases) assert.equal(detectPlatform(url), expected, url);
});

test("does not classify lookalike or unrelated domains", () => {
  const cases = [
    "https://instagram.com.evil.example/video", "https://notx.com/video",
    "https://youtube.com.example.org/watch?v=abc", "https://example.com/?next=https://tiktok.com/video",
    "ftp://youtube.com/video", "not a url"
  ];
  for (const url of cases) assert.equal(detectPlatform(url), null, url);
});

test("extractor order prefers yt-dlp for known platforms", () => {
  assert.deepEqual(getExtractorOrder("https://www.youtube.com/watch?v=abc"), ["yt-dlp", "direct"]);
  assert.deepEqual(getExtractorOrder("https://www.instagram.com/reel/abc/"), ["yt-dlp", "direct"]);
  assert.deepEqual(getExtractorOrder("https://cdn.example.com/video.mp4"), ["direct"]);
});

test("blocks private, loopback, link-local, shared and reserved IPv4 ranges", () => {
  for (const ip of ["0.0.0.0","10.1.2.3","100.64.0.1","127.0.0.1","169.254.169.254","172.16.0.1","172.31.255.255","192.0.0.8","192.0.0.9","192.0.2.1","192.168.1.1","198.18.0.1","198.51.100.4","203.0.113.9","224.0.0.1","255.255.255.255"]) {
    assert.equal(isBlockedAddress(ip), true, ip);
  }
  for (const ip of ["1.1.1.1","8.8.8.8","93.184.216.34"]) assert.equal(isBlockedAddress(ip), false, ip);
});

test("blocks private and special IPv6 ranges", () => {
  for (const ip of ["::","::1","fc00::1","fe80::1","ff02::1","2001:db8::1","2002::1","64:ff9b::a00:1","64:ff9b:1::1","::ffff:127.0.0.1"]) {
    assert.equal(isBlockedAddress(ip), true, ip);
  }
  assert.equal(isBlockedAddress("2606:4700:4700::1111"), false);
});

test("rejects unsafe schemes, embedded credentials and private IP URLs", () => {
  for (const url of ["file:///etc/passwd","ftp://example.com/a","http://127.0.0.1/","http://169.254.169.254/latest/meta-data/","http://user:pass@example.com/","http://localhost/"]) {
    assert.throws(() => safeUrl(url), undefined, url);
  }
  assert.equal(safeUrl("https://example.com/video.mp4").hostname, "example.com");
});

test("resolves TikTok short links through the validated redirect implementation", async () => {
  let requestedUrl;
  const fakeRequest = async (url, options) => {
    requestedUrl = url.href;
    assert.match(options.headers.accept, /text\/html/);
    return {
      url: new URL("https://www.tiktok.com/@creator/video/1234567890123456789"),
      response: { statusCode: 200, resume() {} }
    };
  };
  const resolved = await resolveShortTikTokUrl("https://vt.tiktok.com/ZSsPeeUy9/", fakeRequest);
  assert.equal(requestedUrl, "https://vt.tiktok.com/ZSsPeeUy9/");
  assert.equal(resolved.hostname, "www.tiktok.com");
  assert.equal(resolved.pathname, "/@creator/video/1234567890123456789");
});

test("does not request redirect resolution for normal TikTok URLs", async () => {
  const resolved = await resolveShortTikTokUrl("https://www.tiktok.com/@creator/video/1234567890123456789", async () => {
    throw new Error("request should not run");
  });
  assert.equal(resolved.hostname, "www.tiktok.com");
});


test("revalidates every redirect and rejects a public URL redirecting to loopback", async () => {
  const { requestPublic } = require("../lib/downloader");
  let requestCount = 0;
  await assert.rejects(
    requestPublic("https://public.example/media", {}, 0, {
      resolvePublicAddresses: async () => [{ address: "93.184.216.34", family: 4 }],
      requestOnce: async () => {
        requestCount++;
        return {
          statusCode: 302,
          headers: { location: "http://127.0.0.1/latest/meta-data/" },
          destroy() {}
        };
      }
    }),
    /Private|reserved/
  );
  assert.equal(requestCount, 1);
});

test("rejects a DNS answer set containing both public and private addresses", async () => {
  const { requestPublic } = require("../lib/downloader");
  await assert.rejects(
    requestPublic("https://mixed.example/media", {}, 0, {
      resolvePublicAddresses: async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "169.254.169.254", family: 4 }
      ],
      requestOnce: async () => { throw new Error("request must not be made"); }
    }),
    /DNS private/
  );
});
