// Service Worker：電波がないときでもアプリが動くように、ファイルを保存しておく
//
// 取り方は「ネット優先」：
// - つながるときは毎回サーバーから新しいファイルを取り、保存しておいたものも新しくする
//   （プッシュした問題や画面の更新が、次に開いたときにすぐ届く）
// - つながらないときは、保存しておいたファイルを使う
// - 3秒たっても返事がないときは、いったん保存しておいたものを出し、裏で新しいものを取って保存する

const CACHE_NAME = "java-bronze-quiz";
const NETWORK_TIMEOUT_MS = 3000;

// 最初に開いたときに保存しておくファイル
const APP_FILES = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "records.js",
  "stats.js",
  "questions.json",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_FILES.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  // 同じサイトのファイルを読むときだけ担当する
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  // ブラウザが一時的に持っている古いコピーを使わず、サーバーに新しいか確かめる。取れたら保存しておく
  const fromNetwork = fetch(request, { cache: "no-cache" }).then(async (response) => {
    if (response.ok) {
      const copy = response.clone(); // 本体は画面に渡すので、保存用のコピーを先に作る
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, copy);
    }
    return response;
  });
  // 先に保存しておいたものを出したときも、新しいものを取って保存し終わるまで止めないでもらう
  event.waitUntil(fromNetwork.catch(() => {}));
  event.respondWith(networkFirst(request, fromNetwork));
});

async function networkFirst(request, fromNetwork) {
  const fromCache = async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    return cached || (request.mode === "navigate" ? cache.match("./") : undefined);
  };

  try {
    const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS));
    const response = await Promise.race([fromNetwork, timeout.then(fromCache)]);
    if (response) return response;
    return await fromNetwork; // 時間切れでも保存したものがなければ、ネットの返事を待つ
  } catch (error) {
    const cached = await fromCache();
    if (cached) return cached;
    throw error;
  }
}
