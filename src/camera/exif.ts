/**
 * JPEG/EXIF の日時タグを「その場で」読み書きするための最小実装。
 *
 * 設計方針:
 * - 画素データ(SOS以降)には一切触れない。再エンコードしないので画質は劣化しない。
 * - EXIFの日時は ASCII 固定長 ("YYYY:MM:DD HH:MM:SS\0" = 20 byte)、
 *   タイムゾーンは ("+09:00\0" = 7 byte)。いずれも長さが変わらないため、
 *   値のバイト列を上書きするだけで済む。セグメント長やIFDオフセットの
 *   再計算が不要になり、MakerNote等の壊れやすい領域を巻き添えにしない。
 * - 壊れたファイルでも例外を投げず、読めた範囲だけ返す。境界チェックを必須とする。
 */

import { parseExifDateTime } from "./time";

/** IFD0 / IFD1: ファイル変更日時 (ModifyDate) */
const TAG_DATE_TIME = 0x0132;
/** IFD0: Exif IFD へのポインタ */
const TAG_EXIF_IFD_POINTER = 0x8769;
/** Exif IFD: 撮影日時 (DateTimeOriginal) */
const TAG_DATE_TIME_ORIGINAL = 0x9003;
/** Exif IFD: デジタル化日時 (CreateDate) */
const TAG_DATE_TIME_DIGITIZED = 0x9004;
/** Exif IFD: 各日時に対応するUTCオフセット */
const TAG_OFFSET_TIME = 0x9010;
const TAG_OFFSET_TIME_ORIGINAL = 0x9011;
const TAG_OFFSET_TIME_DIGITIZED = 0x9012;

const TYPE_ASCII = 2;
const TYPE_LONG = 4;

/** "YYYY:MM:DD HH:MM:SS" の文字数。EXIF仕様では末尾NULを含め20byte確保される。 */
const DATE_TIME_LENGTH = 19;
/** "+09:00" の文字数。EXIF仕様では末尾NULを含め7byte確保される。 */
const OFFSET_TIME_LENGTH = 6;

/** 補正対象として画面に出す日時フィールドの種類。 */
export type DateTimeField =
  | "DateTimeOriginal"
  | "DateTimeDigitized"
  | "DateTime";

export const DATE_TIME_FIELDS: readonly DateTimeField[] = [
  "DateTimeOriginal",
  "DateTimeDigitized",
  "DateTime",
];

/** 日本語表示名。UIとエラーメッセージで共用する。 */
export const DATE_TIME_FIELD_LABELS: Record<DateTimeField, string> = {
  DateTimeOriginal: "撮影日時",
  DateTimeDigitized: "デジタル化日時",
  DateTime: "ファイル変更日時",
};

/**
 * ファイル内で見つかった日時フィールド1件。
 * `valueOffset` はファイル先頭からの絶対バイト位置なので、
 * そのまま上書きに使える。
 */
export interface DateTimeEntry {
  field: DateTimeField;
  /** 読み取れた値 ("YYYY:MM:DD HH:MM:SS")。書式不正なら null。 */
  value: string | null;
  /** 値のバイト列が始まるファイル内絶対位置。 */
  valueOffset: number;
  /** EXIFが確保しているバイト数 (通常20)。 */
  valueCapacity: number;
}

/** タイムゾーンオフセットタグ1件。日時タグと1対1で対応する。 */
export interface OffsetTimeEntry {
  field: DateTimeField;
  /** 読み取れた値 ("+09:00")。書式不正なら null。 */
  value: string | null;
  valueOffset: number;
  valueCapacity: number;
}

export interface ExifDateTimeInfo {
  /** EXIF APP1 セグメントが見つかったか。 */
  hasExif: boolean;
  dateTimes: DateTimeEntry[];
  offsetTimes: OffsetTimeEntry[];
}

/** 読み取り時に検出した問題。UI側で理由を出し分けるために種別を持つ。 */
export type ExifReadProblem =
  | "not-jpeg"
  | "no-exif"
  | "no-datetime"
  | "unreadable";

export const EXIF_READ_PROBLEM_MESSAGES: Record<ExifReadProblem, string> = {
  "not-jpeg": "JPEGファイルではありません。",
  "no-exif": "EXIF情報がありません。",
  "no-datetime": "EXIFに日時情報がありません。",
  unreadable: "EXIFを読み取れませんでした。",
};

/** バイト列がJPEG (SOIマーカ FFD8) で始まるか。 */
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

/**
 * EXIFを含むAPP1セグメントを探し、TIFFヘッダ先頭の絶対位置を返す。
 * XMP等の別APP1が先に来る場合があるので "Exif\0\0" で判別する。
 */
function findTiffHeaderOffset(bytes: Uint8Array): number | null {
  if (!isJpeg(bytes)) return null;

  // SOIの直後からセグメントを順にたどる。
  let cursor = 2;
  while (cursor + 4 <= bytes.length) {
    if (bytes[cursor] !== 0xff) return null;

    const marker = bytes[cursor + 1];
    // SOS(FFDA)以降は画素データなのでメタデータ探索を打ち切る。
    if (marker === 0xda || marker === 0xd9) return null;
    // スタンドアロンマーカ(長さフィールドを持たない)は読み飛ばす。
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      cursor += 2;
      continue;
    }

    const segmentLength = readUint16BE(bytes, cursor + 2);
    if (segmentLength === null || segmentLength < 2) return null;

    const segmentEnd = cursor + 2 + segmentLength;
    if (segmentEnd > bytes.length) return null;

    if (marker === 0xe1) {
      const dataStart = cursor + 4;
      if (
        dataStart + 6 <= bytes.length &&
        bytes[dataStart] === 0x45 && // E
        bytes[dataStart + 1] === 0x78 && // x
        bytes[dataStart + 2] === 0x69 && // i
        bytes[dataStart + 3] === 0x66 && // f
        bytes[dataStart + 4] === 0x00 &&
        bytes[dataStart + 5] === 0x00
      ) {
        return dataStart + 6;
      }
    }

    cursor = segmentEnd;
  }
  return null;
}

function readUint16BE(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 2 > bytes.length) return null;
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint16(
  bytes: Uint8Array,
  offset: number,
  littleEndian: boolean,
): number | null {
  if (offset < 0 || offset + 2 > bytes.length) return null;
  return littleEndian
    ? bytes[offset] | (bytes[offset + 1] << 8)
    : (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint32(
  bytes: Uint8Array,
  offset: number,
  littleEndian: boolean,
): number | null {
  if (offset < 0 || offset + 4 > bytes.length) return null;
  const value = littleEndian
    ? bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)
    : (bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3];
  // ビット演算の結果は符号付き32bitなので符号なしへ戻す。
  return value >>> 0;
}

interface IfdEntry {
  tag: number;
  type: number;
  count: number;
  /** 値のファイル内絶対位置。4byteに収まる値は入れ子の位置を指す。 */
  valueOffset: number;
}

/**
 * IFDを1つ読み、エントリ一覧と次IFDへのオフセットを返す。
 * 壊れた構造では読めたところまでを返す。
 */
function readIfd(
  bytes: Uint8Array,
  tiffOffset: number,
  ifdOffset: number,
  littleEndian: boolean,
): { entries: IfdEntry[]; nextIfdOffset: number } {
  const entries: IfdEntry[] = [];
  const entryCount = readUint16(bytes, ifdOffset, littleEndian);
  if (entryCount === null) return { entries, nextIfdOffset: 0 };

  for (let index = 0; index < entryCount; index += 1) {
    const entryOffset = ifdOffset + 2 + index * 12;
    if (entryOffset + 12 > bytes.length) break;

    const tag = readUint16(bytes, entryOffset, littleEndian);
    const type = readUint16(bytes, entryOffset + 2, littleEndian);
    const count = readUint32(bytes, entryOffset + 4, littleEndian);
    if (tag === null || type === null || count === null) break;

    const totalBytes = count * typeSize(type);
    // 4byte以下の値はエントリ内に直接埋め込まれる。
    const valueOffset =
      totalBytes <= 4
        ? entryOffset + 8
        : tiffOffset + (readUint32(bytes, entryOffset + 8, littleEndian) ?? 0);

    entries.push({ tag, type, count, valueOffset });
  }

  const nextIfdOffset =
    readUint32(bytes, ifdOffset + 2 + entryCount * 12, littleEndian) ?? 0;
  return { entries, nextIfdOffset };
}

function typeSize(type: number): number {
  switch (type) {
    case 1: // BYTE
    case 2: // ASCII
    case 6: // SBYTE
    case 7: // UNDEFINED
      return 1;
    case 3: // SHORT
    case 8: // SSHORT
      return 2;
    case 4: // LONG
    case 9: // SLONG
    case 11: // FLOAT
      return 4;
    case 5: // RATIONAL
    case 10: // SRATIONAL
    case 12: // DOUBLE
      return 8;
    default:
      // 未知の型は保守的に1byte扱いにして、値を埋め込み扱いしない。
      return 1;
  }
}

/** 確保領域からASCII文字列を読む。末尾のNULと空白は落とす。 */
function readAscii(
  bytes: Uint8Array,
  offset: number,
  capacity: number,
): string | null {
  if (offset < 0 || offset + capacity > bytes.length) return null;
  let text = "";
  for (let index = 0; index < capacity; index += 1) {
    const byte = bytes[offset + index];
    if (byte === 0x00) break;
    // 制御文字が混ざる壊れたEXIFは値なし扱いにする。
    if (byte < 0x20 || byte > 0x7e) return null;
    text += String.fromCharCode(byte);
  }
  return text.trim();
}

const DATE_TIME_PATTERN = /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/;
const OFFSET_TIME_PATTERN = /^[+-]\d{2}:\d{2}$/;

/**
 * 桁が揃っているだけでなく、実在する日時かどうかまで確かめる。
 * 時計未設定のカメラが書く "0000:00:00 00:00:00" は補正できないため、
 * ここで値なしとして落とす。
 */
function usableDateTime(raw: string | null): string | null {
  if (raw === null || !DATE_TIME_PATTERN.test(raw)) return null;
  return parseExifDateTime(raw) === null ? null : raw;
}

/**
 * JPEGバイト列からEXIF日時フィールドを読み出す。
 *
 * 返る `valueOffset` はファイル内絶対位置なので、
 * `patchDateTimes` にそのまま渡して上書きできる。
 */
export function readExifDateTimes(bytes: Uint8Array): ExifDateTimeInfo {
  const empty: ExifDateTimeInfo = {
    hasExif: false,
    dateTimes: [],
    offsetTimes: [],
  };

  const tiffOffset = findTiffHeaderOffset(bytes);
  if (tiffOffset === null) return empty;

  const byteOrder = readUint16BE(bytes, tiffOffset);
  if (byteOrder !== 0x4949 && byteOrder !== 0x4d4d) return empty;
  const littleEndian = byteOrder === 0x4949;

  if (readUint16(bytes, tiffOffset + 2, littleEndian) !== 0x002a) return empty;

  const ifd0Offset = readUint32(bytes, tiffOffset + 4, littleEndian);
  if (ifd0Offset === null || ifd0Offset < 8) return empty;

  const dateTimes: DateTimeEntry[] = [];
  const offsetTimes: OffsetTimeEntry[] = [];
  const seenFields = new Set<DateTimeField>();
  const seenOffsetFields = new Set<DateTimeField>();

  const collect = (entry: IfdEntry) => {
    const dateTimeField = dateTimeFieldForTag(entry.tag);
    if (dateTimeField !== null && entry.type === TYPE_ASCII) {
      // IFD1(サムネイル)側にも同じタグがある。最初に見つけたIFD0側を採用する。
      if (!seenFields.has(dateTimeField) && entry.count >= DATE_TIME_LENGTH) {
        seenFields.add(dateTimeField);
        const raw = readAscii(bytes, entry.valueOffset, entry.count);
        dateTimes.push({
          field: dateTimeField,
          value: usableDateTime(raw),
          valueOffset: entry.valueOffset,
          valueCapacity: entry.count,
        });
      }
      return;
    }

    const offsetField = offsetTimeFieldForTag(entry.tag);
    if (offsetField !== null && entry.type === TYPE_ASCII) {
      if (
        !seenOffsetFields.has(offsetField) &&
        entry.count >= OFFSET_TIME_LENGTH
      ) {
        seenOffsetFields.add(offsetField);
        const raw = readAscii(bytes, entry.valueOffset, entry.count);
        offsetTimes.push({
          field: offsetField,
          value: raw !== null && OFFSET_TIME_PATTERN.test(raw) ? raw : null,
          valueOffset: entry.valueOffset,
          valueCapacity: entry.count,
        });
      }
    }
  };

  const ifd0 = readIfd(bytes, tiffOffset, tiffOffset + ifd0Offset, littleEndian);
  ifd0.entries.forEach(collect);

  // Exif IFD (撮影日時が入る本命) をたどる。
  const exifPointer = ifd0.entries.find(
    (entry) => entry.tag === TAG_EXIF_IFD_POINTER && entry.type === TYPE_LONG,
  );
  if (exifPointer) {
    const exifIfdOffset = readUint32(bytes, exifPointer.valueOffset, littleEndian);
    if (exifIfdOffset !== null && exifIfdOffset >= 8) {
      readIfd(
        bytes,
        tiffOffset,
        tiffOffset + exifIfdOffset,
        littleEndian,
      ).entries.forEach(collect);
    }
  }

  // IFD1(サムネイル)にもDateTimeがある場合、本体と同時に補正する必要がある。
  if (ifd0.nextIfdOffset >= 8) {
    readIfd(
      bytes,
      tiffOffset,
      tiffOffset + ifd0.nextIfdOffset,
      littleEndian,
    ).entries.forEach((entry) => {
      if (entry.tag !== TAG_DATE_TIME || entry.type !== TYPE_ASCII) return;
      if (entry.count < DATE_TIME_LENGTH) return;
      const raw = readAscii(bytes, entry.valueOffset, entry.count);
      dateTimes.push({
        field: "DateTime",
        value: usableDateTime(raw),
        valueOffset: entry.valueOffset,
        valueCapacity: entry.count,
      });
    });
  }

  return { hasExif: true, dateTimes, offsetTimes };
}

function dateTimeFieldForTag(tag: number): DateTimeField | null {
  switch (tag) {
    case TAG_DATE_TIME_ORIGINAL:
      return "DateTimeOriginal";
    case TAG_DATE_TIME_DIGITIZED:
      return "DateTimeDigitized";
    case TAG_DATE_TIME:
      return "DateTime";
    default:
      return null;
  }
}

function offsetTimeFieldForTag(tag: number): DateTimeField | null {
  switch (tag) {
    case TAG_OFFSET_TIME_ORIGINAL:
      return "DateTimeOriginal";
    case TAG_OFFSET_TIME_DIGITIZED:
      return "DateTimeDigitized";
    case TAG_OFFSET_TIME:
      return "DateTime";
    default:
      return null;
  }
}

/** 1件分の上書き指示。 */
export interface DateTimePatch {
  valueOffset: number;
  valueCapacity: number;
  /** "YYYY:MM:DD HH:MM:SS" 形式であること。 */
  value: string;
}

/**
 * 日時フィールドを上書きした新しいバイト列を返す。入力は変更しない。
 *
 * 長さが変わらない上書きのみを行うため、JPEG構造・画素データは不変。
 * 不正な位置や長さの指示は無視する(壊すより落とす)。
 */
export function patchDateTimes(
  bytes: Uint8Array,
  patches: readonly DateTimePatch[],
): Uint8Array {
  const output = new Uint8Array(bytes);

  for (const patch of patches) {
    if (usableDateTime(patch.value) === null) continue;
    if (patch.valueCapacity < DATE_TIME_LENGTH) continue;
    if (patch.valueOffset < 0) continue;
    if (patch.valueOffset + patch.valueCapacity > output.length) continue;

    for (let index = 0; index < DATE_TIME_LENGTH; index += 1) {
      output[patch.valueOffset + index] = patch.value.charCodeAt(index);
    }
    // 確保領域の残りはNUL埋めして、古い値の断片が残らないようにする。
    for (
      let index = DATE_TIME_LENGTH;
      index < patch.valueCapacity;
      index += 1
    ) {
      output[patch.valueOffset + index] = 0x00;
    }
  }

  return output;
}

/**
 * 読み取り結果から「なぜ補正できないか」を判定する。
 * 補正可能なら null を返す。
 */
export function diagnoseReadProblem(
  bytes: Uint8Array,
  info: ExifDateTimeInfo,
): ExifReadProblem | null {
  if (!isJpeg(bytes)) return "not-jpeg";
  if (!info.hasExif) return "no-exif";
  if (info.dateTimes.length === 0) return "no-datetime";
  if (info.dateTimes.every((entry) => entry.value === null)) return "unreadable";
  return null;
}
