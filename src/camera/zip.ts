/**
 * 無圧縮(store方式)のZIP書き出し。
 *
 * JPEGは既に圧縮済みでZIP圧縮がほぼ効かないため、
 * 外部ライブラリを足さずに標準機能だけで完結させている。
 * (このアプリは外部通信も外部依存も持たない方針)
 */

const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;

/** ZIP64を使わない範囲の上限。超える場合は分割保存を促す。 */
const MAX_TOTAL_BYTES = 0xffffffff;
const MAX_ENTRIES = 0xffff;

export interface ZipEntry {
  name: string;
  bytes: Uint8Array;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** ローカル時刻をMS-DOS形式の日付・時刻に変換する。 */
function toDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  // DOS形式は1980年以降しか表現できない。
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    (date.getHours() << 11) |
    (date.getMinutes() << 5) |
    Math.floor(date.getSeconds() / 2);
  const dosDate =
    ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { dosTime, dosDate };
}

/** 追記位置を持つ簡易バイトライタ。 */
class ByteWriter {
  private readonly view: DataView;
  private cursor = 0;

  constructor(readonly buffer: Uint8Array) {
    this.view = new DataView(
      buffer.buffer,
      buffer.byteOffset,
      buffer.byteLength,
    );
  }

  get position(): number {
    return this.cursor;
  }

  writeUint16(value: number): void {
    this.view.setUint16(this.cursor, value, true);
    this.cursor += 2;
  }

  writeUint32(value: number): void {
    this.view.setUint32(this.cursor, value >>> 0, true);
    this.cursor += 4;
  }

  writeBytes(bytes: Uint8Array): void {
    this.buffer.set(bytes, this.cursor);
    this.cursor += bytes.length;
  }
}

/**
 * ZIPアーカイブを組み立てる。
 * 4GBまたは65535ファイルを超える場合は例外を投げる。
 */
export function createZip(entries: readonly ZipEntry[], now = new Date()): Uint8Array {
  if (entries.length > MAX_ENTRIES) {
    throw new Error(
      `ZIPに含められるのは${MAX_ENTRIES}ファイルまでです。分けて保存してください。`,
    );
  }

  const encoder = new TextEncoder();
  const { dosTime, dosDate } = toDosDateTime(now);

  const prepared = entries.map((entry) => ({
    nameBytes: encoder.encode(entry.name),
    bytes: entry.bytes,
    crc: crc32(entry.bytes),
  }));

  const localSize = prepared.reduce(
    (total, entry) => total + 30 + entry.nameBytes.length + entry.bytes.length,
    0,
  );
  const centralSize = prepared.reduce(
    (total, entry) => total + 46 + entry.nameBytes.length,
    0,
  );
  const totalSize = localSize + centralSize + 22;

  if (totalSize > MAX_TOTAL_BYTES) {
    throw new Error(
      "ZIPが4GBを超えます。ファイルを分けて保存してください。",
    );
  }

  const writer = new ByteWriter(new Uint8Array(totalSize));
  const localHeaderOffsets: number[] = [];

  for (const entry of prepared) {
    localHeaderOffsets.push(writer.position);
    writer.writeUint32(LOCAL_FILE_HEADER_SIGNATURE);
    writer.writeUint16(20); // 展開に必要なバージョン
    writer.writeUint16(0x0800); // ファイル名をUTF-8として扱う
    writer.writeUint16(0); // 無圧縮
    writer.writeUint16(dosTime);
    writer.writeUint16(dosDate);
    writer.writeUint32(entry.crc);
    writer.writeUint32(entry.bytes.length);
    writer.writeUint32(entry.bytes.length);
    writer.writeUint16(entry.nameBytes.length);
    writer.writeUint16(0); // 拡張フィールドなし
    writer.writeBytes(entry.nameBytes);
    writer.writeBytes(entry.bytes);
  }

  const centralDirectoryOffset = writer.position;

  prepared.forEach((entry, index) => {
    writer.writeUint32(CENTRAL_DIRECTORY_SIGNATURE);
    writer.writeUint16(20); // 作成バージョン
    writer.writeUint16(20); // 展開に必要なバージョン
    writer.writeUint16(0x0800);
    writer.writeUint16(0);
    writer.writeUint16(dosTime);
    writer.writeUint16(dosDate);
    writer.writeUint32(entry.crc);
    writer.writeUint32(entry.bytes.length);
    writer.writeUint32(entry.bytes.length);
    writer.writeUint16(entry.nameBytes.length);
    writer.writeUint16(0); // 拡張フィールド
    writer.writeUint16(0); // コメント
    writer.writeUint16(0); // 開始ディスク番号
    writer.writeUint16(0); // 内部属性
    writer.writeUint32(0); // 外部属性
    writer.writeUint32(localHeaderOffsets[index]);
    writer.writeBytes(entry.nameBytes);
  });

  const centralDirectorySize = writer.position - centralDirectoryOffset;

  writer.writeUint32(END_OF_CENTRAL_DIRECTORY_SIGNATURE);
  writer.writeUint16(0); // ディスク番号
  writer.writeUint16(0); // 中央ディレクトリ開始ディスク
  writer.writeUint16(prepared.length);
  writer.writeUint16(prepared.length);
  writer.writeUint32(centralDirectorySize);
  writer.writeUint32(centralDirectoryOffset);
  writer.writeUint16(0); // コメント長

  return writer.buffer;
}

/**
 * ZIP内で衝突しないファイル名を作る。
 * パス区切りなど危険な文字は落とし、重複には連番を付ける。
 */
export function uniqueZipName(name: string, used: Set<string>): string {
  const safe = name.replace(/[\\/:*?"<>|]/g, "_").trim() || "image.jpg";

  if (!used.has(safe)) {
    used.add(safe);
    return safe;
  }

  const dotIndex = safe.lastIndexOf(".");
  const stem = dotIndex > 0 ? safe.slice(0, dotIndex) : safe;
  const extension = dotIndex > 0 ? safe.slice(dotIndex) : "";

  for (let counter = 2; ; counter += 1) {
    const candidate = `${stem}_${counter}${extension}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
}
