// 発話文の分類と、報告書に必要な要素（時刻・事案区分・未処理事項等）の抽出。

import {
  isBackchannel,
  splitSentences,
  stripFillers,
  tidy,
} from "./normalize";
import type { Utterance } from "./transcript";

export const sections = [
  "occurrence",
  "action",
  "finding",
  "status",
  "pending",
  "decision",
  "risk",
] as const;
export type Section = (typeof sections)[number];

export const sectionLabels: Record<Section, string> = {
  occurrence: "覚知・発生",
  action: "実施した措置",
  finding: "判明事項",
  status: "現在の状況",
  pending: "未処理事項・今後の対応",
  decision: "上司の指示・判断を要する事項",
  risk: "特異事項・留意点",
};

/** 文単位に分解した文字起こし。報告書の各行はここから作る。 */
export type Line = {
  /** 通し番号（根拠表示用）。 */
  no: number;
  /** 元の発話番号。 */
  uIndex: number;
  speaker: string;
  stamp: string;
  /** 本文から抽出した事案時刻（HH:MM）。無ければ空文字。 */
  clock: string;
  /** つなぎ言葉を除いた本文。 */
  text: string;
  section: Section | "other";
  /** 分類の手掛かりになった語。 */
  hits: string[];
};

type Keyword = [word: string, weight: number];

// 分類キーワード。重み2は決定的な手掛かり、1は補助的な手掛かり。
const KEYWORDS: Record<Section, Keyword[]> = {
  occurrence: [
    ["110番", 2], ["119番", 2], ["入電", 2], ["指令", 2], ["通報", 2],
    ["覚知", 2], ["認知", 2], ["臨場要請", 2], ["要請があ", 2], ["届出", 2],
    ["発生した", 2], ["発生し", 2], ["受理", 2], ["相談を受け", 2],
    ["事案", 1], ["連絡があ", 2], ["呼ばれ", 1], ["依頼があ", 2],
  ],
  action: [
    ["臨場", 2], ["実況見分", 2], ["現場鑑識", 2], ["採取", 2], ["撮影", 2],
    ["押収", 2], ["領置", 2], ["聴取", 2], ["手配", 2], ["照会", 2],
    ["検索", 2], ["交付", 2], ["立会", 2], ["引き継", 2], ["引継", 2],
    ["搬送", 2], ["保護", 2], ["確保", 2], ["実施", 2], ["措置", 2],
    ["対応した", 2], ["指紋", 1], ["足跡", 1], ["DNA", 1], ["印象", 1],
    ["写真", 1], ["到着", 2], ["出動", 2], ["連絡した", 2], ["報告した", 2],
    ["作成した", 2], ["確認した", 2], ["回収", 2], ["封入", 2], ["返却", 2],
    ["引き揚げ", 2], ["引揚", 2], ["撤収", 2], ["帰署", 2],
  ],
  finding: [
    ["判明", 2], ["特定", 2], ["該当", 2], ["ヒット", 2], ["一致", 2],
    ["検出", 2], ["結果", 2], ["判定", 2], ["陰性", 2], ["陽性", 2],
    ["発見", 2], ["見当たら", 2], ["確認できた", 2], ["分かった", 1],
    ["わかった", 1], ["とのこと", 1], ["だった", 1],
  ],
  status: [
    ["現在", 2], ["現時点", 2], ["継続中", 2], ["進行中", 2], ["待ち", 2],
    ["保留", 2], ["係属", 2], ["未定", 2], ["中である", 2], ["状況", 1],
  ],
  pending: [
    ["今後", 2], ["これから", 2], ["明日", 2], ["明後日", 2], ["後日", 2],
    ["予定", 2], ["必要があ", 2], ["未了", 2], ["未実施", 2], ["未処理", 2],
    ["残り", 2], ["残っ", 2], ["追って", 2], ["次回", 2], ["つもり", 2],
    ["しなければ", 2], ["したい", 2], ["送致", 1], ["提出", 1], ["まだ", 2],
    ["改めて", 2], ["来週", 2], ["来月", 2], ["月末", 2], ["本日中", 2],
    ["今日中", 2], ["週内", 2], ["至急", 1], ["速やか", 1],
  ],
  decision: [
    ["判断", 2], ["指示", 2], ["決裁", 2], ["承認", 2], ["許可", 2],
    ["伺い", 2], ["伺って", 2], ["相談", 2], ["方針", 2], ["上申", 2],
    ["お願いした", 2], ["いただきた", 2], ["よろしいでしょうか", 2],
    ["いいでしょうか", 2], ["どうしましょう", 2], ["どうすれば", 2],
    ["ご確認", 2], ["ご判断", 2], ["確認していただ", 2], ["決めていただ", 2],
    ["要否", 2], ["可否", 2], ["係長", 1], ["課長", 1], ["署長", 1], ["上司", 1],
  ],
  risk: [
    ["懸念", 2], ["恐れ", 2], ["おそれ", 2], ["危険", 2], ["苦情", 2],
    ["クレーム", 2], ["抗議", 2], ["マスコミ", 2], ["報道", 2], ["取材", 2],
    ["けが", 2], ["負傷", 2], ["救急", 2], ["トラブル", 2], ["紛失", 2],
    ["破損", 2], ["汚損", 2], ["漏えい", 2], ["漏洩", 2], ["誤り", 2],
    ["間違い", 2], ["ミス", 2], ["不備", 2], ["遅延", 2], ["間に合わ", 2],
    ["困難", 2], ["再発", 2], ["拒否", 2], ["抵抗", 2], ["特異", 2],
    ["問題", 1], ["注意", 1], ["可能性", 1],
  ],
};

// 同点時の優先順位。上司が見落としてはならない項目を上位に置く。
const PRIORITY: Section[] = [
  "decision",
  "risk",
  "pending",
  "action",
  "finding",
  "occurrence",
  "status",
];

// 「まだ〜していない」は未処理。「〜できませんでした」は済んだ結果なので判明事項。
const NOT_YET =
  /(?:していない|していません(?!でした)|できていない|できません(?!でした)|未実施|未了|未処理|終わっていない|まだ.{0,10}(?:ない|ません))/;
const PAST_NEGATIVE = /(?:ませんでした|なかった|できず)/;

// 問いかけ。相手への確認であって、報告本文の事実ではない。
const QUESTION =
  /(?:ですか|ますか|でしたか|ましたか|でしょうか|ませんか|ますでしょうか)[。、]?$|[?？]\s*$/;

/** 事案区分の推定に使う語彙。 */
const INCIDENT_TYPES: [label: string, words: string[]][] = [
  ["交通事故", ["交通事故", "人身事故", "物損事故", "追突", "ひき逃げ", "衝突"]],
  ["窃盗", ["窃盗", "万引き", "空き巣", "車上ねらい", "自転車盗", "盗まれ", "被害品"]],
  ["侵入窃盗", ["侵入窃盗", "住居侵入", "こじ開け", "侵入"]],
  ["傷害・暴行", ["傷害", "暴行", "けんか", "殴ら", "暴れ"]],
  ["器物損壊", ["器物損壊", "落書き", "壊さ", "割ら"]],
  ["詐欺", ["詐欺", "特殊詐欺", "オレオレ", "還付金", "架空請求"]],
  ["変死", ["変死", "死体", "検視"]],
  ["火災", ["火災", "放火", "火事", "焼損"]],
  ["行方不明", ["行方不明", "家出", "所在不明"]],
  ["DV・ストーカー", ["DV", "ストーカー", "つきまとい", "配偶者暴力"]],
  ["遺失・拾得", ["遺失", "拾得", "落とし物", "忘れ物"]],
  ["保護", ["保護", "酩酊", "徘徊"]],
  ["苦情対応", ["苦情", "クレーム", "要望", "相談"]],
  ["現場鑑識", ["現場鑑識", "実況見分", "指紋採取", "足跡", "DNA採取", "鑑識活動"]],
  ["鑑定嘱託", ["鑑定嘱託", "鑑定", "嘱託書"]],
  ["被疑者鑑識", ["被疑者鑑識", "被疑者写真", "指掌紋"]],
];

const pad = (n: number) => String(n).padStart(2, "0");

/** 本文中の日本語時刻表現を HH:MM へ正規化して先頭の1件を返す。 */
export function extractClock(text: string): string {
  const patterns: [RegExp, (m: RegExpMatchArray) => [number, number] | null][] = [
    [
      /(午前|午後)?\s?(\d{1,2})\s?時\s?(\d{1,2})\s?分/,
      (m) => [toHour(m[1], Number(m[2])), Number(m[3])],
    ],
    [/(午前|午後)?\s?(\d{1,2})\s?時半/, (m) => [toHour(m[1], Number(m[2])), 30]],
    [
      /(午前|午後)?\s?(\d{1,2})\s?時(?![間半])/,
      (m) => [toHour(m[1], Number(m[2])), 0],
    ],
    [
      /(?:^|[^\d:])(\d{1,2}):(\d{2})(?![:\d])/,
      (m) => [Number(m[1]), Number(m[2])],
    ],
  ];
  for (const [re, pick] of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const hm = pick(m);
    if (!hm) continue;
    const [h, mi] = hm;
    if (h > 23 || mi > 59) continue;
    return `${pad(h)}:${pad(mi)}`;
  }
  return "";
}

function toHour(ampm: string | undefined, h: number): number {
  if (ampm === "午後" && h < 12) return h + 12;
  if (ampm === "午前" && h === 12) return 0;
  return h;
}

/** 文を分類し、手掛かりになった語を併せて返す。 */
export function classify(text: string): { section: Section | "other"; hits: string[] } {
  const scores: Record<string, number> = {};
  const hits: Record<string, string[]> = {};
  for (const s of sections) {
    let score = 0;
    const found: string[] = [];
    for (const [word, weight] of KEYWORDS[s]) {
      if (text.includes(word)) {
        score += weight;
        found.push(word);
      }
    }
    scores[s] = score;
    hits[s] = found;
  }
  // 問いかけは、上司へ判断を求めるものだけを採用し、他は本文へ入れない。
  if (QUESTION.test(text)) {
    return hits.decision.length
      ? { section: "decision", hits: hits.decision }
      : { section: "other", hits: [] };
  }
  if (PAST_NEGATIVE.test(text)) {
    // 「採取できませんでした」は不奏功の結果であり、措置でも未処理でもない。
    scores.finding += 4;
    scores.action = Math.max(0, scores.action - 2);
    scores.pending = 0;
    hits.finding = [...hits.finding, "不奏功表現"];
  } else if (NOT_YET.test(text)) {
    scores.action = 0;
    scores.pending += 3;
    hits.pending = [...hits.pending, "未実施表現"];
  }

  let best: Section | "other" = "other";
  let bestScore = 0;
  for (const s of PRIORITY) {
    if (scores[s] > bestScore) {
      best = s;
      bestScore = scores[s];
    }
  }
  return { section: best, hits: best === "other" ? [] : hits[best] };
}

/** 発話配列を文単位の Line へ展開し、分類まで済ませる。 */
export function toLines(utterances: Utterance[]): Line[] {
  const out: Line[] = [];
  for (const u of utterances) {
    if (isBackchannel(u.text)) continue;
    for (const sentence of splitSentences(u.text)) {
      const text = tidy(stripFillers(sentence));
      if (!text || text.length < 3) continue;
      const { section, hits } = classify(text);
      out.push({
        no: out.length + 1,
        uIndex: u.index,
        speaker: u.speaker,
        stamp: u.stamp,
        clock: extractClock(text),
        text,
        section,
        hits,
      });
    }
  }
  return out;
}

/** 事案区分を推定する。該当語が無い場合は空文字。 */
export function detectIncidentType(text: string): string {
  let best = "";
  let bestScore = 0;
  for (const [label, words] of INCIDENT_TYPES) {
    const score = words.reduce(
      (a, w) => a + (text.split(w).length - 1) * (w.length >= 4 ? 2 : 1),
      0,
    );
    if (score > bestScore) {
      best = label;
      bestScore = score;
    }
  }
  return best;
}

const PLACE_PATTERNS: RegExp[] = [
  /(?:場所は|現場は)([^。、]{2,30})/,
  /([^。、\s]{2,20}?(?:交差点|駅前|駅|公園|路上|店舗|コンビニエンスストア|コンビニ|駐車場|マンション|アパート|住宅|事務所|工場|倉庫|病院|学校|校内|河川敷|橋|付近))(?:において|にて|で|の)/,
  /([^。、\s]{2,20}?(?:市|区|町|村)[^。、\s]{0,15}?)(?:において|にて|で)/,
];

/** 発生場所らしい表記を1件だけ拾う。 */
export function extractPlace(lines: Line[]): string {
  for (const l of lines) {
    for (const re of PLACE_PATTERNS) {
      const m = l.text.match(re);
      if (m?.[1]) return m[1].trim();
    }
  }
  return "";
}

export type PendingItem = {
  text: string;
  /** 抽出できた期限表現。無ければ空文字。 */
  due: string;
  /** 抽出できた担当。無ければ空文字。 */
  owner: string;
  no: number;
};

const DUE_PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/(\d{1,2})月(\d{1,2})日まで/, (m) => `${m[1]}月${m[2]}日まで`],
  [/(\d{1,2})月(\d{1,2})日/, (m) => `${m[1]}月${m[2]}日`],
  [/(本日中|今日中)/, () => "本日中"],
  [/(明後日)/, () => "明後日"],
  [/(明日)/, () => "明日"],
  [/(今週中|週内)/, () => "今週中"],
  [/(来週)/, () => "来週"],
  [/(月末|月〆|月締)/, () => "月末"],
  [/(来月)/, () => "来月"],
  [/(至急|速やか)/, () => "至急"],
  [/(後日)/, () => "後日"],
];

// 「係員B」「A係員」「山田さん」「係長」のいずれの書き方でも担当を拾う。
const ROLES =
  "係員|係長|課長|次長|署長|主任|隊員|巡査部長|巡査長|巡査|警部補|警部|警視";
const isoDate = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 「本日中」「明日」等の期限表現をタスクの期限日（YYYY-MM-DD）へ直す。 */
export function dueToDate(due: string, base = new Date()): string {
  const today = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const shift = (days: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + days);
    return isoDate(d);
  };
  const md = due.match(/^(\d{1,2})月(\d{1,2})日/);
  if (md) {
    const d = new Date(today.getFullYear(), Number(md[1]) - 1, Number(md[2]));
    if (d < today) d.setFullYear(d.getFullYear() + 1);
    return isoDate(d);
  }
  switch (due) {
    case "本日中":
    case "至急":
      return isoDate(today);
    case "明日":
      return shift(1);
    case "明後日":
      return shift(2);
    case "今週中":
      // 週内は直近の金曜日とみなす。金曜以降は当日扱い。
      return shift(Math.max(0, 5 - (today.getDay() || 7)));
    case "来週":
      return shift(7);
    case "月末":
      return isoDate(new Date(today.getFullYear(), today.getMonth() + 1, 0));
    case "来月":
      return isoDate(new Date(today.getFullYear(), today.getMonth() + 2, 0));
    default:
      return "";
  }
}

const OWNER_RE = new RegExp(
  `(?:(?:${ROLES})[A-Za-z0-9]{0,3}|[一-龥ぁ-んァ-ヶA-Za-z]{1,6}(?:${ROLES}|さん|氏))が`,
);

/** 未処理の文から期限・担当を取り出す。 */
export function toPendingItem(line: Line, fallbackOwner: string): PendingItem {
  let due = "";
  for (const [re, pick] of DUE_PATTERNS) {
    const m = line.text.match(re);
    if (m) {
      due = pick(m);
      break;
    }
  }
  const owner = line.text.match(OWNER_RE)?.[0].replace(/が$/, "") ?? "";
  const self = /(?:私|自分|当方|こちら)(?:が|で|は)/.test(line.text);
  return {
    text: line.text,
    due,
    owner: owner || (self ? fallbackOwner : "") || line.speaker || "",
    no: line.no,
  };
}
