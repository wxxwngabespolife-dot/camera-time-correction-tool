import { describe, expect, it } from "vitest";

import { createZip, crc32, uniqueZipName } from "./zip";

const encoder = new TextEncoder();

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

describe("crc32", () => {
  it("既知のテストベクタと一致する", () => {
    // ITU-T V.42 の標準テストベクタ。
    expect(crc32(encoder.encode("123456789"))).toBe(0xcbf43926);
  });

  it("空データは0になる", () => {
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("符号なし32bitとして返す", () => {
    // 上位ビットが立つ入力でも負数にならないこと。
    const value = crc32(new Uint8Array([0x00]));
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBe(0xd202ef8d);
  });

  it("1バイト違えば値が変わる", () => {
    expect(crc32(encoder.encode("photo-a"))).not.toBe(
      crc32(encoder.encode("photo-b")),
    );
  });
});

describe("createZip", () => {
  const entries = [
    { name: "IMG_0001.JPG", bytes: encoder.encode("first file contents") },
    { name: "IMG_0002.JPG", bytes: encoder.encode("second") },
  ];

  it("ローカルヘッダとEOCDの署名を書く", () => {
    const zip = createZip(entries);
    expect(readUint32LE(zip, 0)).toBe(0x04034b50);
    expect(readUint32LE(zip, zip.length - 22)).toBe(0x06054b50);
  });

  it("EOCDにファイル数を記録する", () => {
    const zip = createZip(entries);
    const eocd = zip.length - 22;
    expect(readUint16LE(zip, eocd + 8)).toBe(2);
    expect(readUint16LE(zip, eocd + 10)).toBe(2);
  });

  it("中央ディレクトリの位置と大きさが整合する", () => {
    const zip = createZip(entries);
    const eocd = zip.length - 22;
    const centralSize = readUint32LE(zip, eocd + 12);
    const centralOffset = readUint32LE(zip, eocd + 16);

    expect(centralOffset + centralSize).toBe(eocd);
    expect(readUint32LE(zip, centralOffset)).toBe(0x02014b50);
  });

  it("中央ディレクトリのローカルヘッダ位置が正しい", () => {
    const zip = createZip(entries);
    const eocd = zip.length - 22;
    const centralOffset = readUint32LE(zip, eocd + 16);

    const localOffset = readUint32LE(zip, centralOffset + 42);
    expect(readUint32LE(zip, localOffset)).toBe(0x04034b50);
  });

  it("無圧縮で格納しサイズとCRCを記録する", () => {
    const zip = createZip(entries);
    expect(readUint16LE(zip, 8)).toBe(0); // 圧縮方式: store
    expect(readUint32LE(zip, 14)).toBe(crc32(entries[0].bytes));
    expect(readUint32LE(zip, 18)).toBe(entries[0].bytes.length);
    expect(readUint32LE(zip, 22)).toBe(entries[0].bytes.length);
  });

  it("ファイル本体をそのまま格納する", () => {
    const zip = createZip(entries);
    const nameLength = readUint16LE(zip, 26);
    const start = 30 + nameLength;
    expect(zip.subarray(start, start + entries[0].bytes.length)).toEqual(
      entries[0].bytes,
    );
  });

  it("ファイル名をUTF-8フラグ付きで書く", () => {
    const zip = createZip([
      { name: "写真.jpg", bytes: encoder.encode("x") },
    ]);
    expect(readUint16LE(zip, 6) & 0x0800).toBe(0x0800);
    const nameLength = readUint16LE(zip, 26);
    expect(new TextDecoder().decode(zip.subarray(30, 30 + nameLength))).toBe(
      "写真.jpg",
    );
  });

  it("空のアーカイブを作れる", () => {
    const zip = createZip([]);
    expect(zip.length).toBe(22);
    expect(readUint32LE(zip, 0)).toBe(0x06054b50);
  });

  it("1980年より前の日付でも例外を投げない", () => {
    expect(() => createZip(entries, new Date("1970-01-01T00:00:00Z"))).not.toThrow();
  });

  it("ファイル数が上限を超える場合は理由を示して失敗する", () => {
    const tooMany = Array.from({ length: 65536 }, (_unused, index) => ({
      name: `${index}.jpg`,
      bytes: new Uint8Array(0),
    }));
    expect(() => createZip(tooMany)).toThrow(/65535/);
  });
});

describe("uniqueZipName", () => {
  it("重複しない名前はそのまま使う", () => {
    const used = new Set<string>();
    expect(uniqueZipName("IMG_0001.JPG", used)).toBe("IMG_0001.JPG");
  });

  it("重複には連番を付ける", () => {
    const used = new Set<string>();
    expect(uniqueZipName("IMG.JPG", used)).toBe("IMG.JPG");
    expect(uniqueZipName("IMG.JPG", used)).toBe("IMG_2.JPG");
    expect(uniqueZipName("IMG.JPG", used)).toBe("IMG_3.JPG");
  });

  it("拡張子がない名前も扱える", () => {
    const used = new Set<string>();
    expect(uniqueZipName("photo", used)).toBe("photo");
    expect(uniqueZipName("photo", used)).toBe("photo_2");
  });

  it("パス区切りなどの危険な文字を落とす", () => {
    const used = new Set<string>();
    expect(uniqueZipName("../../etc/passwd", used)).toBe(".._.._etc_passwd");
    expect(uniqueZipName("a:b*c?.jpg", used)).toBe("a_b_c_.jpg");
  });

  it("名前が空になる場合は既定名を使う", () => {
    const used = new Set<string>();
    expect(uniqueZipName("   ", used)).toBe("image.jpg");
  });
});
