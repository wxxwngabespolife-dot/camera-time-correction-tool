// 文字起こしに含まれ得る個人特定情報の検知とマスク。
// 検知は補助機能であり、全ての個人情報を完全に検知するものではない。

export const maskKinds = [
  "メールアドレス",
  "電話番号",
  "生年月日",
  "住所",
  "車両番号",
  "氏名",
  "番号",
] as const;
export type MaskKind = (typeof maskKinds)[number];
export type MaskCount = Partial<Record<MaskKind, number>>;

// 役職・続柄など、氏名として伏せると報告書が読めなくなる語。
const ROLE_WORDS = [
  "店長","係長","課長","署長","部長","次長","主任","隊長","班長","社長","会長",
  "校長","館長","院長","駅長","先生","職員","担当","係員","隊員","責任者","管理人",
  "運転手","目撃者","関係者","通行人","近隣","住民","家族","本人","相手","警察官",
  "巡査","巡査長","巡査部長","警部補","警部","警視","消防","救急","被害","被疑",
  "参考人","通報者","申告者","立会","立会人","患者","お客","お客様","従業員","店員",
];
const isRole = (s: string) => ROLE_WORDS.some((w) => s === w || s.endsWith(w));

type Rule = { kind: MaskKind; re: RegExp; keep?: (m: string) => boolean };

// 適用順は前方の規則が優先される。広い規則ほど後ろに置く。
const RULES: Rule[] = [
  {
    kind: "メールアドレス",
    re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  },
  {
    // 生年月日は「生」「生まれ」が付くものだけ。事案の発生日は残す。
    kind: "生年月日",
    re: /(?:大正|昭和|平成|令和|\d{4})\s?\d{1,2}\s?年\s?\d{1,2}\s?月\s?\d{1,2}\s?日生(?:まれ)?/g,
  },
  {
    kind: "電話番号",
    re: /0\d{1,4}-\d{1,4}-\d{3,4}|0\d{9,10}/g,
  },
  {
    // 丁目・番・号など地番を伴うものだけを住所とみなす。
    kind: "住所",
    re: /[一-龥ァ-ヶA-Za-z]{1,10}(?:市|区|町|村)[^\s、。「」]{0,15}?\d{1,4}(?:丁目|番地|番|号)[^\s、。「」]{0,12}/g,
  },
  {
    kind: "車両番号",
    re: /[一-龥]{2,4}\s?\d{2,3}\s?[あ-んア-ン]\s?\d{1,4}(?:-\d{1,4})?/g,
  },
  {
    // 「さん」「氏」等が続く人名らしい表記。役職語は除く。
    kind: "氏名",
    re: /(?:[一-龥]{2,4}|[ァ-ヶー]{2,8})(?:[ 　]?(?:[一-龥]{2,4}|[ァ-ヶー]{2,8}))?(?=さん|氏|様|くん|君|ちゃん)/g,
    keep: isRole,
  },
  {
    kind: "番号",
    re: /\d{12,16}/g,
  },
];

/** 個人特定情報らしい表記を〔種別〕へ置換し、種別ごとの件数を返す。 */
export function maskText(input: string): { text: string; counts: MaskCount } {
  const counts: MaskCount = {};
  let text = input;
  for (const rule of RULES) {
    text = text.replace(rule.re, (m) => {
      if (rule.keep?.(m)) return m;
      counts[rule.kind] = (counts[rule.kind] ?? 0) + 1;
      return `〔${rule.kind}〕`;
    });
  }
  return { text, counts };
}

/** マスク対象として検知した種別を返す（置換は行わない）。 */
export function detectSensitive(input: string): MaskKind[] {
  const { counts } = maskText(input);
  return maskKinds.filter((k) => (counts[k] ?? 0) > 0);
}

/** 件数を「電話番号1件、氏名2件」の形にまとめる。 */
export function formatMaskCounts(counts: MaskCount): string {
  const parts = maskKinds
    .filter((k) => (counts[k] ?? 0) > 0)
    .map((k) => `${k}${counts[k]}件`);
  return parts.length ? parts.join("、") : "なし";
}

/** 二つの集計を合算する。 */
export function mergeMaskCounts(a: MaskCount, b: MaskCount): MaskCount {
  const out: MaskCount = { ...a };
  for (const k of maskKinds) {
    if (b[k]) out[k] = (out[k] ?? 0) + (b[k] as number);
  }
  return out;
}
