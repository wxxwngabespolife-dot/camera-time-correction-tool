import { describe, expect, it } from "vitest";
import { hoistHead, inlineHtml, remainingExternalRefs } from "./inline-assets";

// Viteの実際の出力に近い形。参照は絶対パスで書かれる。
const built = `<script type="module" crossorigin src="/assets/warrant-abc.js"></script>
<link rel="modulepreload" crossorigin href="/assets/shared-def.js">
<link rel="stylesheet" crossorigin href="/assets/warrant-ghi.css">
<div id="root"></div>`;

// バンドル側のキーは assets/ 前置き、HTML側の参照は絶対パスや相対パスで前置きが揃わない。
const input = {
  js: { "assets/warrant-abc.js": "console.log(1)", "assets/shared-def.js": "0" },
  css: { "assets/warrant-ghi.css": "body{color:red}" },
};

describe("インライン化", () => {
  it("scriptとstylesheetを中身で置き換える", () => {
    const out = inlineHtml(built, input);
    expect(out).toContain('<script type="module">console.log(1)</script>');
    expect(out).toContain("<style>body{color:red}</style>");
    expect(out).toContain('<div id="root"></div>');
  });

  it("modulepreloadを取り除く", () => {
    expect(inlineHtml(built, input)).not.toContain("modulepreload");
  });

  it("外部参照が残らない", () => {
    expect(remainingExternalRefs(inlineHtml(built, input))).toEqual([]);
  });

  it("前置きが異なっても照合できる", () => {
    const relative = built.replace(/\/assets\//g, "./assets/");
    expect(remainingExternalRefs(inlineHtml(relative, input))).toEqual([]);
  });

  it("中身が見つからない参照はそのまま残す", () => {
    const out = inlineHtml(built, { js: {}, css: {} });
    expect(out).toContain('src="/assets/warrant-abc.js"');
    expect(remainingExternalRefs(out)).toContain("/assets/warrant-abc.js");
  });
});

describe("エスケープ", () => {
  it("JS中の </script> でHTMLが壊れない", () => {
    const out = inlineHtml('<script type="module" src="/a.js"></script>', {
      js: { "assets/a.js": 'const s = "</script>";' },
      css: {},
    });
    // 元のscriptタグが途中で閉じられていないこと。
    expect(out.match(/<\/script>/g)).toHaveLength(1);
    expect(out).toContain("<\\/script>");
  });

  it("JS中の <!-- でHTMLコメントが始まらない", () => {
    const out = inlineHtml('<script type="module" src="/a.js"></script>', {
      js: { "assets/a.js": 'const s = "<!--";' },
      css: {},
    });
    expect(out).not.toContain('"<!--"');
    expect(out).toContain("<\\!--");
  });

  it("CSS中の </style> でHTMLが壊れない", () => {
    const out = inlineHtml('<link rel="stylesheet" href="/a.css">', {
      js: {},
      css: { "assets/a.css": 'body::after{content:"</style>"}' },
    });
    expect(out.match(/<\/style>/g)).toHaveLength(1);
  });
});

describe("巻き込み防止", () => {
  it("stylesheet以外のlinkは触らない", () => {
    const html = '<link rel="icon" href="/favicon.ico"><link rel="stylesheet" href="/a.css">';
    const out = inlineHtml(html, { js: {}, css: { "assets/a.css": "body{}" } });
    expect(out).toContain('<link rel="icon" href="/favicon.ico">');
    expect(out).toContain("<style>body{}</style>");
  });

  it("インラインscript（srcなし）は触らない", () => {
    const html = '<script type="module">already()</script>';
    expect(inlineHtml(html, input)).toBe(html);
  });
});

describe("メタ情報の引き上げ", () => {
  it("title と meta を先頭へ出す", () => {
    const html =
      '<style>body{}</style><script type="module">x()</script>' +
      '<title>報告書</title><meta name="color-scheme" content="light"><div id="root"></div>';
    const out = hoistHead(html);
    expect(out.indexOf("<title>")).toBe(0);
    expect(out.indexOf("<meta")).toBeLessThan(out.indexOf("<style>"));
    expect(out).toContain('<div id="root"></div>');
  });

  it("charset を最優先で先頭に出す", () => {
    // 文字コードが確定する前に非ASCIIのタイトルが解析されると化けるため、
    // charset は <title> より前でなければならない。
    const html = '<style>x</style><title>報告書</title><meta charset="utf-8">';
    const out = hoistHead(html);
    expect(out.indexOf("charset")).toBeLessThan(out.indexOf("<title>"));
    expect(out.indexOf('<meta charset="utf-8">')).toBe(0);
  });

  it("charset・title・その他metaの順に並べる", () => {
    const html = '<meta name="a" content="b"><title>T</title><meta charset="utf-8">';
    expect(hoistHead(html)).toBe(
      '<meta charset="utf-8"><title>T</title><meta name="a" content="b">',
    );
  });

  it("charset は仕様上の探索範囲（先頭1024バイト）に収まる", () => {
    const big = "<style>" + "a{}".repeat(20000) + "</style>";
    const out = hoistHead(`${big}<title>報告書</title><meta charset="utf-8">`);
    expect(out.indexOf("charset")).toBeLessThan(1024);
  });

  it("引き上げる対象が無ければそのまま返す", () => {
    const html = "<style>body{}</style><div></div>";
    expect(hoistHead(html)).toBe(html);
  });

  it("巨大なコードの後ろにある title でも先頭に来る", () => {
    const big = "<style>" + "a{}".repeat(20000) + "</style>";
    const out = hoistHead(big + "<title>報告書</title><div></div>");
    expect(out.indexOf("<title>")).toBeLessThan(8192);
  });
});
