/**
 * 読み込んだ写真1枚に対する補正の組み立て。
 *
 * 「プレビュー表示」と「実際の書き込み」で同じ計画(CorrectionPlan)を使うことで、
 * 画面に出した結果と保存されるファイルが食い違わないようにしている。
 */

import {
  DATE_TIME_FIELD_LABELS,
  diagnoseReadProblem,
  patchDateTimes,
  readExifDateTimes,
  type DateTimeEntry,
  type DateTimeField,
  type ExifDateTimeInfo,
  type ExifReadProblem,
} from "./exif";
import {
  formatDisplayDateTime,
  parseExifDateTime,
  shiftExifDateTime,
} from "./time";

export interface LoadedPhoto {
  /** 同名ファイルを区別するための一意キー。 */
  id: string;
  fileName: string;
  byteSize: number;
  bytes: Uint8Array;
  info: ExifDateTimeInfo;
  /** 補正できない理由。補正可能なら null。 */
  problem: ExifReadProblem | null;
}

/** 補正できる写真かどうか。 */
export function isCorrectable(photo: LoadedPhoto): boolean {
  return photo.problem === null;
}

/**
 * 読み込んだバイト列から写真1件分の状態を作る。
 * EXIFが壊れていても例外にせず problem として持ち回る。
 */
export function loadPhoto(
  id: string,
  fileName: string,
  bytes: Uint8Array,
): LoadedPhoto {
  const info = readExifDateTimes(bytes);
  return {
    id,
    fileName,
    byteSize: bytes.length,
    bytes,
    info,
    problem: diagnoseReadProblem(bytes, info),
  };
}

/**
 * 一覧に出す代表日時。撮影日時を最優先し、無ければ順に代替する。
 * 基準写真方式の計算にもこの値を使う。
 */
export function primaryDateTime(info: ExifDateTimeInfo): string | null {
  const order: DateTimeField[] = [
    "DateTimeOriginal",
    "DateTimeDigitized",
    "DateTime",
  ];
  for (const field of order) {
    const entry = info.dateTimes.find(
      (item) => item.field === field && item.value !== null,
    );
    if (entry?.value) return entry.value;
  }
  return null;
}

/** 代表日時を画面表示用に整形する。読めない場合は "—"。 */
export function formatPrimaryDateTime(info: ExifDateTimeInfo): string {
  const value = primaryDateTime(info);
  if (value === null) return "—";
  const parsed = parseExifDateTime(value);
  return parsed === null ? "—" : formatDisplayDateTime(parsed);
}

export interface FieldChange {
  entry: DateTimeEntry;
  before: string;
  after: string;
}

export interface CorrectionPlan {
  changes: FieldChange[];
  /**
   * 補正すると4桁の年に収まらない等で書き込めなかったフィールド。
   * 1件でもあれば、その写真は保存対象から外す。
   */
  failedFields: DateTimeField[];
}

/**
 * 補正計画を組み立てる。ここではバイト列を触らない。
 *
 * @param fields 書き込み対象として選ばれたフィールド
 */
export function planCorrection(
  info: ExifDateTimeInfo,
  deltaSeconds: number,
  fields: readonly DateTimeField[],
): CorrectionPlan {
  const changes: FieldChange[] = [];
  const failedFields: DateTimeField[] = [];

  for (const entry of info.dateTimes) {
    if (!fields.includes(entry.field)) continue;
    if (entry.value === null) continue;

    const after = shiftExifDateTime(entry.value, deltaSeconds);
    if (after === null) {
      if (!failedFields.includes(entry.field)) failedFields.push(entry.field);
      continue;
    }
    changes.push({ entry, before: entry.value, after });
  }

  return { changes, failedFields };
}

/** 補正計画をバイト列に適用する。元の配列は変更しない。 */
export function applyCorrection(
  bytes: Uint8Array,
  plan: CorrectionPlan,
): Uint8Array {
  return patchDateTimes(
    bytes,
    plan.changes.map((change) => ({
      valueOffset: change.entry.valueOffset,
      valueCapacity: change.entry.valueCapacity,
      value: change.after,
    })),
  );
}

export type CorrectionStatus =
  | { kind: "ready"; plan: CorrectionPlan }
  | { kind: "unchanged" }
  | { kind: "blocked"; message: string };

/**
 * 写真1件の補正可否を判定する。UIの状態表示と保存処理で共用する。
 */
export function evaluateCorrection(
  photo: LoadedPhoto,
  deltaSeconds: number,
  fields: readonly DateTimeField[],
): CorrectionStatus {
  if (photo.problem !== null) {
    return { kind: "blocked", message: "補正できません" };
  }

  const plan = planCorrection(photo.info, deltaSeconds, fields);

  if (plan.failedFields.length > 0) {
    const names = plan.failedFields
      .map((field) => DATE_TIME_FIELD_LABELS[field])
      .join("・");
    return {
      kind: "blocked",
      message: `${names}が扱える範囲を超えます`,
    };
  }
  if (plan.changes.length === 0) {
    return { kind: "unchanged" };
  }
  if (deltaSeconds === 0) {
    return { kind: "unchanged" };
  }

  return { kind: "ready", plan };
}

/**
 * 補正後の代表日時をプレビュー用に整形する。
 * 補正できない場合は "—"。
 */
export function previewCorrectedDateTime(
  photo: LoadedPhoto,
  deltaSeconds: number,
): string {
  const value = primaryDateTime(photo.info);
  if (value === null) return "—";

  const shifted = shiftExifDateTime(value, deltaSeconds);
  if (shifted === null) return "—";

  const parsed = parseExifDateTime(shifted);
  return parsed === null ? "—" : formatDisplayDateTime(parsed);
}

/** バイト数を人が読める単位にする。 */
export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
