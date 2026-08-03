import { describe, expect, it } from "vitest";

import { readExifDateTimes, type DateTimeField } from "./exif";
import {
  applyCorrection,
  evaluateCorrection,
  formatByteSize,
  formatPrimaryDateTime,
  isCorrectable,
  loadPhoto,
  planCorrection,
  previewCorrectedDateTime,
  primaryDateTime,
} from "./photos";
import {
  createJpegWithExif,
  createJpegWithoutExif,
} from "./testFixtures";

const ALL_FIELDS: DateTimeField[] = [
  "DateTimeOriginal",
  "DateTimeDigitized",
  "DateTime",
];

function photoWith(options = {}) {
  return loadPhoto("id-1", "IMG_0001.JPG", createJpegWithExif(options));
}

describe("loadPhoto", () => {
  it("EXIFを読んで補正可能と判定する", () => {
    const photo = photoWith();
    expect(photo.problem).toBeNull();
    expect(isCorrectable(photo)).toBe(true);
    expect(photo.fileName).toBe("IMG_0001.JPG");
    expect(photo.byteSize).toBeGreaterThan(0);
  });

  it("EXIFがないファイルを補正不可として保持する", () => {
    const photo = loadPhoto("id-2", "NOEXIF.JPG", createJpegWithoutExif());
    expect(photo.problem).toBe("no-exif");
    expect(isCorrectable(photo)).toBe(false);
  });

  it("JPEG以外でも例外を投げずに理由を持つ", () => {
    const photo = loadPhoto("id-3", "a.png", new Uint8Array([0x89, 0x50]));
    expect(photo.problem).toBe("not-jpeg");
  });
});

describe("primaryDateTime", () => {
  it("撮影日時を最優先する", () => {
    const info = readExifDateTimes(
      createJpegWithExif({
        dateTimeOriginal: "2024:03:15 10:00:00",
        dateTimeDigitized: "2024:03:15 11:00:00",
        dateTime: "2024:03:15 12:00:00",
      }),
    );
    expect(primaryDateTime(info)).toBe("2024:03:15 10:00:00");
  });

  it("撮影日時がなければデジタル化日時を使う", () => {
    const info = readExifDateTimes(
      createJpegWithExif({
        dateTimeOriginal: null,
        dateTimeDigitized: "2024:03:15 11:00:00",
      }),
    );
    expect(primaryDateTime(info)).toBe("2024:03:15 11:00:00");
  });

  it("どちらも無ければファイル変更日時を使う", () => {
    const info = readExifDateTimes(
      createJpegWithExif({
        dateTimeOriginal: null,
        dateTimeDigitized: null,
        dateTime: "2024:03:15 12:00:00",
      }),
    );
    expect(primaryDateTime(info)).toBe("2024:03:15 12:00:00");
  });

  it("読める日時が無ければnullを返す", () => {
    expect(primaryDateTime(readExifDateTimes(createJpegWithoutExif()))).toBeNull();
  });
});

describe("formatPrimaryDateTime", () => {
  it("表示用の区切りに整形する", () => {
    const info = readExifDateTimes(
      createJpegWithExif({ dateTimeOriginal: "2024:03:15 10:30:45" }),
    );
    expect(formatPrimaryDateTime(info)).toBe("2024-03-15 10:30:45");
  });

  it("日時が無い場合はダッシュを返す", () => {
    expect(formatPrimaryDateTime(readExifDateTimes(createJpegWithoutExif()))).toBe(
      "—",
    );
  });
});

describe("planCorrection", () => {
  it("選択したフィールドだけを補正対象にする", () => {
    const info = readExifDateTimes(createJpegWithExif());
    const plan = planCorrection(info, 3600, ["DateTimeOriginal"]);

    expect(plan.changes).toHaveLength(1);
    expect(plan.changes[0].entry.field).toBe("DateTimeOriginal");
    expect(plan.changes[0].before).toBe("2024:03:15 10:30:00");
    expect(plan.changes[0].after).toBe("2024:03:15 11:30:00");
  });

  it("複数フィールドをまとめて補正する", () => {
    const info = readExifDateTimes(createJpegWithExif());
    const plan = planCorrection(info, -1800, ALL_FIELDS);
    expect(plan.changes).toHaveLength(3);
    expect(plan.changes.every((change) => change.after.endsWith("10:00:00"))).toBe(
      true,
    );
  });

  it("読めない値のフィールドは対象外にする", () => {
    const info = readExifDateTimes(
      createJpegWithExif({ dateTimeOriginal: "0000:00:00 00:00:00" }),
    );
    const plan = planCorrection(info, 3600, ALL_FIELDS);
    expect(
      plan.changes.some((change) => change.entry.field === "DateTimeOriginal"),
    ).toBe(false);
  });

  it("表現できない年になるフィールドを失敗として報告する", () => {
    const info = readExifDateTimes(
      createJpegWithExif({ dateTimeOriginal: "9999:12:31 23:00:00" }),
    );
    const plan = planCorrection(info, 3600 * 2, ["DateTimeOriginal"]);
    expect(plan.changes).toHaveLength(0);
    expect(plan.failedFields).toEqual(["DateTimeOriginal"]);
  });
});

describe("applyCorrection", () => {
  it("計画どおりの日時が書き込まれる", () => {
    const photo = photoWith();
    const plan = planCorrection(photo.info, 3600 * 5, ALL_FIELDS);
    const corrected = applyCorrection(photo.bytes, plan);

    const after = readExifDateTimes(corrected);
    expect(primaryDateTime(after)).toBe("2024:03:15 15:30:00");
  });

  it("ファイルサイズを変えない", () => {
    const photo = photoWith();
    const plan = planCorrection(photo.info, 60, ALL_FIELDS);
    expect(applyCorrection(photo.bytes, plan).length).toBe(photo.bytes.length);
  });

  it("元のバイト列を書き換えない", () => {
    const photo = photoWith();
    const snapshot = new Uint8Array(photo.bytes);
    applyCorrection(photo.bytes, planCorrection(photo.info, 60, ALL_FIELDS));
    expect(photo.bytes).toEqual(snapshot);
  });

  it("プレビューと保存結果が一致する", () => {
    const photo = photoWith();
    const delta = 4242;
    const preview = previewCorrectedDateTime(photo, delta);

    const corrected = applyCorrection(
      photo.bytes,
      planCorrection(photo.info, delta, ALL_FIELDS),
    );
    expect(formatPrimaryDateTime(readExifDateTimes(corrected))).toBe(preview);
  });
});

describe("evaluateCorrection", () => {
  it("補正できる場合はreadyを返す", () => {
    const status = evaluateCorrection(photoWith(), 3600, ALL_FIELDS);
    expect(status.kind).toBe("ready");
  });

  it("補正量0はunchangedとして扱う", () => {
    expect(evaluateCorrection(photoWith(), 0, ALL_FIELDS).kind).toBe("unchanged");
  });

  it("対象フィールドが選ばれていなければunchangedを返す", () => {
    expect(evaluateCorrection(photoWith(), 3600, []).kind).toBe("unchanged");
  });

  it("EXIFがないファイルはblockedを返す", () => {
    const photo = loadPhoto("id", "x.jpg", createJpegWithoutExif());
    const status = evaluateCorrection(photo, 3600, ALL_FIELDS);
    expect(status.kind).toBe("blocked");
  });

  it("範囲を超える補正は理由付きでblockedを返す", () => {
    const photo = photoWith({ dateTimeOriginal: "9999:12:31 23:00:00" });
    const status = evaluateCorrection(photo, 3600 * 2, ["DateTimeOriginal"]);
    expect(status.kind).toBe("blocked");
    expect(status.kind === "blocked" && status.message).toContain("撮影日時");
  });
});

describe("previewCorrectedDateTime", () => {
  it("補正後の代表日時を返す", () => {
    expect(previewCorrectedDateTime(photoWith(), 3600)).toBe(
      "2024-03-15 11:30:00",
    );
  });

  it("日時が読めない場合はダッシュを返す", () => {
    const photo = loadPhoto("id", "x.jpg", createJpegWithoutExif());
    expect(previewCorrectedDateTime(photo, 3600)).toBe("—");
  });
});

describe("formatByteSize", () => {
  it("単位を切り替える", () => {
    expect(formatByteSize(512)).toBe("512 B");
    expect(formatByteSize(2048)).toBe("2.0 KB");
    expect(formatByteSize(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});
