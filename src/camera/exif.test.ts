import { describe, expect, it } from "vitest";

import {
  diagnoseReadProblem,
  isJpeg,
  patchDateTimes,
  readExifDateTimes,
  type DateTimeField,
} from "./exif";
import {
  createJpegWithExif,
  createJpegWithXmpBeforeExif,
  createJpegWithoutExif,
} from "./testFixtures";

function valueOf(bytes: Uint8Array, field: DateTimeField): string | null {
  const entry = readExifDateTimes(bytes).dateTimes.find(
    (item) => item.field === field,
  );
  return entry ? entry.value : null;
}

describe("isJpeg", () => {
  it("SOIマーカで判定する", () => {
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0x00]))).toBe(true);
    expect(isJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
    expect(isJpeg(new Uint8Array([0xff]))).toBe(false);
    expect(isJpeg(new Uint8Array())).toBe(false);
  });
});

describe("readExifDateTimes", () => {
  it.each([
    ["リトルエンディアン", true],
    ["ビッグエンディアン", false],
  ])("%s のEXIFを読む", (_label, littleEndian) => {
    const jpeg = createJpegWithExif({
      littleEndian,
      dateTimeOriginal: "2019:06:01 12:00:00",
      dateTimeDigitized: "2019:06:01 12:00:01",
      dateTime: "2019:06:02 09:00:00",
    });

    const info = readExifDateTimes(jpeg);
    expect(info.hasExif).toBe(true);
    expect(valueOf(jpeg, "DateTimeOriginal")).toBe("2019:06:01 12:00:00");
    expect(valueOf(jpeg, "DateTimeDigitized")).toBe("2019:06:01 12:00:01");
    expect(valueOf(jpeg, "DateTime")).toBe("2019:06:02 09:00:00");
  });

  it("タイムゾーンタグを読む", () => {
    const jpeg = createJpegWithExif({ offsetTimeOriginal: "+09:00" });
    const info = readExifDateTimes(jpeg);
    expect(info.offsetTimes).toEqual([
      expect.objectContaining({ field: "DateTimeOriginal", value: "+09:00" }),
    ]);
  });

  it("XMPのAPP1が先にあってもEXIFを見つける", () => {
    const jpeg = createJpegWithXmpBeforeExif();
    expect(readExifDateTimes(jpeg).hasExif).toBe(true);
    expect(valueOf(jpeg, "DateTimeOriginal")).toBe("2024:03:15 10:30:00");
  });

  it("EXIFがないJPEGを区別する", () => {
    const info = readExifDateTimes(createJpegWithoutExif());
    expect(info.hasExif).toBe(false);
    expect(info.dateTimes).toEqual([]);
  });

  it("日時タグが欠けていても他のタグを読む", () => {
    const jpeg = createJpegWithExif({
      dateTimeOriginal: null,
      dateTimeDigitized: null,
      dateTime: "2024:03:15 10:30:00",
    });
    expect(valueOf(jpeg, "DateTimeOriginal")).toBeNull();
    expect(valueOf(jpeg, "DateTime")).toBe("2024:03:15 10:30:00");
  });

  it("書式が壊れた日時は値なしとして扱う", () => {
    const jpeg = createJpegWithExif({ dateTimeOriginal: "0000:00:00 00:00:00" });
    const entry = readExifDateTimes(jpeg).dateTimes.find(
      (item) => item.field === "DateTimeOriginal",
    );
    // タグ自体は存在するが、値としては採用しない。
    expect(entry).toBeDefined();
    expect(entry?.value).toBeNull();
  });

  it("破損データでも例外を投げない", () => {
    const jpeg = createJpegWithExif();
    for (const length of [0, 1, 2, 3, 10, 20, 40, 60, 80, jpeg.length - 1]) {
      expect(() => readExifDateTimes(jpeg.subarray(0, length))).not.toThrow();
    }
    expect(() => readExifDateTimes(new Uint8Array(64).fill(0xff))).not.toThrow();
    expect(() => readExifDateTimes(new Uint8Array())).not.toThrow();
  });

  it("JPEG以外を読み込んでも例外を投げない", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(() => readExifDateTimes(png)).not.toThrow();
    expect(readExifDateTimes(png).hasExif).toBe(false);
  });
});

describe("patchDateTimes", () => {
  it.each([
    ["リトルエンディアン", true],
    ["ビッグエンディアン", false],
  ])("%s のEXIFを書き換えて読み戻せる", (_label, littleEndian) => {
    const jpeg = createJpegWithExif({ littleEndian });
    const info = readExifDateTimes(jpeg);

    const patched = patchDateTimes(
      jpeg,
      info.dateTimes.map((entry) => ({
        valueOffset: entry.valueOffset,
        valueCapacity: entry.valueCapacity,
        value: "2025:12:31 23:59:59",
      })),
    );

    expect(valueOf(patched, "DateTimeOriginal")).toBe("2025:12:31 23:59:59");
    expect(valueOf(patched, "DateTimeDigitized")).toBe("2025:12:31 23:59:59");
    expect(valueOf(patched, "DateTime")).toBe("2025:12:31 23:59:59");
  });

  it("入力バイト列を書き換えない", () => {
    const jpeg = createJpegWithExif();
    const original = new Uint8Array(jpeg);
    const info = readExifDateTimes(jpeg);

    patchDateTimes(jpeg, [
      {
        valueOffset: info.dateTimes[0].valueOffset,
        valueCapacity: info.dateTimes[0].valueCapacity,
        value: "2000:01:01 00:00:00",
      },
    ]);

    expect(jpeg).toEqual(original);
  });

  it("ファイル長と日時以外のバイトを変えない", () => {
    const jpeg = createJpegWithExif();
    const info = readExifDateTimes(jpeg);
    const target = info.dateTimes.find(
      (entry) => entry.field === "DateTimeOriginal",
    )!;

    const patched = patchDateTimes(jpeg, [
      {
        valueOffset: target.valueOffset,
        valueCapacity: target.valueCapacity,
        value: "2025:12:31 23:59:59",
      },
    ]);

    expect(patched.length).toBe(jpeg.length);

    const changed: number[] = [];
    for (let index = 0; index < jpeg.length; index += 1) {
      if (jpeg[index] !== patched[index]) changed.push(index);
    }
    // 変化したバイトが対象フィールドの確保領域内に収まっていること。
    expect(changed.length).toBeGreaterThan(0);
    for (const index of changed) {
      expect(index).toBeGreaterThanOrEqual(target.valueOffset);
      expect(index).toBeLessThan(target.valueOffset + target.valueCapacity);
    }
  });

  it("確保領域の余りをNULで埋める", () => {
    const jpeg = createJpegWithExif();
    const target = readExifDateTimes(jpeg).dateTimes[0];
    const patched = patchDateTimes(jpeg, [
      {
        valueOffset: target.valueOffset,
        valueCapacity: target.valueCapacity,
        value: "2025:12:31 23:59:59",
      },
    ]);
    expect(patched[target.valueOffset + 19]).toBe(0x00);
  });

  it("書式不正な値は書き込まない", () => {
    const jpeg = createJpegWithExif({ dateTimeOriginal: "2024:03:15 10:30:00" });
    const target = readExifDateTimes(jpeg).dateTimes.find(
      (entry) => entry.field === "DateTimeOriginal",
    )!;

    const patched = patchDateTimes(jpeg, [
      {
        valueOffset: target.valueOffset,
        valueCapacity: target.valueCapacity,
        value: "2025-12-31 23:59:59",
      },
    ]);

    expect(patched).toEqual(jpeg);
  });

  it("範囲外のオフセットを無視する", () => {
    const jpeg = createJpegWithExif();
    const patched = patchDateTimes(jpeg, [
      { valueOffset: jpeg.length - 2, valueCapacity: 20, value: "2025:12:31 23:59:59" },
      { valueOffset: -5, valueCapacity: 20, value: "2025:12:31 23:59:59" },
      { valueOffset: 10, valueCapacity: 4, value: "2025:12:31 23:59:59" },
    ]);
    expect(patched).toEqual(jpeg);
  });

  it("複数回の補正を重ねられる", () => {
    let current = createJpegWithExif({ dateTimeOriginal: "2024:03:15 10:00:00" });

    for (const value of ["2024:03:15 11:00:00", "2024:03:15 12:00:00"]) {
      const target = readExifDateTimes(current).dateTimes.find(
        (entry) => entry.field === "DateTimeOriginal",
      )!;
      current = patchDateTimes(current, [
        {
          valueOffset: target.valueOffset,
          valueCapacity: target.valueCapacity,
          value,
        },
      ]);
    }

    expect(valueOf(current, "DateTimeOriginal")).toBe("2024:03:15 12:00:00");
  });
});

describe("diagnoseReadProblem", () => {
  it("補正できるファイルではnullを返す", () => {
    const jpeg = createJpegWithExif();
    expect(diagnoseReadProblem(jpeg, readExifDateTimes(jpeg))).toBeNull();
  });

  it("JPEG以外を判別する", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    expect(diagnoseReadProblem(png, readExifDateTimes(png))).toBe("not-jpeg");
  });

  it("EXIFなしを判別する", () => {
    const jpeg = createJpegWithoutExif();
    expect(diagnoseReadProblem(jpeg, readExifDateTimes(jpeg))).toBe("no-exif");
  });

  it("日時タグなしを判別する", () => {
    const jpeg = createJpegWithExif({
      dateTime: null,
      dateTimeOriginal: null,
      dateTimeDigitized: null,
    });
    expect(diagnoseReadProblem(jpeg, readExifDateTimes(jpeg))).toBe(
      "no-datetime",
    );
  });

  it("日時が全て読めない場合を判別する", () => {
    const jpeg = createJpegWithExif({
      dateTime: "0000:00:00 00:00:00",
      dateTimeOriginal: "0000:00:00 00:00:00",
      dateTimeDigitized: "0000:00:00 00:00:00",
    });
    expect(diagnoseReadProblem(jpeg, readExifDateTimes(jpeg))).toBe(
      "unreadable",
    );
  });
});
