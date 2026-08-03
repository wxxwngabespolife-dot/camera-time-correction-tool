/**
 * EXIF日時の計算。
 *
 * EXIFの日時はタイムゾーンを持たない「素の壁時計時刻」なので、
 * ローカルタイムゾーンやサマータイムを一切介在させずに計算する必要がある。
 * ここでは内部的にUTCとして扱うことで、環境依存の変換を完全に排除している。
 */

export interface NaiveDateTime {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
}

const EXIF_PATTERN = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;

/** EXIF形式 "YYYY:MM:DD HH:MM:SS" を解析する。実在しない日付は null。 */
export function parseExifDateTime(text: string): NaiveDateTime | null {
  return parseWithPattern(text, EXIF_PATTERN);
}

/**
 * `<input type="datetime-local">` の値 "YYYY-MM-DDTHH:MM[:SS]" を解析する。
 * 秒が省略された場合は 0 とみなす。
 */
export function parseInputDateTime(text: string): NaiveDateTime | null {
  return parseWithPattern(text, INPUT_PATTERN);
}

function parseWithPattern(text: string, pattern: RegExp): NaiveDateTime | null {
  const match = pattern.exec(text.trim());
  if (!match) return null;

  const candidate: NaiveDateTime = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: match[6] === undefined ? 0 : Number(match[6]),
  };

  // 2月30日のような桁は合うが実在しない日付を弾く。
  return isRealDateTime(candidate) ? candidate : null;
}

/** カレンダー上に実在する日時かどうか。 */
export function isRealDateTime(value: NaiveDateTime): boolean {
  if (value.year < 1 || value.year > 9999) return false;
  if (value.month < 1 || value.month > 12) return false;
  if (value.day < 1 || value.day > 31) return false;
  if (value.hour > 23 || value.minute > 59 || value.second > 59) return false;

  const roundTripped = fromEpochSeconds(toEpochSeconds(value));
  return (
    roundTripped.year === value.year &&
    roundTripped.month === value.month &&
    roundTripped.day === value.day &&
    roundTripped.hour === value.hour &&
    roundTripped.minute === value.minute &&
    roundTripped.second === value.second
  );
}

/**
 * UTC基準の通算秒へ変換する。
 * タイムゾーン変換を挟まないための内部表現であり、実時刻の意味は持たない。
 */
export function toEpochSeconds(value: NaiveDateTime): number {
  const milliseconds = Date.UTC(
    value.year,
    value.month - 1,
    value.day,
    value.hour,
    value.minute,
    value.second,
  );
  const date = new Date(milliseconds);
  // Date.UTC は 0-99 年を 1900 年代に読み替えるので、明示的に戻す。
  if (value.year >= 0 && value.year < 100) {
    date.setUTCFullYear(value.year);
  }
  return Math.floor(date.getTime() / 1000);
}

export function fromEpochSeconds(seconds: number): NaiveDateTime {
  const date = new Date(seconds * 1000);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
  };
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

/** EXIF形式 "YYYY:MM:DD HH:MM:SS" に整形する。 */
export function formatExifDateTime(value: NaiveDateTime): string {
  return (
    `${pad(value.year, 4)}:${pad(value.month, 2)}:${pad(value.day, 2)} ` +
    `${pad(value.hour, 2)}:${pad(value.minute, 2)}:${pad(value.second, 2)}`
  );
}

/** 画面表示用 "YYYY-MM-DD HH:MM:SS" に整形する。 */
export function formatDisplayDateTime(value: NaiveDateTime): string {
  return (
    `${pad(value.year, 4)}-${pad(value.month, 2)}-${pad(value.day, 2)} ` +
    `${pad(value.hour, 2)}:${pad(value.minute, 2)}:${pad(value.second, 2)}`
  );
}

/**
 * EXIF日時文字列に秒数を加減した結果を返す。
 * 入力が解析できない、または結果が表現範囲外なら null。
 */
export function shiftExifDateTime(
  text: string,
  deltaSeconds: number,
): string | null {
  const parsed = parseExifDateTime(text);
  if (parsed === null) return null;

  const shifted = fromEpochSeconds(toEpochSeconds(parsed) + deltaSeconds);
  // 4桁で表現できない年になった場合は補正結果を書き込まない。
  if (shifted.year < 1 || shifted.year > 9999) return null;

  return formatExifDateTime(shifted);
}

/** 補正量の入力値。符号と各単位を分けて保持する。 */
export interface TimeOffsetInput {
  sign: 1 | -1;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export const ZERO_OFFSET: TimeOffsetInput = {
  sign: 1,
  days: 0,
  hours: 0,
  minutes: 0,
  seconds: 0,
};

const SECONDS_PER_DAY = 86400;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_MINUTE = 60;

export function offsetToSeconds(offset: TimeOffsetInput): number {
  const magnitude =
    offset.days * SECONDS_PER_DAY +
    offset.hours * SECONDS_PER_HOUR +
    offset.minutes * SECONDS_PER_MINUTE +
    offset.seconds;
  return offset.sign * magnitude;
}

export function secondsToOffset(totalSeconds: number): TimeOffsetInput {
  const sign: 1 | -1 = totalSeconds < 0 ? -1 : 1;
  let remaining = Math.abs(totalSeconds);

  const days = Math.floor(remaining / SECONDS_PER_DAY);
  remaining -= days * SECONDS_PER_DAY;
  const hours = Math.floor(remaining / SECONDS_PER_HOUR);
  remaining -= hours * SECONDS_PER_HOUR;
  const minutes = Math.floor(remaining / SECONDS_PER_MINUTE);
  remaining -= minutes * SECONDS_PER_MINUTE;

  return { sign, days, hours, minutes, seconds: remaining };
}

/** 補正量を "+1日 2時間 30分" のような日本語で表す。 */
export function formatOffset(totalSeconds: number): string {
  if (totalSeconds === 0) return "±0秒";

  const offset = secondsToOffset(totalSeconds);
  const parts: string[] = [];
  if (offset.days > 0) parts.push(`${offset.days}日`);
  if (offset.hours > 0) parts.push(`${offset.hours}時間`);
  if (offset.minutes > 0) parts.push(`${offset.minutes}分`);
  if (offset.seconds > 0) parts.push(`${offset.seconds}秒`);

  return `${offset.sign < 0 ? "-" : "+"}${parts.join(" ")}`;
}

/**
 * 基準写真方式の補正量を求める。
 *
 * カメラが記録した日時と、その瞬間の正しい日時の差を取り、
 * 「すべての写真に等しく効いているズレ」として他の写真にも適用する。
 */
export function computeDeltaSeconds(
  recorded: NaiveDateTime,
  actual: NaiveDateTime,
): number {
  return toEpochSeconds(actual) - toEpochSeconds(recorded);
}

/**
 * タイムゾーン差 ("+09:00" → "+00:00" など) を秒に直す。
 * 書式不正なら null。
 */
export function parseUtcOffset(text: string): number | null {
  const match = /^([+-])(\d{2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;

  const hours = Number(match[2]);
  const minutes = Number(match[3]);
  if (hours > 23 || minutes > 59) return null;

  const sign = match[1] === "-" ? -1 : 1;
  return sign * (hours * SECONDS_PER_HOUR + minutes * SECONDS_PER_MINUTE);
}
