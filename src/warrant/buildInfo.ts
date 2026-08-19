// 配布物の版。
//
// 複数人へ配ると、手元のコピーが最新かどうかが分からなくなる。
// 更新のたびに全員へ配り直すより、画面で版を確認できるほうが確実なので、
// ビルド時刻を埋め込んで表示する。
//
// 版は画面にだけ出す。生成される捜査報告書の本文には入れない。
// 公文書の書式に、ツールの都合による表記を混ぜないため。

import { formatWarekiDate } from "./wareki";

/** ビルド時に vite の define で差し替わる。テスト実行時は未定義。 */
declare const __BUILD_TIME__: string | undefined;

const rawBuildTime = (): string | undefined => {
  try {
    return typeof __BUILD_TIME__ === "string" ? __BUILD_TIME__ : undefined;
  } catch {
    return undefined;
  }
};

// 引数は既定値にせず必ず渡す。既定値にすると、埋め込みが無い場合の挙動を
// テストから確かめられなくなる（テスト実行時も define が効くため）。

/** ISO日時から日付部分を取り出す。日付として読めなければ空を返す。 */
export const buildDateIso = (raw: string | undefined): string =>
  /^\d{4}-\d{2}-\d{2}/.test(raw ?? "") ? (raw as string).slice(0, 10) : "";

/** 「版 令和8年8月19日」。埋め込みが無ければ「開発版」。 */
export const buildLabel = (raw: string | undefined): string => {
  const iso = buildDateIso(raw);
  if (!iso) return "開発版";
  const wareki = formatWarekiDate(iso);
  return wareki ? `版 ${wareki}` : "開発版";
};

/** 実行中のビルドの版表記。画面から使う。 */
export const currentBuildLabel = (): string => buildLabel(rawBuildTime());
