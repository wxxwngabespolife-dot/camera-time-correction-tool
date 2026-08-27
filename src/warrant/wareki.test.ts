import { describe, expect, it } from "vitest";
import {
  ageAt,
  formatBirthWithAge,
  formatCrimePeriod,
  formatDateTimeJa,
  formatTimeJa,
  formatWarekiDate,
  parseWareki,
  toWareki,
} from "./wareki";

describe("和暦変換", () => {
  it("改元日の前後で元号が切り替わる", () => {
    expect(formatWarekiDate("2019-04-30")).toBe("平成31年4月30日");
    expect(formatWarekiDate("2019-05-01")).toBe("令和元年5月1日");
    expect(formatWarekiDate("1989-01-07")).toBe("昭和64年1月7日");
    expect(formatWarekiDate("1989-01-08")).toBe("平成元年1月8日");
    expect(formatWarekiDate("1926-12-25")).toBe("昭和元年12月25日");
  });

  it("実務書式の日付を再現する", () => {
    expect(formatWarekiDate("2022-01-27")).toBe("令和4年1月27日");
    expect(formatWarekiDate("1977-12-06")).toBe("昭和52年12月6日");
  });

  it("明治より前は変換しない", () => {
    expect(toWareki("1800-01-01")).toBeNull();
    expect(formatWarekiDate("")).toBe("");
  });

  it("和暦表記を西暦に戻す", () => {
    expect(parseWareki("令和4年1月27日")).toBe("2022-01-27");
    expect(parseWareki("令和元年5月1日")).toBe("2019-05-01");
    expect(parseWareki("昭和52年12月6日")).toBe("1977-12-06");
    expect(parseWareki("令和４年１月２７日")).toBe("2022-01-27");
  });

  it("改元日より前を新元号で書いた表記は受け付けない", () => {
    expect(parseWareki("令和元年4月30日")).toBeNull();
  });

  it("変換は往復しても一致する", () => {
    ["2022-01-27", "2019-05-01", "1989-01-08", "1977-12-06"].forEach((iso) => {
      expect(parseWareki(formatWarekiDate(iso))).toBe(iso);
    });
  });
});

describe("時刻表記", () => {
  it("午前午後で表記する", () => {
    expect(formatTimeJa("18:23")).toBe("午後6時23分");
    expect(formatTimeJa("09:05")).toBe("午前9時5分");
    expect(formatTimeJa("13:00")).toBe("午後1時");
    expect(formatTimeJa("12:00")).toBe("正午");
    expect(formatTimeJa("00:30")).toBe("午前0時30分");
  });

  it("不正な値は空文字を返す", () => {
    expect(formatTimeJa("25:00")).toBe("");
    expect(formatTimeJa("")).toBe("");
  });

  it("日時に「頃」を付す", () => {
    expect(formatDateTimeJa({ date: "2022-01-27", time: "18:23" })).toBe(
      "令和4年1月27日午後6時23分頃",
    );
    expect(formatDateTimeJa({ date: "2022-01-27", time: "18:23" }, false)).toBe(
      "令和4年1月27日午後6時23分",
    );
    expect(formatDateTimeJa({ date: "2022-01-27", time: "" })).toBe("令和4年1月27日");
  });
});

describe("犯罪日時の期間表記", () => {
  it("同日内は「同日」で受ける", () => {
    expect(
      formatCrimePeriod(
        { date: "2022-01-27", time: "18:23" },
        { date: "2022-01-27", time: "19:21" },
      ),
    ).toBe("令和4年1月27日午後6時23分頃から同日午後7時21分頃までの間");
  });

  it("終期の日付が空でも同日として扱う", () => {
    expect(
      formatCrimePeriod({ date: "2022-01-27", time: "18:23" }, { date: "", time: "19:21" }),
    ).toBe("令和4年1月27日午後6時23分頃から同日午後7時21分頃までの間");
  });

  it("日を跨ぐときは日付から書く", () => {
    expect(
      formatCrimePeriod(
        { date: "2022-01-27", time: "23:30" },
        { date: "2022-01-28", time: "01:10" },
      ),
    ).toBe("令和4年1月27日午後11時30分頃から令和4年1月28日午前1時10分頃までの間");
  });

  it("終期が無ければ時点表記になる", () => {
    expect(formatCrimePeriod({ date: "2026-02-02", time: "13:25" }, { date: "", time: "" })).toBe(
      "令和8年2月2日午後1時25分頃",
    );
  });
});

describe("年齢計算", () => {
  it("誕生日前は1歳引く", () => {
    expect(ageAt("1977-12-06", "2022-01-27")).toBe(44);
    expect(ageAt("1977-12-06", "2022-12-06")).toBe(45);
    expect(ageAt("1977-12-06", "2022-12-05")).toBe(44);
  });

  it("基準日が生年月日より前なら計算しない", () => {
    expect(ageAt("2000-01-01", "1999-12-31")).toBeNull();
  });

  it("人定欄の表記を組み立てる", () => {
    expect(formatBirthWithAge("1977-12-06", "2022-01-27")).toBe("昭和52年12月6日生（44歳）");
    expect(formatBirthWithAge("", "2022-01-27")).toBe("");
  });
});
