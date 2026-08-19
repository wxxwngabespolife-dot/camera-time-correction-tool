// ビルド成果物を1つのHTMLファイルにまとめるViteプラグイン。
//
// 目的は、Node.jsを導入できない端末でも `warrant.html` をダブルクリックするだけで
// 使えるようにすること。外部ファイルを参照したままだと file:// では読み込めない。
//
//   Access to script at 'file:///assets/warrant.js' from origin 'null'
//   has been blocked by CORS policy
//
// これは <script src> や <link href> が「別ファイルの取得」を伴うために起きる。
// 中身をHTMLへ直接書き込んでしまえば取得が発生せず、file:// でも動作する。
//
// 外部CDNを使わない設計と併せて、通信を一切行わない1ファイルになる。

import type { Plugin } from "vite";

/** HTML内でスクリプト終端と誤認される並びを無害化する。 */
const escapeForScript = (code: string): string =>
  code.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");

const escapeForStyle = (css: string): string => css.replace(/<\/style/gi, "<\\/style");

export type InlineInput = {
  /** ファイル名 → JavaScriptの中身。HTMLが参照する順に評価される。 */
  js: Record<string, string>;
  /** ファイル名 → CSSの中身。 */
  css: Record<string, string>;
};

const basename = (p: string): string => p.split("/").pop() ?? p;

/**
 * 参照されたファイル名で中身を引く。
 * HTML側は "./assets/x.js"、バンドル側のキーは "assets/x.js" のように前置きが異なるため、
 * 完全一致で引けなければファイル名だけで照合する。
 */
const lookup = (table: Record<string, string>, href: string): string | undefined => {
  if (href in table) return table[href];
  const name = basename(href);
  const hit = Object.keys(table).find((k) => basename(k) === name);
  return hit === undefined ? undefined : table[hit];
};

/**
 * HTML内の外部参照をインライン化する。
 * - <script src> → <script type="module"> に中身を展開
 * - <link rel="stylesheet"> → <style> に中身を展開
 * - <link rel="modulepreload"> → 取得が不要になるため削除
 * 対応する中身が見つからない参照はそのまま残し、握りつぶさない。
 */
export const inlineHtml = (html: string, input: InlineInput): string => {
  let out = html;

  // modulepreload は先読みの指示にすぎず、インライン化後は不要。
  out = out.replace(/[ \t]*<link\b[^>]*rel=["']modulepreload["'][^>]*>\s*\n?/gi, "");

  out = out.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/rel=["']stylesheet["']/i.test(tag)) return tag;
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
    if (!href) return tag;
    const css = lookup(input.css, href);
    return css === undefined ? tag : `<style>${escapeForStyle(css)}</style>`;
  });

  out = out.replace(/<script\b([^>]*)><\/script>/gi, (tag, attrs: string) => {
    const src = attrs.match(/src=["']([^"']+)["']/i)?.[1];
    if (!src) return tag;
    const code = lookup(input.js, src);
    return code === undefined ? tag : `<script type="module">${escapeForScript(code)}</script>`;
  });

  return out;
};

/**
 * <meta charset>・<title>・その他の <meta> を、この順で文書の先頭へ引き上げる。
 *
 * Viteは <head> を持たないHTMLに対して <style> と <script> を先頭へ差し込むため、
 * 畳み込み後は数十万バイトのコードがメタ情報の前に来てしまう。それでは
 * ・文字コードの宣言が仕様上の探索範囲（先頭1024バイト）から外れる。
 *   charset を返さないサーバから配信されると、日本語が誤って解釈され
 *   コード中の文字列リテラルが壊れてスクリプト全体が動かなくなる。
 * ・ブラウザがタブのタイトルを決めるまでにコード全体の解析を待つ。
 * ・先頭の一定量だけを読んでタイトルを拾う配信先がタイトルを見つけられない。
 * という不都合が生じる。
 *
 * charset は最優先で先頭に出す。タイトルに非ASCII文字が含まれる場合、
 * 文字コードが確定する前に解析されると化けるため、<title> より前に置く。
 */
export const hoistHead = (html: string): string => {
  let charset = "";
  const titles: string[] = [];
  const metas: string[] = [];

  const rest = html
    .replace(/<meta\b[^>]*\bcharset\s*=[^>]*>/gi, (tag) => {
      if (!charset) charset = tag;
      return "";
    })
    .replace(/<title>[\s\S]*?<\/title>/gi, (tag) => {
      titles.push(tag);
      return "";
    })
    .replace(/<meta\b[^>]*>/gi, (tag) => {
      metas.push(tag);
      return "";
    });

  const hoisted = [charset, ...titles, ...metas].filter(Boolean);
  if (hoisted.length === 0) return html;
  return `${hoisted.join("")}${rest.replace(/^\s+/, "")}`;
};

/** インライン化した参照先がバンドルに残っていないかを数えるための補助。 */
export const remainingExternalRefs = (html: string): string[] => {
  const refs: string[] = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)) refs.push(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*\bhref=["']([^"']+)["']/gi)) refs.push(m[1]);
  return refs;
};

/**
 * 生成物のJS・CSSをHTMLへ畳み込み、畳み込めたものはバンドルから取り除く。
 * 単一エントリのビルドで使うことを前提とする（複数エントリでは共有チャンクが分離するため）。
 */
export const inlineAssetsPlugin = (): Plugin => ({
  name: "inline-assets",
  enforce: "post",
  apply: "build",
  generateBundle(_options, bundle) {
    const js: Record<string, string> = {};
    const css: Record<string, string> = {};

    for (const [fileName, item] of Object.entries(bundle)) {
      if (item.type === "chunk") js[fileName] = item.code;
      else if (fileName.endsWith(".css") && typeof item.source === "string")
        css[fileName] = item.source;
    }

    for (const [fileName, item] of Object.entries(bundle)) {
      if (item.type !== "asset" || !fileName.endsWith(".html")) continue;
      const html = typeof item.source === "string" ? item.source : item.source.toString();
      const inlined = hoistHead(inlineHtml(html, { js, css }));
      item.source = inlined;

      // HTMLに畳み込めた分だけを出力から外す。残った参照は消さない。
      const stillReferenced = new Set(remainingExternalRefs(inlined).map(basename));
      for (const name of [...Object.keys(js), ...Object.keys(css)]) {
        if (!stillReferenced.has(basename(name))) delete bundle[name];
      }
    }
  },
});
