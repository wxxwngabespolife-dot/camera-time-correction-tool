// 公訴時効の期間と満了日の算出（刑事訴訟法第250条、第253条、第55条）。
//
// 【前提】ここで算出するのは、次の条件を置いた場合の目安である。
//   ・起算日は「犯罪行為が終つた時」（刑訴法第253条第1項）とし、報告書の犯罪日時の終期を用いる。
//     共犯があるときは最終の行為が終つた時から起算する（同条第2項）。
//   ・時効の停止事由（刑訴法第254条、第255条）は考慮しない。
//     公訴の提起、犯人が国外にいる期間、犯人が逃げ隠れしているため有効に起訴状の謄本の送達等が
//     できなかった期間は、いずれも時効の進行を停止させる。
//   ・時効期間の初日は算入する（刑訴法第55条第1項但書）。
//
// 継続犯・結果犯の起算点、科刑上一罪・併合罪の処理には別途検討を要する。
// 算出結果は確認の端緒として用い、最終判断は必ず条文に当たって行うこと。

import type { Crime, Severity } from "./crimes";
import { ageAt } from "./wareki";

export type Prescription = {
  /** 時効期間（年）。null は公訴時効の適用がないことを示す。 */
  years: number | null;
  /** 適用した条項。 */
  basis: string;
  /** 本則に加算した年数と、その理由。 */
  extensions: { years: number; reason: string }[];
  note?: string;
};

/** 刑訴法第250条第1項（人を死亡させた罪であって拘禁刑以上の刑に当たるもの）。 */
const fatalYears = (s: Severity): { years: number | null; basis: string } => {
  if (s.kind === "死刑")
    return {
      years: null,
      basis: "刑訴法第250条第1項柱書（人を死亡させた罪であって死刑に当たるものは公訴時効の適用がない）",
    };
  if (s.kind === "無期") return { years: 30, basis: "刑訴法第250条第1項第1号" };
  if (s.kind === "有期" && s.maxYears >= 20)
    return { years: 20, basis: "刑訴法第250条第1項第2号" };
  return { years: 10, basis: "刑訴法第250条第1項第3号" };
};

/** 刑訴法第250条第2項（人を死亡させた罪以外）。 */
const generalYears = (s: Severity): { years: number; basis: string } => {
  switch (s.kind) {
    case "死刑":
      return { years: 25, basis: "刑訴法第250条第2項第1号" };
    case "無期":
      return { years: 15, basis: "刑訴法第250条第2項第2号" };
    case "有期":
      if (s.maxYears >= 15) return { years: 10, basis: "刑訴法第250条第2項第3号" };
      if (s.maxYears >= 10) return { years: 7, basis: "刑訴法第250条第2項第4号" };
      if (s.maxYears >= 5) return { years: 5, basis: "刑訴法第250条第2項第5号" };
      return { years: 3, basis: "刑訴法第250条第2項第6号" };
    case "罰金":
      return { years: 3, basis: "刑訴法第250条第2項第6号" };
    case "拘留科料":
      return { years: 1, basis: "刑訴法第250条第2項第7号" };
  }
};

/**
 * 罪名から時効期間を求める。
 * victimBirthDate と crimeEndDate を渡すと、性犯罪について刑訴法第250条第4項の加算も算入する。
 */
export const prescriptionOf = (
  crime: Crime,
  opts: { victimBirthDate?: string; crimeEndDate?: string } = {},
): Prescription => {
  const base = crime.fatal ? fatalYears(crime.severity) : generalYears(crime.severity);
  const extensions: Prescription["extensions"] = [];

  if (base.years === null)
    return { years: null, basis: base.basis, extensions, note: crime.note };

  let years = base.years;

  if (crime.sexExtensionYears) {
    years += crime.sexExtensionYears;
    extensions.push({
      years: crime.sexExtensionYears,
      reason: "刑訴法第250条第3項（性犯罪の時効期間の加算）",
    });

    // 第4項: 被害者が18歳未満である間に犯された場合、18歳に達する日までの期間を加算する。
    const { victimBirthDate, crimeEndDate } = opts;
    if (victimBirthDate && crimeEndDate) {
      const ageAtCrime = ageAt(victimBirthDate, crimeEndDate);
      if (ageAtCrime !== null && ageAtCrime < 18) {
        const add = 18 - ageAtCrime;
        extensions.push({
          years: add,
          reason: `刑訴法第250条第4項（犯行時${ageAtCrime}歳。18歳に達する日までの期間を加算。日単位の端数は要確認）`,
        });
        years += add;
      }
    }
  }

  return { years, basis: base.basis, extensions, note: crime.note };
};

/** 日付にN年を加える。2月29日は2月28日に丸める。 */
const addYears = (iso: string, years: number): string => {
  const [y, m, d] = iso.split("-").map(Number);
  const ty = y + years;
  const lastDay = new Date(Date.UTC(ty, m, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return `${String(ty).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

const daysBetween = (fromIso: string, toIso: string): number =>
  Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86400000);

export type PrescriptionStatus = {
  prescription: Prescription;
  /** 起算日（犯罪行為が終つた日）。 */
  startDate: string;
  /** 満了日。時効の適用がないときは null。 */
  expiryDate: string | null;
  /** 基準日から満了日までの残日数。満了済みなら負の値。 */
  remainingDays: number | null;
  expired: boolean;
};

/**
 * 満了日を求める。
 * 時効期間の初日を算入するため（刑訴法第55条第1項但書）、
 * 満了日は「起算日のN年後の応当日の前日」となる。
 */
export const prescriptionStatus = (
  crime: Crime,
  startDate: string,
  today: string,
  opts: { victimBirthDate?: string } = {},
): PrescriptionStatus | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
  const prescription = prescriptionOf(crime, {
    victimBirthDate: opts.victimBirthDate,
    crimeEndDate: startDate,
  });
  if (prescription.years === null)
    return {
      prescription,
      startDate,
      expiryDate: null,
      remainingDays: null,
      expired: false,
    };
  const anniversary = addYears(startDate, prescription.years);
  const expiryDate = addDays(anniversary, -1);
  const remainingDays = daysBetween(today, expiryDate);
  return {
    prescription,
    startDate,
    expiryDate,
    remainingDays,
    expired: remainingDays < 0,
  };
};

const addDays = (iso: string, days: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
