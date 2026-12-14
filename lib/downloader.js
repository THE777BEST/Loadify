const fs = require("node:fs");
const crypto = require("node:crypto");
const os = require("node:os");
const path = require("node:path");
const dns = require("node:dns").promises;
const net = require("node:net");
const http = require("node:http");
const https = require("node:https");
const { Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { spawn } = require("node:child_process");
const { detectPlatform, getExtractorOrder } = require("./platforms");
const configuredMaxMb = Number(process.env.MAX_DOWNLOAD_MB || 45);
const MAX_DOWNLOAD_MB = Number.isFinite(configuredMaxMb)
  ? Math.min(49, Math.max(1, configuredMaxMb))
  : 45;
const MAX_BYTES = MAX_DOWNLOAD_MB * 1024 * 1024;
const blockedV6 = new net.BlockList();
for (const [subnet, bits] of [["::",128],["::1",128],["::ffff:0:0",96],["64:ff9b::",96],["64:ff9b:1::",48],["100::",64],["2001::",23],["2001:db8::",32],["2002::",16],["fc00::",7],["fe80::",10],["ff00::",8]]) blockedV6.addSubnet(subnet,bits,"ipv6");
function isBlockedIPv4(address) {
  const p=address.split(".").map(Number); if(p.length!==4||p.some(n=>!Number.isInteger(n)||n<0||n>255)) return true;
  const [a,b]=p;
  return a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===0||b===168))||(a===192&&b===88&&p[2]===99)||(a===198&&((b===18||b===19)||(b===51&&p[2]===100)))||(a===203&&b===0&&p[2]===113);
}
function isBlockedAddress(address) {
  const family=net.isIP(address); if(family===4) return isBlockedIPv4(address); if(family!==6) return true;
  const value=address.toLowerCase();
  if(value.startsWith("::ffff:")) {
    const tail=value.slice(7); if(net.isIP(tail)===4) return isBlockedIPv4(tail);
    const g=tail.split(":"); if(g.length===2&&g.every(x=>/^[a-f0-9]{1,4}$/.test(x))) { const n=g.map(x=>parseInt(x,16)); return isBlockedIPv4([n[0]>>8,n[0]&255,n[1]>>8,n[1]&255].join(".")); }
    return true;
  }
  if(blockedV6.check(address,"ipv6")) return true;
  return !/^[23][0-9a-f]{3}:/i.test(address);
}
function normalizedHostname(url) { return url.hostname.replace(/^\[|\]$/g, "").toLowerCase(); }
function safeUrl(input) {
  let url; try { url=input instanceof URL?new URL(input.href):new URL(String(input)); } catch { throw new Error("Havola noto‘g‘ri."); }
  if(!["http:","https:"].includes(url.protocol)) throw new Error("Faqat http/https havolalar qabul qilinadi.");
  if(url.username||url.password) throw new Error("URL ichidagi login/parolga ruxsat yo‘q.");
  const hostname=normalizedHostname(url);
  if(hostname==="localhost"||hostname.endsWith(".localhost")) throw new Error("Private yoki reserved manzilga ruxsat yo‘q.");
  if(net.isIP(hostname)&&isBlockedAddress(hostname)) throw new Error("Private yoki reserved IP manzilga ruxsat yo‘q.");
  return url;
}
async function resolvePublicAddresses(hostname) {
  if(net.isIP(hostname)) { if(isBlockedAddress(hostname)) throw new Error("Private yoki reserved IP manzilga ruxsat yo‘q."); return [{address:hostname,family:net.isIP(hostname)}]; }
  const records=await dns.lookup(hostname,{all:true,verbatim:true});
  if(!records.length||records.some(r=>isBlockedAddress(r.address))) throw new Error("DNS private, loopback, link-local yoki reserved IP manziliga yechildi; so‘rov bloklandi.");
  return records;
}
function requestOnce(url,method,headers,pinned) {
  return new Promise((resolve,reject)=>{
    const transport=url.protocol==="https:"?https:http;
    const req=transport.request({protocol:url.protocol,hostname:normalizedHostname(url),port:url.port||undefined,path:url.pathname+url.search,method,headers:{host:url.host,...headers},agent:false,servername:net.isIP(normalizedHostname(url))?undefined:normalizedHostname(url),lookup:(_h,_o,cb)=>cb(null,pinned.address,pinned.family)},resolve);
    req.setTimeout(30_000,()=>req.destroy(new Error("HTTP request timed out."))); req.on("error",reject); req.end();
  });
}
async function requestPublic(input,options={},redirects=0,deps={}) {
  const url=safeUrl(input);
  const resolver=deps.resolvePublicAddresses||resolvePublicAddresses;
  const requester=deps.requestOnce||requestOnce;
  const addresses=await resolver(normalizedHostname(url));
  if(!Array.isArray(addresses)||!addresses.length||addresses.some(record=>isBlockedAddress(record.address))) {
    throw new Error("DNS private, loopback, link-local yoki reserved IP manziliga yechildi; so‘rov bloklandi.");
  }
  const response=await requester(url,options.method||"GET",options.headers||{},addresses[0]);
  if([301,302,303,307,308].includes(response.statusCode)) {
    const location=response.headers.location; response.destroy(); if(!location) throw new Error("Redirect javobida Location yo‘q.");
    if(redirects>=5) throw new Error("Redirect limiti oshib ketdi.");
    const next=safeUrl(new URL(location,url));
    return requestPublic(next,{method:response.statusCode===303?"GET":(options.method||"GET"),headers:options.headers||{}},redirects+1,deps);
  }
  return {response,url};
}
function createSizeLimiter(maxBytes) {
  let total=0; return new Transform({transform(chunk,encoding,callback){total+=chunk.length;if(total>maxBytes)callback(new Error("Fayl hajmi belgilangan limitdan katta."));else callback(null,chunk);}});
}
async function readLimited(response,maxBytes) {
  const chunks=[]; let total=0;
  for await(const chunk of response){total+=chunk.length;if(total>maxBytes){response.destroy();throw new Error("Sahifa hajmi xavfsizlik limitidan oshdi.");}chunks.push(chunk);}
  return Buffer.concat(chunks,total).toString("utf8");
}
function execFileAsync(command,args,options={}) {
  return new Promise((resolve,reject)=>{
    const child=spawn(command,args,{cwd:options.cwd,env:options.env||process.env,windowsHide:true,detached:process.platform!=="win32",stdio:["ignore","pipe","pipe"]});
    let stdout="",stderr="",settled=false,timedOut=false,killTimer;
    const max=options.maxBuffer||4*1024*1024;
    const append=(s,c)=>{const v=s+c.toString("utf8");return v.length>max?v.slice(-max):v;};
    child.stdout.on("data",c=>{stdout=append(stdout,c);}); child.stderr.on("data",c=>{stderr=append(stderr,c);});
    const killTree=signal=>{try{if(process.platform!=="win32"&&child.pid)process.kill(-child.pid,signal);else child.kill(signal);}catch{}};
    const timeout=options.timeout>0?setTimeout(()=>{timedOut=true;killTree("SIGTERM");killTimer=setTimeout(()=>killTree("SIGKILL"),1500);killTimer.unref?.();},options.timeout):null; timeout?.unref?.();
    child.once("error",error=>{if(settled)return;settled=true;clearTimeout(timeout);clearTimeout(killTimer);reject(error);});
    child.once("close",(code,signal)=>{if(settled)return;settled=true;clearTimeout(timeout);clearTimeout(killTimer);if(timedOut||code!==0){const error=new Error(timedOut?"Process timed out after "+options.timeout+"ms":"Process exited with code "+code+(signal?" ("+signal+")":""));error.code=code;error.signal=signal;error.stdout=stdout;error.stderr=stderr;error.killed=timedOut;reject(error);}else resolve({stdout,stderr});});
  });
}

const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36";
let ytDlpPathPromise;
let ytDlpRuntimeLogPromise;

function getYouTubeVideoId(input) {
  const url = input instanceof URL ? input : new URL(input);
  const host = url.hostname.toLowerCase();
  let videoId = null;

  if (host === "youtu.be") {
    videoId = url.pathname.split("/").filter(Boolean)[0] || null;
  } else if (host === "youtube.com" || host.endsWith(".youtube.com")) {
    videoId = url.searchParams.get("v");
    if (!videoId) {
      const match = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
      videoId = match?.[1] || null;
    }
  }

  if (!/^[a-zA-Z0-9_-]{11}$/.test(String(videoId || ""))) {
    throw new Error("YouTube havolasidan video ID aniqlanmadi.");
  }
  return videoId;
}

function getYouTubeFallbackPlan() {
  return [
    { name: "yt-dlp-default", options: { timeoutMs: 45000 } },
    {
      name: "yt-dlp-mweb-po-token",
      options: {
        youtubePlayerClient: "mweb",
        generatePoToken: true,
        timeoutMs: 45000
      }
    },
    {
      name: "yt-dlp-web-safari",
      options: {
        youtubePlayerClient: "web_safari",
        useCookies: false,
        timeoutMs: 20000
      }
    },
    {
      name: "yt-dlp-web-embedded",
      options: {
        youtubePlayerClient: "web_embedded",
        useCookies: false,
        timeoutMs: 20000
      }
    }
  ];
}

function sameDirectory(a, b) {
  const left = path.resolve(a);
  const right = path.resolve(b);
  return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
}


function getMeta(html, keys) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const attrs = {};
    for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
    }
    const key = (attrs.property || attrs.name || "").toLowerCase();
    if (keys.includes(key) && attrs.content) return attrs.content.replace(/&amp;/g, "&");
  }
  return null;
}

function parseMedia(html, pageUrl) {
  const video = getMeta(html, ["og:video", "og:video:url", "og:video:secure_url", "twitter:player:stream"]);
  const image = getMeta(html, ["og:image", "og:image:url", "twitter:image", "twitter:image:src"]);
  for (const [value, mediaType] of [[video, "video"], [image, "photo"]]) {
    if (value) {
      try { return { url: new URL(value, pageUrl).toString(), mediaType }; } catch {}
    }
  }
  return null;
}

function extensionFor(type, mediaType) {
  if (type.includes("png")) return "png";
  if (type.includes("webp")) return "webp";
  if (type.includes("gif")) return "gif";
  if (type.includes("jpeg") || type.includes("jpg")) return "jpg";
  if (type.includes("quicktime")) return "mov";
  if (type.includes("webm")) return "webm";
  return mediaType === "photo" ? "jpg" : "mp4";
}

async function saveResponse(response, finalUrl) {
  if(response.statusCode<200||response.statusCode>=300){response.resume();throw new Error("Media faylni yuklab bo‘lmadi: HTTP "+response.statusCode);}
  const type=String(response.headers["content-type"]||"").split(";")[0].toLowerCase();
  const mediaType=type.startsWith("image/")?"photo":type.startsWith("video/")?"video":null;
  if(!mediaType){response.resume();throw new Error("Havoladan rasm yoki video topilmadi.");}
  if(Number(response.headers["content-length"]||0)>MAX_BYTES){response.destroy();throw new Error("Fayl hajmi belgilangan limitdan katta.");}
  const ext=extensionFor(type,mediaType);
  const filePath=path.join(os.tmpdir(),"loadify-"+process.pid+"-"+crypto.randomBytes(8).toString("hex")+"."+ext);
  try {
    await pipeline(response,createSizeLimiter(MAX_BYTES),fs.createWriteStream(filePath,{flags:"wx",mode:0o600}));
    const stat=await fs.promises.stat(filePath); if(!stat.size) throw new Error("Fayl bo‘sh.");
    return {filePath,mediaType,sourceUrl:finalUrl};
  } catch(error){await fs.promises.rm(filePath,{force:true}).catch(()=>{});throw error;}
}
async function downloadDirectMedia(inputUrl) {
  const pageResult=await requestPublic(inputUrl,{headers:{"user-agent":USER_AGENT,"accept":"text/html,application/xhtml+xml,image/*,video/*;q=0.9,*/*;q=0.8"}});
  const page=pageResult.response; const type=String(page.headers["content-type"]||"").toLowerCase();
  if(type.startsWith("image/")||type.startsWith("video/")) return saveResponse(page,pageResult.url.href);
  if(page.statusCode<200||page.statusCode>=300){page.resume();throw new Error("Sahifani ochib bo‘lmadi: HTTP "+page.statusCode);}
  const html=await readLimited(page,2*1024*1024);
  const media=parseMedia(html,pageResult.url.href);
  if(!media) throw new Error("Sahifada ochiq rasm yoki video manzili topilmadi.");
  const result=await requestPublic(media.url,{headers:{"user-agent":USER_AGENT,"referer":pageResult.url.href}});
  return saveResponse(result.response,result.url.href);
}
// Refresh the local yt-dlp binary periodically because platform extractors change frequently.
const LOCAL_YTDLP_MAX_AGE_MS = 12 * 60 * 60 * 1000;

function getYtDlpAssetName(platform = process.platform, arch = process.arch) {
  if (platform === "win32") return "yt-dlp.exe";
  if (platform === "darwin") return "yt-dlp_macos";
  if (platform === "linux") {
    if (arch === "arm64") return "yt-dlp_linux_aarch64";
    if (arch === "arm") return "yt-dlp_linux_armv7l";
    return "yt-dlp_linux";
  }
  throw new Error(`Bu platforma uchun yt-dlp binary yo‘q: ${platform}/${arch}. YTDLP_PATH ni o‘rnating.`);
}

function parseYtDlpChecksum(checksums, asset) {
  const line = String(checksums || "").split(/\r?\n/).find(item => {
    const match = item.trim().match(/^([a-f0-9]{64})\s+\*?(.+?)\s*$/i);
    return match && path.posix.basename(match[2].replace(/\\/g, "/")) === asset;
  });
  const match = line?.trim().match(/^([a-f0-9]{64})\s+\*?(.+?)\s*$/i);
  return match ? match[1].toLowerCase() : null;
}

async function downloadVerifiedYtDlpAsset(asset, binary) {
  const base = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";
  const checksumResponse = await fetch(`${base}/SHA2-256SUMS`, {
    redirect: "follow",
    signal: AbortSignal.timeout(20000)
  });
  if (!checksumResponse.ok) throw new Error(`yt-dlp checksum list unavailable: HTTP ${checksumResponse.status}`);
  const checksumText = await checksumResponse.text();
  if (checksumText.length > 1024 * 1024) throw new Error("yt-dlp checksum list is unexpectedly large.");
  const expected = parseYtDlpChecksum(checksumText, asset);
  if (!expected) throw new Error(`No SHA-256 checksum found for yt-dlp asset: ${asset}`);

  const response = await fetch(`${base}/${asset}`, {
    redirect: "follow",
    signal: AbortSignal.timeout(180000)
  });
  if (!response.ok) throw new Error("yt-dlp binary yuklab olinmadi.");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 100 * 1024 * 1024) {
    throw new Error("yt-dlp binary kutilgan hajm chegarasidan tashqarida.");
  }
  const actual = crypto.createHash("sha256").update(bytes).digest("hex");
  if (!crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(actual, "hex"))) {
    throw new Error("yt-dlp binary SHA-256 tekshiruvidan o‘tmadi.");
  }

  const partial = `${binary}.${process.pid}.part`;
  try {
    await fs.promises.writeFile(partial, bytes, { mode: 0o700 });
    await fs.promises.chmod(partial, 0o700);
    await fs.promises.rename(partial, binary);
  } catch (error) {
    await fs.promises.rm(partial, { force: true }).catch(() => {});
    throw error;
  }
  return binary;
}

async function isUsableYtDlp(command) {
  try {
    await execFileAsync(command, ["--version"], { timeout: 15000, windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

let ytDlpResolvedAt = 0;

async function getYtDlp() {
  // Long-running local process: re-check for a fresh yt-dlp every few hours.
  if (ytDlpPathPromise && Date.now() - ytDlpResolvedAt > LOCAL_YTDLP_MAX_AGE_MS) {
    ytDlpPathPromise = null;
    ytDlpRuntimeLogPromise = null;
  }
  if (!ytDlpPathPromise) {
    ytDlpResolvedAt = Date.now();
    ytDlpPathPromise = (async () => {
      const explicitPath = process.env.YTDLP_PATH?.trim();
      if (explicitPath) return explicitPath;

      // Locally, prefer a yt-dlp the user already installed (pip, brew, winget).
      if (await isUsableYtDlp("yt-dlp")) return "yt-dlp";

      const asset = getYtDlpAssetName();
      const binary = path.join(os.tmpdir(), `loadify-${asset}`);
      let existing = false;
      try {
        await fs.promises.access(binary, fs.constants.X_OK);
        existing = true;
        const stale =
          Date.now() - (await fs.promises.stat(binary)).mtimeMs > LOCAL_YTDLP_MAX_AGE_MS;
        if (!stale) return binary;
      } catch {}

      try {
        return await downloadVerifiedYtDlpAsset(asset, binary);
      } catch (error) {
        await fs.promises.rm(`${binary}.${process.pid}.part`, { force: true }).catch(() => {});
        // A slightly old yt-dlp is better than none.
        if (existing) {
          console.warn("[Loadify] yt-dlp yangilanmadi, eski nusxa ishlatiladi:", error?.message || error);
          return binary;
        }
        throw error;
      }
    })().catch(error => {
      ytDlpPathPromise = null;
      throw error;
    });
  }
  return ytDlpPathPromise;
}

async function logYtDlpRuntime(binary) {
  if (!ytDlpRuntimeLogPromise) {
    ytDlpRuntimeLogPromise = execFileAsync(binary, ["--version"], {
      timeout: 15000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, HOME: os.tmpdir() }
    }).then(({ stdout }) => {
      console.info(`[Loadify] Node=${process.version}; platform=${process.platform}/${process.arch}; yt-dlp=${String(stdout).trim()}`);
    }).catch(error => {
      console.warn("[Loadify] Could not read yt-dlp version:", error?.message || error);
      ytDlpRuntimeLogPromise = null;
    });
  }
  await ytDlpRuntimeLogPromise;
}

async function downloadWithYtDlp(url, options = {}) {
  const binary = await getYtDlp();
  await logYtDlpRuntime(binary);
  const prefix = `loadify-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const outputTemplate = path.join(os.tmpdir(), `${prefix}.%(ext)s`);
  const args = [
    "--no-playlist",
    "--no-progress",
    "--socket-timeout", "20",
    "--retries", "2",
    "--fragment-retries", "2",
    "--extractor-retries", "2",
    "--js-runtimes", "node",
    "--max-filesize", `${Math.max(1, Math.floor(MAX_BYTES / (1024 * 1024)))}M`,
    // Prefer Telegram-friendly H.264/AAC MP4, but never fail just because
    // a source does not expose that exact combination.
    "--format", "best[ext=mp4][vcodec^=avc1][acodec^=mp4a]/best[ext=mp4]/best",
    "--output", outputTemplate,
    "--print", "after_move:filepath"
  ];

  // Ignore ambient yt-dlp configuration and use only the explicitly configured proxy;
  // otherwise force a direct connection with --proxy "".
  args.push("--ignore-config");
  const configuredProxy = String(process.env.YTDLP_PROXY || "").trim();
  if (configuredProxy) {
    let proxyUrl;
    try {
      proxyUrl = new URL(configuredProxy);
    } catch {
      throw new Error("YTDLP_PROXY noto‘g‘ri URL. HTTP(S) proxy URL kiriting yoki qiymatni bo‘sh qoldiring.");
    }
    if (!["http:", "https:"].includes(proxyUrl.protocol)) {
      throw new Error("YTDLP_PROXY faqat HTTP yoki HTTPS proxy bo‘lishi mumkin.");
    }
    args.push("--proxy", configuredProxy);
    console.info("[Loadify] yt-dlp egress: configured proxy");
  } else {
    args.push("--proxy", "");
    console.info("[Loadify] yt-dlp egress: direct (no proxy configured)");
  }

  if (options.youtubePlayerClient && options.youtubePoToken) {
    args.push(
      "--extractor-args",
      `youtube:player_client=${options.youtubePlayerClient};po_token=${options.youtubePlayerClient}.gvs+${options.youtubePoToken}`
    );
  } else if (options.youtubePlayerClient) {
    args.push("--extractor-args", `youtube:player_client=${options.youtubePlayerClient}`);
  }

  let cookiesPath;
  const cookiesFile = process.env.YTDLP_COOKIES_FILE?.trim();
  if (options.useCookies !== false && (process.env.YTDLP_COOKIES?.trim() || cookiesFile)) {
    cookiesPath = path.join(os.tmpdir(), `loadify-cookies-${Date.now()}-${Math.random().toString(16).slice(2)}.txt`);
    // yt-dlp rewrites its cookie jar on exit, so always hand it a private copy.
    if (cookiesFile) {
      await fs.promises.copyFile(cookiesFile, cookiesPath);
      await fs.promises.chmod(cookiesPath, 0o600).catch(() => {});
    } else {
      await fs.promises.writeFile(cookiesPath, process.env.YTDLP_COOKIES, { mode: 0o600 });
    }
    args.push("--cookies", cookiesPath);
  }
  args.push(url);

  let stdout;
  try {
    ({ stdout } = await execFileAsync(binary, args, {
      timeout: options.timeoutMs || 65000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, HOME: os.tmpdir() }
    }));
  } catch (error) {
    // execFile rejects with stderr/stdout attached to the error object.
    // Preserve yt-dlp's actual diagnostic instead of hiding it behind
    // the generic "Command failed" message.
    const details = [
      String(error?.stderr || "").trim(),
      String(error?.stdout || "").trim()
    ].filter(Boolean).join("\n");
    const diagnostic = (details || error?.message || "Unknown yt-dlp error").slice(-5000);
    const partialFiles = await fs.promises.readdir(os.tmpdir()).catch(() => []);
    await Promise.all(partialFiles
      .filter(name => name.startsWith(prefix))
      .map(name => fs.promises.rm(path.join(os.tmpdir(), name), { force: true }).catch(() => {})));
    throw new Error(`yt-dlp failed (exit ${error?.code ?? "unknown"}): ${diagnostic}`, { cause: error });
  } finally {
    if (cookiesPath) await fs.promises.rm(cookiesPath, { force: true }).catch(() => {});
  }

  try {
    const filePath = stdout.trim().split(/\r?\n/).filter(Boolean).at(-1);
    if (!filePath || !sameDirectory(path.dirname(filePath), os.tmpdir()) || !path.basename(filePath).startsWith(prefix)) {
      throw new Error("yt-dlp yuklangan fayl manzilini aniqlay olmadi.");
    }
  
    const stat = await fs.promises.stat(filePath);
    if (!stat.size || stat.size > MAX_BYTES) {
      await fs.promises.rm(filePath, { force: true });
      throw new Error("Yuklangan fayl bo‘sh yoki hajm limitidan katta.");
    }
  
    let finalPath = filePath;
    const ext = path.extname(filePath).toLowerCase();
    const mediaType = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"].includes(ext) ? "photo" : "video";
  
    // Telegram handles H.264/AAC MP4 most consistently. Convert non-MP4 video
    // formats when the bundled FFmpeg binary is available.
    if (mediaType === "video" && ext !== ".mp4") {
      let ffmpegPath;
      try { ffmpegPath = require("ffmpeg-static"); } catch {}
      if (ffmpegPath) {
        const convertedPath = path.join(os.tmpdir(), `${prefix}-converted.mp4`);
        try {
          await execFileAsync(ffmpegPath, [
            "-y", "-i", filePath,
            "-map", "0:v:0", "-map", "0:a:0?",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "27",
            "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k",
            "-movflags", "+faststart", convertedPath
          ], { timeout: 25000, maxBuffer: 4 * 1024 * 1024 });
          const convertedStat = await fs.promises.stat(convertedPath);
          if (!convertedStat.size || convertedStat.size > MAX_BYTES) {
            throw new Error("MP4 konvertatsiyadan keyin hajm limitidan oshdi.");
          }
          await fs.promises.rm(filePath, { force: true });
          finalPath = convertedPath;
        } catch (error) {
          await fs.promises.rm(convertedPath, { force: true }).catch(() => {});
          console.warn("FFmpeg conversion failed; keeping original media:", error?.message || error);
        }
      }
    }
  
    return { filePath: finalPath, mediaType, method: "yt-dlp" };
  } catch (error) {
    const entries = await fs.promises.readdir(os.tmpdir()).catch(() => []);
    await Promise.all(entries
      .filter(name => name.startsWith(prefix))
      .map(name => fs.promises.rm(path.join(os.tmpdir(), name), { force: true }).catch(() => {})));
    throw error;
  }
}

async function resolveShortTikTokUrl(inputUrl, requestImpl = requestPublic) {
  const initial=safeUrl(inputUrl); const host=initial.hostname.toLowerCase();
  if(host!=="vt.tiktok.com"&&host!=="vm.tiktok.com") return initial;
  const result=await requestImpl(initial,{headers:{"user-agent":USER_AGENT,"accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"}});
  result.response.resume();
  if(result.response.statusCode<200||result.response.statusCode>=300) throw new Error("TikTok qisqa havolasini ochib bo‘lmadi: HTTP "+result.response.statusCode);
  if(!/(^|\.)tiktok\.com$/i.test(result.url.hostname)) throw new Error("TikTok qisqa havolasi kutilmagan domeniga yo‘naltirdi.");
  console.info("[Loadify] TikTok short link resolved: "+result.url.hostname+result.url.pathname.slice(0,80));
  return result.url;
}
async function downloadMedia(input) {
  let url = safeUrl(input);
  await resolvePublicAddresses(normalizedHostname(url));
  const platform = detectPlatform(url);
  if (platform === "tiktok" && ["vt.tiktok.com", "vm.tiktok.com"].includes(url.hostname.toLowerCase())) {
    try { url = await resolveShortTikTokUrl(url); }
    catch (error) { console.warn("[Loadify] TikTok short-link resolution failed:", error?.message || error); }
  }
  const order = getExtractorOrder(url);

  // For public YouTube videos that allow embedding, web_embedded can be a
  // useful fallback when the default player clients are blocked or lack a
  // required token. It is not a bypass for private or non-embeddable videos.
  const attempts = platform === "youtube"
    ? getYouTubeFallbackPlan().map(({ name, options }) => ({
        name,
        run: () => downloadWithYtDlp(url.toString(), options)
      }))
    : (platform ? order : ["direct"]).map(name => ({
        name,
        run: () => name === "yt-dlp"
          ? downloadWithYtDlp(url.toString())
          : downloadDirectMedia(url.toString())
      }));

  const errors = [];
  for (const attempt of attempts) {
    try {
      let result;
      if (platform === "youtube" && attempt.options?.generatePoToken) {
        const { getYoutubePoToken } = require("./youtube-po-token");
        const videoId = getYouTubeVideoId(url);
        const youtubePoToken = await getYoutubePoToken(videoId);
        result = await downloadWithYtDlp(url.toString(), {
          ...attempt.options,
          youtubePoToken
        });
      } else {
        result = await attempt.run();
      }
      return {
        ...result,
        method: result.method || attempt.name
      };
    } catch (error) {
      const message = error?.message || String(error);
      errors.push(`${attempt.name}: ${message}`);
      console.warn(`Loadify ${attempt.name} attempt failed for ${url.hostname}:`, message);
      if (attempt.name !== "yt-dlp-default" &&
          /Sign in to confirm you['’]re not a bot|confirm you['’]re not a bot/i.test(message)) {
        break;
      }
    }
  }

  throw new Error(errors.join(" | "));
}

module.exports = { downloadMedia, getYouTubeFallbackPlan, getYouTubeVideoId, getYtDlpAssetName, parseYtDlpChecksum, resolveShortTikTokUrl, safeUrl, isBlockedAddress, requestPublic, resolvePublicAddresses, createSizeLimiter, execFileAsync, MAX_BYTES };
