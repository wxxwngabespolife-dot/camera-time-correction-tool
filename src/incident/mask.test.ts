import { describe, expect, it } from "vitest";
import { detectSensitive, formatMaskCounts, maskText } from "./mask";

describe("maskText", () => {
  it("電話番号・メールアドレスを伏せる", () => {
    expect(maskText("連絡先は090-1234-5678です。").text).toBe(
      "連絡先は〔電話番号〕です。",
    );
    expect(maskText("09012345678へ架電した。").text).toBe(
      "〔電話番号〕へ架電した。",
    );
    expect(maskText("a.b@example.com に送付した。").text).toBe(
      "〔メールアドレス〕 に送付した。",
    );
  });

  it("氏名らしい表記を伏せる", () => {
    expect(maskText("山田太郎さんから聴取した。").text).toBe(
      "〔氏名〕さんから聴取した。",
    );
    expect(maskText("ヤマダさんが立ち会った。").text).toBe(
      "〔氏名〕さんが立ち会った。",
    );
  });

  it("役職・続柄は伏せない", () => {
    expect(maskText("店長さんの立会いを得た。").text).toBe(
      "店長さんの立会いを得た。",
    );
    expect(maskText("係長さんに報告した。").text).toBe("係長さんに報告した。");
    expect(maskText("目撃者さんに確認した。").text).toBe(
      "目撃者さんに確認した。",
    );
  });

  it("地番を伴う住所を伏せる", () => {
    expect(maskText("中央市本町1丁目2番3号で発生した。").text).toContain(
      "〔住所〕",
    );
  });

  it("事案の発生日は残し、生年月日だけ伏せる", () => {
    expect(maskText("令和8年8月5日に発生した。").text).toBe(
      "令和8年8月5日に発生した。",
    );
    expect(maskText("昭和50年1月1日生である。").text).toBe(
      "〔生年月日〕である。",
    );
  });

  it("マスク不要な文は変えない", () => {
    const s = "係内番号K-001について、10時05分に臨場した。";
    expect(maskText(s).text).toBe(s);
    expect(detectSensitive(s)).toEqual([]);
  });

  it("件数を集計して表示できる", () => {
    const { counts } = maskText("090-1234-5678、山田太郎さん、佐藤花子さん");
    expect(formatMaskCounts(counts)).toBe("電話番号1件、氏名2件");
  });
});
