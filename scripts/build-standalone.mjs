// vite build の成果物を1枚のHTMLに畳む。
// スマホに保存してオフラインで開く、任意の場所に置く、といった用途のため。
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dist = "dist";
const assets = readdirSync(join(dist, "assets"));
const jsFile = assets.find((f) => f.endsWith(".js"));
const cssFile = assets.find((f) => f.endsWith(".css"));

if (!jsFile || !cssFile) {
  console.error("dist/assets にJS/CSSが見つかりません。先に npm run build を実行してください。");
  process.exit(1);
}

const js = readFileSync(join(dist, "assets", jsFile), "utf8");
const css = readFileSync(join(dist, "assets", cssFile), "utf8");

// バンドル内の文字列リテラルに </script> が含まれるとHTMLが途中で閉じてしまう
const safeJs = js.split("</script").join("<\\/script");

const bodyContent = [
  `<style>${css}</style>`,
  `<div id="root"></div>`,
  `<script type="module">${safeJs}</script>`,
].join("\n");

const document = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#f1f5f9">
<title>世帯資産ボード</title>
</head>
<body>
${bodyContent}
</body>
</html>
`;

writeFileSync(join(dist, "standalone.html"), document);
writeFileSync(join(dist, "embed.html"), bodyContent);

const kb = (text) => `${Math.round(Buffer.byteLength(text) / 1024)} KB`;
console.log(`dist/standalone.html (${kb(document)}) — 単体で開けるHTML`);
console.log(`dist/embed.html (${kb(bodyContent)}) — head を持つページに埋め込む用`);
