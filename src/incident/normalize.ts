// 文字起こし本文の正規化。外部通信は行わず、すべてブラウザ内で処理する。

const ZEN_DIGIT = /[０-９]/g;
const ZEN_ALPHA = /[Ａ-Ｚａ-ｚ]/g;
const toAscii = (c: string) => String.fromCharCode(c.charCodeAt(0) - 0xfee0);

/** 全角英数字・記号を半角に寄せ、以降の解析を単純化する。 */
export function normalizeWidth(s: string): string {
  return s
    .replace(ZEN_DIGIT, toAscii)
    .replace(ZEN_ALPHA, toAscii)
    .replace(/[：]/g, ":")
    .replace(/[／]/g, "/")
    .replace(/[－ー―‐]/g, (m) => (m === "ー" ? "ー" : "-"))
    .replace(/[　]/g, " ");
}

// 単独で現れやすく、削っても意味が変わらないつなぎ言葉。
const SAFE_FILLERS = [
  "えーっと",
  "えーと",
  "ええと",
  "えっと",
  "えー",
  "ええー",
  "あのー",
  "あのう",
  "そのー",
  "まあー",
  "まー",
  "うーん",
  "んー",
  "はいはい",
];
// 直後に読点がある場合だけつなぎ言葉とみなす（「あの車」「あと10分」等を壊さない）。
const COMMA_FILLERS = [
  "あの",
  "その",
  "まあ",
  "なんか",
  "ええ",
  "でまあ",
  "それと",
  "それから",
  "あと",
  "一点",
  "一応",
  "ということで",
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SAFE_RE = new RegExp(
  `(^|[、。\\s])(?:${SAFE_FILLERS.map(escapeRe).join("|")})(?=[、。\\s]|$)`,
  "g",
);
const COMMA_RE = new RegExp(
  `(^|[、。\\s])(?:${COMMA_FILLERS.map(escapeRe).join("|")})、`,
  "g",
);

/** 「えーと」「あの、」等のつなぎ言葉と言い淀みを取り除く。 */
export function stripFillers(s: string): string {
  let out = s;
  for (let i = 0; i < 3; i++) {
    const next = out.replace(SAFE_RE, "$1").replace(COMMA_RE, "$1");
    if (next === out) break;
    out = next;
  }
  return out
    .replace(/([ぁ-んァ-ヶ])\1{2,}/g, "$1") // 「あああ」等の引き伸ばし
    .replace(/、{2,}/g, "、")
    .replace(/^[、\s]+/, "")
    .trim();
}

const BACKCHANNEL =
  /^(?:はい|ええ|うん|うーん|そう(?:です)?(?:ね|か)?|なるほど|了解(?:です|しました)?|わかりました|分かりました|承知(?:しました)?|お疲れ(?:様|さま)?(?:です)?|ありがとうございます?|よろしく(?:お願いします)?)[。、!！?？\s]*$/;

/** 相づちだけの発話か判定する（本文からは落とすが件数には数える）。 */
export function isBackchannel(s: string): boolean {
  return BACKCHANNEL.test(stripFillers(s).trim());
}

const OPEN = "「『（(【〔";
const CLOSE = "」』）)】〕";

/** 句点・改行で文に分割する。かぎ括弧内の句点では切らない。 */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let buf = "";
  let depth = 0;
  const flush = () => {
    const t = buf.trim();
    if (t) out.push(t);
    buf = "";
  };
  for (const ch of text) {
    if (ch === "\n") {
      flush();
      continue;
    }
    if (OPEN.includes(ch)) depth++;
    if (CLOSE.includes(ch)) depth = Math.max(0, depth - 1);
    buf += ch;
    if (depth === 0 && "。！？!?".includes(ch)) flush();
  }
  flush();
  return out;
}

// 敬体→常体。順序に意味があるため、特例・否定・過去・現在の順に適用する。
const PLAIN_FORMS: [RegExp, string][] = [
  // 報告書の一人称
  [/私(?=[はがのもとを、])/g, "当職"],
  // 特例
  [/行きました/g, "行った"],
  [/いきました/g, "いった"],
  [/できませんでした/g, "できなかった"],
  [/できました/g, "できた"],
  [/できません/g, "できない"],
  [/ございませんでした/g, "なかった"],
  [/ございました/g, "あった"],
  [/ございます/g, "ある"],
  [/いたしまして/g, "し"],
  [/いたしました/g, "した"],
  [/いたします/g, "する"],
  [/おりまして/g, "おり"],
  [/おりました/g, "いた"],
  [/おります/g, "いる"],
  [/してください/g, "されたい"],
  [/ください/g, "されたい"],
  // 中止形（「〜しまして、」）
  [/しまして/g, "し"],
  [/ありまして/g, "あり"],
  [/きまして/g, "き"],
  [/りまして/g, "り"],
  [/まして/g, "て"],
  // 否定
  [/ませんでした/g, "なかった"],
  [/ではありません/g, "ではない"],
  [/ありません/g, "ない"],
  [/ていません/g, "ていない"],
  [/でいません/g, "でいない"],
  [/([はがをにでとも、。\s]|^)いません/g, "$1いない"],
  [/きません/g, "かない"],
  [/ぎません/g, "がない"],
  [/りません/g, "らない"],
  [/ちません/g, "たない"],
  [/にません/g, "なない"],
  [/びません/g, "ばない"],
  [/みません/g, "まない"],
  [/しません/g, "しない"],
  [/ません/g, "ない"],
  // 過去
  [/ていました/g, "ていた"],
  [/でいました/g, "でいた"],
  [/([はがをにでとも、。\s]|^)いました/g, "$1いた"],
  [/しました/g, "した"],
  [/きました/g, "いた"],
  [/ぎました/g, "いだ"],
  [/([りちい])ました/g, "った"],
  [/([みびに])ました/g, "んだ"],
  [/ました/g, "た"],
  [/でしたら/g, "であれば"],
  [/でした/g, "であった"],
  // 現在
  [/ています/g, "ている"],
  [/でいます/g, "でいる"],
  [/([はがをにでとも、。\s]|^)います/g, "$1いる"],
  [/します/g, "する"],
  [/あります/g, "ある"],
  [/なります/g, "なる"],
  [/思います/g, "思われる"],
  [/([せえけげてでねへべめれ])ます/g, "$1る"],
  [/きます/g, "く"],
  [/ぎます/g, "ぐ"],
  [/ちます/g, "つ"],
  [/にます/g, "ぬ"],
  [/びます/g, "ぶ"],
  [/みます/g, "む"],
  [/ります/g, "る"],
  [/います/g, "う"],
  // 断定
  [/たいです/g, "たい"],
  [/[のん]ですが/g, "が"],
  [/[のん]ですけど/g, "が"],
  [/[のん]です/g, "のである"],
  [/ですが/g, "であるが"],
  [/ですので/g, "であるので"],
  [/ですね/g, "である"],
  [/でしょうか/g, "か"],
  [/でしょう/g, "と思われる"],
  [/です/g, "である"],
];

/** 報告書体（常体）に整える。変換は補助であり、原文確認を前提とする。 */
export function toPlainForm(s: string): string {
  return PLAIN_FORMS.reduce((acc, [re, to]) => acc.replace(re, to), s);
}

/** 余分な空白・重複記号を整え、文末に句点を補う。 */
export function tidy(s: string): string {
  const t = s
    .replace(/\s+/g, " ")
    // 日本語同士の間に入った空白は文字起こし由来の区切りなので詰める。
    .replace(/([^\x00-\x7F])\s+(?=[^\x00-\x7F])/g, "$1")
    .replace(/\s*([、。])\s*/g, "$1")
    .replace(/^[\s、]+/, "")
    .trim();
  if (!t) return "";
  return /[。、！？!?]$/.test(t) ? t.replace(/、$/, "。") : `${t}。`;
}

/** 重複判定用のキー（記号・空白差を無視する）。 */
export function dedupeKey(s: string): string {
  return s.replace(/[\s、。「」『』（）()【】〔〕・:,.!?！？]/g, "");
}

/** 同一・包含関係にある文を落とし、先に現れたものを残す。 */
export function dedupe(items: string[]): string[] {
  const kept: string[] = [];
  const keys: string[] = [];
  for (const item of items) {
    const key = dedupeKey(item);
    if (!key) continue;
    if (keys.some((k) => k.includes(key))) continue;
    const shorter = keys
      .map((k, i) => [k, i] as const)
      .filter(([k]) => key.includes(k));
    for (const [, i] of shorter.reverse()) {
      keys.splice(i, 1);
      kept.splice(i, 1);
    }
    keys.push(key);
    kept.push(item);
  }
  return kept;
}
