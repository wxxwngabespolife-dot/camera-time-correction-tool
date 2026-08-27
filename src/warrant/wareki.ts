// 捜査書類の日付表記（和暦）と年齢計算。
// 令状請求書類は和暦表記が原則である一方、入力はISO日付（YYYY-MM-DD）で受けるため、
// 双方向の変換をここに集約する。

export type EraName = "令和" | "平成" | "昭和" | "大正" | "明治";

type Era = { name: EraName; start: string };

// 改元日（グレゴリオ暦）。新しい元号を先頭に置き、先頭から順に該当判定する。
const ERAS: Era[] = [
  { name: "令和", start: "2019-05-01" },
  { name: "平成", start: "1989-01-08" },
  { name: "昭和", start: "1926-12-25" },
  { name: "大正", start: "1912-07-30" },
  { name: "明治", start: "1868-10-23" },
];

export type Wareki = { era: EraName; year: number; month: number; day: number };

const isIsoDate = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso);

/** ISO日付を和暦に分解する。明治より前の日付は変換できないため null を返す。 */
export const toWareki = (iso: string): Wareki | null => {
  if (!isIsoDate(iso)) return null;
  const era = ERAS.find((e) => iso >= e.start);
  if (!era) return null;
  const [y, m, d] = iso.split("-").map(Number);
  return {
    era: era.name,
    year: y - Number(era.start.slice(0, 4)) + 1,
    month: m,
    day: d,
  };
};

/** 「令和4年1月27日」形式。元年は「元年」と表記する。 */
export const formatWarekiDate = (iso: string): string => {
  const w = toWareki(iso);
  if (!w) return "";
  return `${w.era}${w.year === 1 ? "元" : w.year}年${w.month}月${w.day}日`;
};

/** 「令和4年1月」形式。月までの表記を求められる欄で使う。 */
export const formatWarekiMonth = (iso: string): string => {
  const w = toWareki(iso);
  if (!w) return "";
  return `${w.era}${w.year === 1 ? "元" : w.year}年${w.month}月`;
};

/** 和暦表記文字列をISO日付に戻す。「令和4年1月27日」「令和元年5月1日」に対応。 */
export const parseWareki = (text: string): string | null => {
  const m = text
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .match(/(令和|平成|昭和|大正|明治)\s*(元|\d{1,2})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (!m) return null;
  const era = ERAS.find((e) => e.name === m[1]);
  if (!era) return null;
  const year = m[2] === "元" ? 1 : Number(m[2]);
  const month = Number(m[3]);
  const day = Number(m[4]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const gy = Number(era.start.slice(0, 4)) + year - 1;
  const iso = `${String(gy).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  // 改元日より前の日付を新元号で書いた表記（例: 令和元年4月30日）は不正とする。
  return iso >= era.start ? iso : null;
};

/** 「午後6時23分」形式。24時制のHH:mmを受け取る。 */
export const formatTimeJa = (hhmm: string): string => {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return "";
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return "";
  if (h === 0) return min === 0 ? "午前0時" : `午前0時${min}分`;
  if (h === 12) return min === 0 ? "正午" : `午後0時${min}分`;
  const gogo = h > 12;
  const h12 = gogo ? h - 12 : h;
  return `${gogo ? "午後" : "午前"}${h12}時${min === 0 ? "" : `${min}分`}`;
};

export type DateTimeInput = { date: string; time: string };

/** 「令和4年1月27日午後6時23分頃」。時刻が無ければ日付だけを返す。 */
export const formatDateTimeJa = (dt: DateTimeInput, approx = true): string => {
  const d = formatWarekiDate(dt.date);
  if (!d) return "";
  const t = formatTimeJa(dt.time);
  if (!t) return d;
  return `${d}${t}${approx ? "頃" : ""}`;
};

/**
 * 犯罪日時の表記を組み立てる。
 * 終期が無ければ時点表記、同日なら「同日」で受け、日を跨ぐなら日付から書く。
 */
export const formatCrimePeriod = (
  from: DateTimeInput,
  to: DateTimeInput,
  approx = true,
): string => {
  const head = formatDateTimeJa(from, approx);
  if (!head) return "";
  if (!to.date && !to.time) return head;
  const sameDay = !to.date || to.date === from.date;
  const tail = sameDay
    ? formatTimeJa(to.time)
      ? `同日${formatTimeJa(to.time)}${approx ? "頃" : ""}`
      : ""
    : formatDateTimeJa(to, approx);
  if (!tail) return head;
  return `${head}から${tail}までの間`;
};

/** 基準日時点の満年齢。誕生日前なら1歳引く。 */
export const ageAt = (birthIso: string, atIso: string): number | null => {
  if (!isIsoDate(birthIso) || !isIsoDate(atIso) || birthIso > atIso) return null;
  const [by, bm, bd] = birthIso.split("-").map(Number);
  const [ay, am, ad] = atIso.split("-").map(Number);
  let age = ay - by;
  if (am < bm || (am === bm && ad < bd)) age -= 1;
  return age;
};

/** 「昭和52年12月6日生（44歳）」形式。基準日は犯行日又は書類作成日を渡す。 */
export const formatBirthWithAge = (birthIso: string, atIso: string): string => {
  const d = formatWarekiDate(birthIso);
  if (!d) return "";
  const age = ageAt(birthIso, atIso);
  return age === null ? `${d}生` : `${d}生（${age}歳）`;
};

/** 今日のISO日付。 */
export const todayIso = (): string => new Date().toISOString().slice(0, 10);
