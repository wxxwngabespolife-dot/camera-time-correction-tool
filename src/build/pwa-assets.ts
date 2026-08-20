// ホーム画面のアイコンから起動する「アプリ」として配るためのViteプラグイン。
//
// iOSには審査を通さずアプリを配る道がない。App Store か、組織が契約した配布の
// 仕組み（Apple Business Manager と MDM）を通す以外では、Safariの共有メニューから
// ホーム画面へ追加する方法だけが残る。追加されたアイコンをアプリらしく振る舞わせるには
//   ・マニフェスト（名前・アイコン・全画面表示の指定）
//   ・apple-mobile-web-app-capable（iOSはこちらを見る）
//   ・サービスワーカー（圏外でも起動させる）
// の3つが要る。いずれも「配信元を持つこと」が前提で、file:// では成立しない。
// そのため単一ファイル配布（mode=single）とは別の成果物として作る。
//
// 中身のHTMLは単一ファイル版とまったく同じものを使う。畳み込み済みのHTMLに
// 上の3点を足すだけにしてあるので、file:// で配ったものとアプリで挙動が割れない。

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

/** 配信物のファイル名。マニフェスト・サービスワーカー・画面側で食い違わせない。 */
export const PWA_FILES = {
  html: "index.html",
  manifest: "manifest.webmanifest",
  sw: "sw.js",
  icon192: "icon-192.png",
  icon512: "icon-512.png",
  appleIcon: "apple-touch-icon.png",
} as const;

const THEME = "#0f172a"; // 見出し帯の色。iOSの上端やAndroidの帯に出る。
const BACKGROUND = "#f1f5f9"; // 起動時に一瞬出る地の色。body の背景と揃える。

/**
 * マニフェスト。
 *
 * start_url と scope を "./" にしてあるのは、置き場所を選ばせないため。
 * 署内サーバの直下でも /tools/warrant/ のような下層でも、そのまま動く。
 */
export const manifestJson = (): string =>
  `${JSON.stringify(
    {
      id: "./",
      name: "強制捜査必要性 報告書作成支援",
      short_name: "強制捜査報告書",
      description:
        "逮捕状・捜索差押許可状の請求に添える報告書の起案を支援する。入力は端末内で処理し、外部へ送信しない。",
      lang: "ja",
      dir: "ltr",
      start_url: "./",
      scope: "./",
      display: "standalone",
      orientation: "any",
      background_color: BACKGROUND,
      theme_color: THEME,
      icons: [
        { src: PWA_FILES.icon192, sizes: "192x192", type: "image/png", purpose: "any" },
        { src: PWA_FILES.icon512, sizes: "512x512", type: "image/png", purpose: "any" },
        // 図柄は地いっぱいの濃紺で、書面は中央53%に収まっている。
        // マスク可能アイコンの安全領域（中央80%）に入るため、同じ画で足りる。
        { src: PWA_FILES.icon512, sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    null,
    2,
  )}\n`;

/**
 * サービスワーカー。
 *
 * 取り出しは必ずキャッシュを先に見る（cache-first）。配信元へ問い合わせてから
 * 諦めるやり方だと、電波の弱い場所で起動が数十秒待たされる。この成果物は
 * 版を上げたときにしか変わらないので、先にキャッシュを見て損がない。
 *
 * 版の入れ替えは、キャッシュ名を変えることで行う。新しいものが控えに入ったら
 * 画面側が知らせを出し、利用者が押したときだけ入れ替える。黙って入れ替えると、
 * 入力の途中で画面が作り直される事故が起きる。
 */
export const swSource = (cacheName: string, precache: readonly string[]): string =>
  `// 自動生成。編集しない（src/build/pwa-assets.ts が作る）。
// 外部への通信は行わない。同一の配信元に対する取得だけを扱う。
const CACHE = ${JSON.stringify(cacheName)};
const PRECACHE = ${JSON.stringify(["./", ...precache], null, 2)};

self.addEventListener("install", (event) => {
  // 全部そろって初めて有効にする。欠けたまま有効化すると圏外で壊れる。
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// 画面から「更新する」を押されたときだけ入れ替わる。
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "skip-waiting") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  if (new URL(req.url).origin !== self.location.origin) return;

  // 画面の読み込みは、どのアドレスで来ても同じHTMLを返す。
  if (req.mode === "navigate") {
    event.respondWith(
      caches.match(${JSON.stringify(`./${PWA_FILES.html}`)}).then((hit) => hit || fetch(req)),
    );
    return;
  }

  event.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
`;

/** 配信用に足すHTMLの断片。 */
export const pwaHeadTags = (): string =>
  [
    `<link rel="manifest" href="${PWA_FILES.manifest}">`,
    `<meta name="theme-color" content="${THEME}">`,
    // iOSはマニフェストの display より、いまもこちらを確実に見る。
    `<meta name="apple-mobile-web-app-capable" content="yes">`,
    `<meta name="mobile-web-app-capable" content="yes">`,
    // black-translucent にすると内容が時計や電波表示の下へ潜り込む。既定のままにする。
    `<meta name="apple-mobile-web-app-status-bar-style" content="default">`,
    `<link rel="apple-touch-icon" sizes="180x180" href="${PWA_FILES.appleIcon}">`,
  ].join("");

/**
 * 畳み込み済みのHTMLへ、配信用の指定を足す。
 *
 * 文字コードの宣言と <title> は先頭に置いたままにする（inline-assets.ts の hoistHead 参照）。
 * 差し込みは </title> の直後。
 *
 * 単一ファイル版に埋めてある data URI の apple-touch-icon は、ここでは取り除く。
 * ホーム画面のアイコンに data URI が使えるかはiOSの版によって当てにならず、
 * 配信するならファイルで置いたほうが確実で、2つ並べるとどちらが採られるか読めない。
 */
export const injectPwaTags = (html: string): string => {
  const stripped = html.replace(
    /<link\b[^>]*rel=["']apple-touch-icon["'][^>]*>/gi,
    "",
  );
  const tags = pwaHeadTags();

  const titleEnd = stripped.search(/<\/title>/i);
  if (titleEnd >= 0) {
    const at = titleEnd + "</title>".length;
    return stripped.slice(0, at) + tags + stripped.slice(at);
  }
  const charset = stripped.match(/<meta\b[^>]*\bcharset\s*=[^>]*>/i);
  if (charset && charset.index !== undefined) {
    const at = charset.index + charset[0].length;
    return stripped.slice(0, at) + tags + stripped.slice(at);
  }
  return tags + stripped;
};

/** 中身が1バイトでも変われば別の名前になる、キャッシュの版名。 */
export const cacheName = (parts: readonly (string | Uint8Array)[]): string => {
  const h = createHash("sha256");
  parts.forEach((p) => h.update(p));
  return `warrant-${h.digest("hex").slice(0, 12)}`;
};

const iconDir = fileURLToPath(new URL("../warrant/icons/", import.meta.url));

/**
 * 畳み込み済みのHTMLを index.html に改め、マニフェスト・サービスワーカー・
 * アイコンを添えて出す。inline-assets の後に動かす必要がある。
 */
export const pwaAssetsPlugin = (): Plugin => ({
  name: "pwa-assets",
  enforce: "post",
  apply: "build",
  generateBundle(_options, bundle) {
    const htmlKey = Object.keys(bundle).find((k) => k.endsWith(".html"));
    if (!htmlKey) throw new Error("pwa-assets: HTMLが見つからない");

    const item = bundle[htmlKey];
    if (item.type !== "asset") throw new Error("pwa-assets: HTMLがアセットではない");

    const src = typeof item.source === "string" ? item.source : item.source.toString();
    const html = injectPwaTags(src);

    const icons: Array<[string, Uint8Array]> = [
      [PWA_FILES.icon192, readFileSync(`${iconDir}icon-192.png`)],
      [PWA_FILES.icon512, readFileSync(`${iconDir}icon-512.png`)],
      [PWA_FILES.appleIcon, readFileSync(`${iconDir}apple-touch-icon.png`)],
    ];
    const manifest = manifestJson();

    // キャッシュの版名は、配る中身すべてから作る。作り直すたびに変わるので、
    // 手元のコピーが古いままになることがない。
    const name = cacheName([html, manifest, ...icons.map(([, bytes]) => bytes)]);
    const precache = [
      PWA_FILES.html,
      PWA_FILES.manifest,
      PWA_FILES.icon192,
      PWA_FILES.icon512,
      PWA_FILES.appleIcon,
    ].map((f) => `./${f}`);

    const emit = (fileName: string, source: string | Uint8Array) =>
      this.emitFile({ type: "asset", fileName, source });

    // 名前を index.html に改める。配信元の直下に置いたとき、
    // アドレスにファイル名を書かずに開けるようにするため。
    // 差し替えではなく「消して出し直す」のは、bundle への代入が許されないため。
    delete bundle[htmlKey];
    emit(PWA_FILES.html, html);

    emit(PWA_FILES.manifest, manifest);
    emit(PWA_FILES.sw, swSource(name, precache));
    icons.forEach(([fileName, bytes]) => emit(fileName, bytes));
  },
});
