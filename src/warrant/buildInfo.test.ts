import { describe, expect, it } from "vitest";
import { buildDateIso, buildLabel, currentBuildLabel } from "./buildInfo";

describe("配布物の版", () => {
  it("ビルド時刻から和暦の版表記を作る", () => {
    expect(buildLabel("2026-08-19T09:20:00.000Z")).toBe("版 令和8年8月19日");
  });

  it("日付部分だけを取り出す", () => {
    expect(buildDateIso("2026-08-19T09:20:00.000Z")).toBe("2026-08-19");
  });

  it("埋め込みが無ければ開発版とする", () => {
    expect(buildLabel(undefined)).toBe("開発版");
    expect(buildLabel("")).toBe("開発版");
    expect(buildDateIso(undefined)).toBe("");
  });

  it("想定外の文字列でも落ちない", () => {
    expect(buildLabel("not-a-date")).toBe("開発版");
  });

  it("実行中のビルドの版を返せる", () => {
    // 埋め込みの有無にかかわらず、必ず表示できる文字列になる。
    expect(currentBuildLabel().length).toBeGreaterThan(0);
  });
});
