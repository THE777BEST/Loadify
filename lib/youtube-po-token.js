const { JSDOM } = require("jsdom");

const REQUEST_KEY = "O43z0dpjhgX20SCx4KAo";
let cachedMinter = null;
let minterPromise = null;
let domInitialized = false;

function initializeDom(userAgent) {
  if (domInitialized) return;
  const dom = new JSDOM(
    "<!DOCTYPE html><html lang=\"en\"><head><title></title></head><body></body></html>",
    {
      url: "https://www.youtube.com/",
      referrer: "https://www.youtube.com/",
      userAgent
    }
  );

  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    location: dom.window.location,
    origin: dom.window.origin
  });
  if (!Reflect.has(globalThis, "navigator")) {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: dom.window.navigator
    });
  }
  domInitialized = true;
}

async function createMinter() {
  const [
    { BotGuardClient, getChallenge },
    { buildURL, getHeaders, USER_AGENT },
    { WebPoMinter }
  ] = await Promise.all([
    import("bgutils-js/botguard"),
    import("bgutils-js/utils"),
    import("bgutils-js/webpo")
  ]);

  initializeDom(USER_AGENT);

  const fetchWithTimeout = (input, init = {}) => fetch(input, {
    ...init,
    signal: init.signal || AbortSignal.timeout(15000)
  });
  const challenge = await getChallenge({
    fetchFunction: fetchWithTimeout,
    requestKey: REQUEST_KEY
  });
  const interpreterJavascript =
    challenge.interpreterJavascript?.privateDoNotAccessOrElseSafeScriptWrappedValue;
  if (!interpreterJavascript) {
    throw new Error("YouTube BotGuard interpreter script was not returned.");
  }

  new Function(interpreterJavascript)();
  const botGuardClient = await BotGuardClient.create({
    program: challenge.program,
    globalName: challenge.globalName,
    globalObject: globalThis
  });

  const webPoSignalOutput = [];
  const botguardResponse = await botGuardClient.snapshot({ webPoSignalOutput });
  const integrityResponse = await fetch(buildURL("GenerateIT", true), {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify([REQUEST_KEY, botguardResponse]),
    signal: AbortSignal.timeout(20000)
  });
  if (!integrityResponse.ok) {
    throw new Error(`YouTube integrity-token request failed: HTTP ${integrityResponse.status}`);
  }

  const integrityData = await integrityResponse.json();
  const [
    integrityToken,
    estimatedTtlSecs,
    mintRefreshThreshold,
    websafeFallbackToken
  ] = integrityData || [];

  if (!integrityToken || !Number.isFinite(Number(estimatedTtlSecs))) {
    throw new Error("YouTube did not return a valid integrity token.");
  }

  const minter = await WebPoMinter.create({
    integrityToken,
    estimatedTtlSecs,
    mintRefreshThreshold,
    websafeFallbackToken
  }, webPoSignalOutput);

  return {
    minter,
    expiresAt: Date.now() + Math.max(30000, Number(estimatedTtlSecs) * 1000 - 60000)
  };
}

async function getYoutubePoToken(videoId) {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(String(videoId || ""))) {
    throw new Error("YouTube video ID is invalid; cannot bind a PO Token.");
  }

  if (!cachedMinter || Date.now() >= cachedMinter.expiresAt) {
    if (!minterPromise) {
      minterPromise = createMinter()
        .then(result => {
          cachedMinter = result;
          return result;
        })
        .catch(error => {
          cachedMinter = null;
          throw error;
        })
        .finally(() => {
          minterPromise = null;
        });
    }
    await minterPromise;
  }

  try {
    const token = await cachedMinter.minter.mintAsWebsafeString(videoId);
    if (!token) throw new Error("YouTube returned an empty PO Token.");
    return token;
  } catch (error) {
    cachedMinter = null;
    throw new Error(`Could not mint a video-bound PO Token: ${error?.message || error}`, { cause: error });
  }
}

module.exports = { getYoutubePoToken };
