import { describe, expect, it } from "vitest";

import {
  computeDeltaSeconds,
  formatDisplayDateTime,
  formatExifDateTime,
  formatOffset,
  offsetToSeconds,
  parseExifDateTime,
  parseInputDateTime,
  parseUtcOffset,
  secondsToOffset,
  shiftExifDateTime,
} from "./time";

describe("parseExifDateTime", () => {
  it("EXIF形式の日時を解析する", () => {
    expect(parseExifDateTime("2024:03:15 10:30:45")).toEqual({
      year: 2024,
      month: 3,
      day: 15,
      hour: 10,
      minute: 30,
      second: 45,
    });
  });

  it("前後の空白を許容する", () => {
    expect(parseExifDateTime("  2024:03:15 10:30:45  ")).not.toBeNull();
  });

  it("実在しない日付を拒否する", () => {
    expect(parseExifDateTime("2024:02:30 10:00:00")).toBeNull();
    expect(parseExifDateTime("2023:02:29 10:00:00")).toBeNull();
    expect(parseExifDateTime("2024:13:01 10:00:00")).toBeNull();
    expect(parseExifDateTime("2024:00:10 10:00:00")).toBeNull();
  });

  it("うるう日を受け入れる", () => {
    expect(parseExifDateTime("2024:02:29 10:00:00")).not.toBeNull();
  });

  it("範囲外の時刻を拒否する", () => {
    expect(parseExifDateTime("2024:03:15 24:00:00")).toBeNull();
    expect(parseExifDateTime("2024:03:15 10:60:00")).toBeNull();
  });

  it("未設定カメラが書く 0000:00:00 を拒否する", () => {
    expect(parseExifDateTime("0000:00:00 00:00:00")).toBeNull();
  });

  it("区切り文字が違う文字列を拒否する", () => {
    expect(parseExifDateTime("2024-03-15 10:30:45")).toBeNull();
    expect(parseExifDateTime("")).toBeNull();
  });
});

describe("parseInputDateTime", () => {
  it("datetime-localの値を解析する", () => {
    expect(parseInputDateTime("2024-03-15T10:30")).toEqual({
      year: 2024,
      month: 3,
      day: 15,
      hour: 10,
      minute: 30,
      second: 0,
    });
  });

  it("秒付きの値を解析する", () => {
    expect(parseInputDateTime("2024-03-15T10:30:45")?.second).toBe(45);
  });

  it("不正な値を拒否する", () => {
    expect(parseInputDateTime("2024-03-15")).toBeNull();
  });
});

describe("shiftExifDateTime", () => {
  it("秒単位で加算する", () => {
    expect(shiftExifDateTime("2024:03:15 10:30:00", 45)).toBe(
      "2024:03:15 10:30:45",
    );
  });

  it("負の補正で巻き戻す", () => {
    expect(shiftExifDateTime("2024:03:15 00:00:30", -60)).toBe(
      "2024:03:14 23:59:30",
    );
  });

  it("月をまたぐ", () => {
    expect(shiftExifDateTime("2024:01:31 23:00:00", 3600 * 2)).toBe(
      "2024:02:01 01:00:00",
    );
  });

  it("年をまたぐ", () => {
    expect(shiftExifDateTime("2023:12:31 23:59:59", 1)).toBe(
      "2024:01:01 00:00:00",
    );
  });

  it("うるう日をまたぐ", () => {
    expect(shiftExifDateTime("2024:02:28 23:00:00", 3600 * 2)).toBe(
      "2024:02:29 01:00:00",
    );
    expect(shiftExifDateTime("2023:02:28 23:00:00", 3600 * 2)).toBe(
      "2023:03:01 01:00:00",
    );
  });

  it("サマータイム移行時刻でも壁時計どおりに加算する", () => {
    // 米国東部では 2024-03-10 02:00 が存在しないが、
    // EXIF日時はタイムゾーンを持たないため素直に +1時間 でなければならない。
    expect(shiftExifDateTime("2024:03:10 01:30:00", 3600)).toBe(
      "2024:03:10 02:30:00",
    );
    // 秋の巻き戻し時刻も同様に一意に決まる。
    expect(shiftExifDateTime("2024:11:03 01:30:00", 3600)).toBe(
      "2024:11:03 02:30:00",
    );
  });

  it("補正量0なら元の値を返す", () => {
    expect(shiftExifDateTime("2024:03:15 10:30:00", 0)).toBe(
      "2024:03:15 10:30:00",
    );
  });

  it("大きな補正量を扱う", () => {
    expect(shiftExifDateTime("2020:01:01 00:00:00", 86400 * 365 * 4)).toBe(
      "2023:12:31 00:00:00",
    );
  });

  it("解析できない入力にはnullを返す", () => {
    expect(shiftExifDateTime("不明", 60)).toBeNull();
  });

  it("4桁で表せない年になる補正を拒否する", () => {
    expect(shiftExifDateTime("9999:12:31 23:59:59", 1)).toBeNull();
    expect(shiftExifDateTime("0001:01:01 00:00:00", -86400)).toBeNull();
  });
});

describe("formatExifDateTime / formatDisplayDateTime", () => {
  it("ゼロ埋めして整形する", () => {
    const value = {
      year: 2024,
      month: 3,
      day: 5,
      hour: 7,
      minute: 8,
      second: 9,
    };
    expect(formatExifDateTime(value)).toBe("2024:03:05 07:08:09");
    expect(formatDisplayDateTime(value)).toBe("2024-03-05 07:08:09");
  });
});

describe("offsetToSeconds / secondsToOffset", () => {
  it("各単位を合算する", () => {
    expect(
      offsetToSeconds({ sign: 1, days: 1, hours: 2, minutes: 3, seconds: 4 }),
    ).toBe(86400 + 7200 + 180 + 4);
  });

  it("符号を反映する", () => {
    expect(
      offsetToSeconds({ sign: -1, days: 0, hours: 1, minutes: 0, seconds: 0 }),
    ).toBe(-3600);
  });

  it("秒数から単位へ戻して往復する", () => {
    for (const seconds of [0, 1, 59, 60, 3599, 3600, 86399, 86400, -93784]) {
      expect(offsetToSeconds(secondsToOffset(seconds))).toBe(seconds);
    }
  });
});

describe("formatOffset", () => {
  it("0を明示する", () => {
    expect(formatOffset(0)).toBe("±0秒");
  });

  it("必要な単位だけ並べる", () => {
    expect(formatOffset(3600)).toBe("+1時間");
    expect(formatOffset(-90)).toBe("-1分 30秒");
    expect(formatOffset(93784)).toBe("+1日 2時間 3分 4秒");
  });
});

describe("computeDeltaSeconds", () => {
  it("記録日時と正しい日時の差を返す", () => {
    const recorded = parseExifDateTime("2024:03:15 10:00:00")!;
    const actual = parseExifDateTime("2024:03:15 10:05:00")!;
    expect(computeDeltaSeconds(recorded, actual)).toBe(300);
    expect(computeDeltaSeconds(actual, recorded)).toBe(-300);
  });

  it("求めた差を元の写真に適用すると正しい日時になる", () => {
    const recorded = "2019:06:01 12:00:00";
    const actual = "2024:03:15 09:41:12";
    const delta = computeDeltaSeconds(
      parseExifDateTime(recorded)!,
      parseExifDateTime(actual)!,
    );
    expect(shiftExifDateTime(recorded, delta)).toBe(actual);
  });
});

describe("parseUtcOffset", () => {
  it("UTCオフセットを秒に直す", () => {
    expect(parseUtcOffset("+09:00")).toBe(32400);
    expect(parseUtcOffset("-05:30")).toBe(-19800);
    expect(parseUtcOffset("+00:00")).toBe(0);
  });

  it("不正な書式を拒否する", () => {
    expect(parseUtcOffset("09:00")).toBeNull();
    expect(parseUtcOffset("+9:00")).toBeNull();
    expect(parseUtcOffset("+25:00")).toBeNull();
  });
});
