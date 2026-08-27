import { describe, expect, it } from "vitest";
import {
  cacheName,
  injectPwaTags,
  manifestJson,
  PWA_FILES,
  pwaHeadTags,
  swSource,
} from "./pwa-assets";

describe("マニフェスト", () => {
  const m = JSON.parse(manifestJson());

  it("読み取れるJSONである", () => {
    expect(typeof m).toBe("object");
  });

  it("置き場所に依らない相対指定にする", () => {
    // 署内サーバの下層フォルダに置かれても動くようにするため。
    expect(m.start_url).toBe("./");
    expect(m.scope).toBe("./");
    m.icons.forEach((i: { src: string }) => expect(i.src.startsWith("/")).toBe(false));
  });

  it("全画面表示を指定する", () => {
    expect(m.display).toBe("standalone");
  });

  it("必要なアイコンの寸法をそろえる", () => {
    const sizes = m.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    // マスクされる形（Androidの丸や角丸）に耐える指定を持つ。
    expect(m.icons.some((i: { purpose: string }) => i.purpose === "maskable")).toBe(true);
  });

  it("日本語の表示名を持つ", () => {
    expect(m.name).toContain("強制捜査");
    expect(m.short_name).toBe("強制捜査報告書");
    expect(m.lang).toBe("ja");
    // ホーム画面に並ぶ文字数。長すぎると途中で切られる。
    expect(m.short_name.length).toBeLessThanOrEqual(12);
  });
});

describe("サービスワーカー", () => {
  const sw = swSource("warrant-abc123", ["./index.html", "./manifest.webmanifest"]);

  it("キャッシュ名と先読みの一覧を埋め込む", () => {
    expect(sw).toContain('"warrant-abc123"');
    expect(sw).toContain('"./index.html"');
    // 配信元の直下を開かれた場合に備え、"./" も持たせる。
    expect(sw).toContain('"./"');
  });

  it("古いキャッシュを消す", () => {
    expect(sw).toContain("caches.delete");
  });

  it("外部への通信には手を出さない", () => {
    expect(sw).toContain("self.location.origin");
  });

  it("画面側の指示があるまで入れ替わらない", () => {
    // 入力の途中で勝手に作り直されないよう、skipWaiting は受け身にする。
    expect(sw).toContain("skip-waiting");
    expect(sw).not.toMatch(/addEventListener\("install"[\s\S]{0,200}skipWaiting/);
  });

  it("自分自身は先読みしない", () => {
    // sw.js をキャッシュに入れると、版の入れ替えが利かなくなる。
    expect(sw).not.toContain('"./sw.js"');
  });
});

describe("HTMLへの差し込み", () => {
  const base =
    '<meta charset="utf-8"><title>強制捜査必要性 報告書作成支援</title>' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<link rel="apple-touch-icon" href="data:image/png;base64,AAAA">' +
    '<link rel="icon" type="image/png" href="data:image/png;base64,AAAA">' +
    "<style>body{}</style><div id=\"root\"></div>";

  const out = injectPwaTags(base);

  it("文字コードの宣言を先頭に残す", () => {
    // 宣言が先頭1024バイトから外れると、charsetを返さない配信元で日本語が壊れる。
    expect(out.indexOf("<meta charset=")).toBe(0);
  });

  it("タイトルの直後に差し込む", () => {
    expect(out.indexOf("<link rel=\"manifest\"")).toBe(out.indexOf("</title>") + "</title>".length);
  });

  it("マニフェストと全画面表示の指定を足す", () => {
    expect(out).toContain(`href="${PWA_FILES.manifest}"`);
    expect(out).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(out).toContain('name="theme-color"');
  });

  it("data URI のホーム画面アイコンをファイル指定へ置き換える", () => {
    // 2つ並べるとiOSがどちらを採るか読めない。配信するならファイルで置く。
    expect(out).not.toMatch(/rel="apple-touch-icon"[^>]*data:/);
    expect(out).toContain(`rel="apple-touch-icon" sizes="180x180" href="${PWA_FILES.appleIcon}"`);
  });

  it("タブのアイコン（data URI）はそのまま残す", () => {
    // こちらは外部への取得を1件も出さないために埋め込んである。
    expect(out).toContain('<link rel="icon" type="image/png" href="data:image/png;base64,AAAA">');
  });

  it("本文を壊さない", () => {
    expect(out).toContain('<div id="root"></div>');
    expect(out).toContain("<style>body{}</style>");
  });

  it("タイトルが無くても文字コードの宣言の後ろへ置く", () => {
    const noTitle = injectPwaTags('<meta charset="utf-8"><div id="root"></div>');
    expect(noTitle.indexOf("<meta charset=")).toBe(0);
    expect(noTitle.indexOf("<link rel=\"manifest\"")).toBe('<meta charset="utf-8">'.length);
  });

  it("差し込む断片は単独でも組み立てられる", () => {
    expect(pwaHeadTags()).toContain("manifest");
  });
});

describe("キャッシュの版名", () => {
  it("中身が同じなら同じ名前になる", () => {
    expect(cacheName(["a", "b"])).toBe(cacheName(["a", "b"]));
  });

  it("1バイト違えば別の名前になる", () => {
    expect(cacheName(["a", "b"])).not.toBe(cacheName(["a", "c"]));
  });

  it("文字列とバイト列を混ぜて渡せる", () => {
    expect(cacheName(["a", new Uint8Array([1, 2, 3])])).toMatch(/^warrant-[0-9a-f]{12}$/);
  });
});
