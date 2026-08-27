import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { inlineAssetsPlugin } from "./src/build/inline-assets";
import { pwaAssetsPlugin } from "./src/build/pwa-assets";

// 2つの独立したツールを同じリポジトリで扱う。
// 進捗ボードは捜査情報を入力しない前提、報告書作成支援は捜査情報を扱う前提であり、
// 保存領域と注意喚起を混在させないためエントリを分けている。
//
// 報告書作成支援には、配り方の違う2つの成果物がある。中身のHTMLは同一で、
// 配信のための添え物があるかどうかだけが違う。
//
//   mode=single … 1つのHTMLに畳み込んで dist-single/ に出す。Node.jsを導入できない
//                 端末へ配って、ダブルクリックで起動させるための成果物。
//   mode=pwa   … 同じHTMLに、マニフェスト・サービスワーカー・アイコンを添えて
//                 dist-pwa/ に出す。ウェブサーバに置き、iPhoneのホーム画面へ
//                 アイコンとして追加して使うための成果物。
export default defineConfig(({ mode }) => {
  const single = mode === "single";
  const pwa = mode === "pwa";
  // どちらの配り方でも、HTMLの中身は同じものを畳み込んで作る。
  const bundled = single || pwa;

  return {
    // 配布物の版として画面に表示する。複数人へ配ったとき、手元のコピーが
    // 最新かどうかを利用者自身が確認できるようにする。
    define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
    // 畳み込む側では相対参照にしておく。
    // 単一ファイルでは畳み込めない参照が残った場合の保険、配信版では
    // サーバの下層フォルダに置かれても動くようにするため。
    base: bundled ? "./" : "/",
    // 畳み込む側では public/ の同梱物を出さない。出すものはこちらで決める。
    publicDir: bundled ? false : "public",
    plugins: [
      react(),
      ...(bundled ? [inlineAssetsPlugin()] : []),
      // 畳み込んだ後のHTMLに手を入れるため、inline-assets より後ろに置く。
      ...(pwa ? [pwaAssetsPlugin()] : []),
    ],
    build: bundled
      ? {
          outDir: single ? "dist-single" : "dist-pwa",
          // 配布先は組織が管理する端末で、ブラウザの版が古いまま固定されていることがある。
          // Viteの既定（Chrome111/Edge111）だと、それより古い環境では構文解析に失敗して
          // 画面が真っ白になる。原因が利用者に分からない壊れ方なので、対象を下げておく。
          // 併せてHTML側に、動かなかったときの案内を静的に置いている。
          target: ["chrome87", "edge88", "firefox78", "safari14"],
          // 1つのHTMLに畳み込むため、チャンクを分割させない。
          assetsInlineLimit: Number.MAX_SAFE_INTEGER,
          cssCodeSplit: false,
          // エントリが1つなので分割は起きない。畳み込みはプラグインが行う。
          rollupOptions: { input: "warrant.html" },
        }
      : {
          rollupOptions: {
            // 相対パスはViteのrootを基準に解決される。
            input: {
              main: "index.html",
              warrant: "warrant.html",
            },
          },
        },
    test: {
      environment: "node",
      globals: true,
      setupFiles: "./src/test/setup.ts",
    },
  };
});
