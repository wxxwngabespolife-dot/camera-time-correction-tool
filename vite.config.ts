import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 2つの独立したツールを同じリポジトリで扱う。
// 進捗ボードは捜査情報を入力しない前提、報告書作成支援は捜査情報を扱う前提であり、
// 保存領域と注意喚起を混在させないためエントリを分けている。
export default defineConfig({
  plugins: [react()],
  build: {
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
});
