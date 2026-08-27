// 被疑事実の要旨の組み立て。
//
// 被疑事実は構成要件に対応していなければならず、要素が1つ欠けただけで書類が戻る。
// 罪名ごとの定型文に構成要件要素を差し込み、欠落を検出できる形にする。
//
// 生成される文はあくまで骨格である。事案の具体的事実に合わせた加除は必須で、
// 特に未遂・共犯・罪数の処理は起案者が判断する。

import type { Crime } from "./crimes";
import { formatCrimePeriod } from "./wareki";
import type { Report } from "./domain";

/** 定型文の {スロット} を埋める値の集合。 */
export type FactSlots = Record<string, string>;

const filled = (s: string | undefined) => (s ?? "").trim().length > 0;

/** 報告書の入力から自動で決まるスロット（日時・場所・被害者・共謀）。 */
export const derivedSlots = (r: Report): FactSlots => {
  const period = formatCrimePeriod(r.crimeFrom, r.crimeTo, r.crimeApprox);
  const victims = r.people.filter((p) => p.role === "被害者" && filled(p.name));
  const named = r.suspects.filter((s) => filled(s.name));
  return {
    日時: period,
    場所: r.crimePlace.trim().replace(/\n+/g, ""),
    被害者: victims.map((v) => v.name.trim()).join("及び"),
    共謀: named.length > 1 ? "共謀の上、" : "",
  };
};

/** 「被疑者は、」を複数被疑者向けに直す。共謀があるときは「被疑者両名は、」等。 */
const suspectHead = (r: Report): string => {
  const n = r.suspects.filter((s) => filled(s.name)).length;
  if (n <= 1) return "被疑者は、";
  if (n === 2) return "被疑者両名は、";
  return `被疑者${n}名は、`;
};

export type ComposedFact = {
  text: string;
  /** 未入力のまま残った必須スロット。 */
  missing: { slot: string; label: string }[];
};

/**
 * 犯罪事実を組み立てる。
 * 未入力のスロットは【項目名】として残し、どこを埋めるべきか一目で分かるようにする。
 */
export const composeFact = (
  crime: Crime,
  r: Report,
  slots: FactSlots,
  opts: { attempt?: boolean } = {},
): ComposedFact => {
  const all: FactSlots = { ...derivedSlots(r), ...slots };
  const missing: ComposedFact["missing"] = [];

  const labelOf = (slot: string) =>
    crime.elements.find((e) => e.slot === slot)?.label ??
    ({ 日時: "犯罪日時", 場所: "犯罪場所", 被害者: "被害者" }[slot] ?? slot);

  let text = crime.factTemplate.replace(/\{(.+?)\}/g, (_whole, rawSlot: string) => {
    const slot = rawSlot.trim();
    const value = (all[slot] ?? "").trim();
    if (value) return value;

    // 任意の要素と、値が空でよい「共謀」は、そのまま詰めて出力する。
    const element = crime.elements.find((e) => e.slot === slot);
    if (slot === "共謀") return "";
    if (element && !element.required) return "";

    missing.push({ slot, label: labelOf(slot) });
    return `【${labelOf(slot)}】`;
  });

  // 先頭の「被疑者は、」を人数に応じて置き換える。
  text = text.replace(/^被疑者は、/, suspectHead(r));

  if (opts.attempt)
    text = text.replace(/ものである。$/, "ものであるが、その目的を遂げなかったものである。");

  // 差し込みの結果生じた読点の重なりを整える。
  text = text.replace(/、+/g, "、").replace(/、。/g, "。");

  return { text, missing };
};

/** 構成要件要素のうち、必須で未入力のもの。疎明審査から参照する。 */
export const missingElements = (crime: Crime, slots: FactSlots) =>
  crime.elements.filter((e) => e.required && !filled(slots[e.slot]));
