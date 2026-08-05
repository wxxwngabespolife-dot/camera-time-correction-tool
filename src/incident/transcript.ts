// 文字起こしデータの取り込み。書式を自動判別して発話単位に分解する。

import { normalizeWidth } from "./normalize";

export type Utterance = {
  /** 1始まりの発話番号。報告書の根拠表示に使う。 */
  index: number;
  /** 話者名。判別できない場合は空文字。 */
  speaker: string;
  /** 文字起こしが持つ時刻・経過時間。判別できない場合は空文字。 */
  stamp: string;
  text: string;
};

const SRT_TIME =
  /^(\d{1,2}:\d{2}:\d{2})[,.]\d{1,3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}/;
const LEAD_TIME =
  /^[[（(【]?\s*(\d{1,2}:\d{2}(?::\d{2})?)\s*[\])）】]?\s*[-–—]?\s*/;
const LEAD_CLOCK = /^[[（(【]?\s*(\d{1,2}時\d{1,2}分)\s*[\])）】]?\s*/;
const BRACKET_SPEAKER = /^[【〔[]\s*([^】〕\]]{1,14})\s*[】〕\]]\s*/;
const COLON_SPEAKER = /^([^\s:、。！？]{1,14})\s*[:]\s*/;
const CSV_ROW =
  /^(\d{1,2}:\d{2}(?::\d{2})?)\s*[,、]\s*([^,、]{0,14})\s*[,、]\s*(.+)$/;
// 話者名の末尾に助詞が来ることはない。時刻の「10:05」も話者ではない。
const PARTICLE_TAIL = /[はがをにでともへやのからまでよりねよか]$/;

/** 行頭の話者表記を切り出す。文中のコロンや時刻は話者とみなさない。 */
export function matchSpeaker(
  line: string,
): { name: string; rest: string } | null {
  const bracket = line.match(BRACKET_SPEAKER);
  if (bracket) {
    const name = bracket[1].trim();
    if (name) return { name, rest: line.slice(bracket[0].length) };
  }
  const colon = line.match(COLON_SPEAKER);
  if (!colon) return null;
  const name = colon[1].trim();
  const rest = line.slice(colon[0].length);
  if (!name || !rest) return null;
  if (/^\d+$/.test(name)) return null;
  if (PARTICLE_TAIL.test(name)) return null;
  if (/\d$/.test(name) && /^\d/.test(rest)) return null; // 「10:05」
  return { name, rest };
}

/** 「00:01:23」を「0:01:23」等の揺れを含めて秒数へ直す。表示整形用。 */
export function trimStamp(stamp: string): string {
  const m = stamp.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return stamp;
  const [, a, b, c] = m;
  // 「時:分:秒」で先頭が0時なら「分:秒」に詰める。
  if (c && a === "0") return `${b}:${c}`;
  if (c && a === "00") return `${b}:${c}`;
  return stamp;
}

function pushBlock(out: Utterance[], speaker: string, stamp: string, body: string) {
  const text = body.replace(/\s+/g, " ").trim();
  if (!text) return;
  out.push({ index: out.length + 1, speaker, stamp, text });
}

/** SRT / WebVTT 形式を取り込む。 */
function parseCue(lines: string[]): Utterance[] {
  const out: Utterance[] = [];
  let stamp = "";
  let buf: string[] = [];
  const flush = () => {
    if (buf.length) {
      const joined = buf.join(" ");
      const speaker = matchSpeaker(joined);
      pushBlock(
        out,
        speaker?.name ?? "",
        trimStamp(stamp),
        speaker?.rest ?? joined,
      );
    }
    buf = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    const cue = line.match(SRT_TIME);
    if (cue) {
      flush();
      stamp = cue[1];
      continue;
    }
    if (!line || /^WEBVTT/i.test(line) || /^\d+$/.test(line)) {
      if (!line) flush();
      continue;
    }
    buf.push(line);
  }
  flush();
  return out;
}

/** 行頭の時刻・話者表記を剥がしながら1行1発話として取り込む。 */
function parseLines(lines: string[]): Utterance[] {
  const out: Utterance[] = [];
  for (const raw of lines) {
    let line = raw.trim();
    if (!line) continue;

    const csv = line.match(CSV_ROW);
    if (csv) {
      pushBlock(out, csv[2].trim(), trimStamp(csv[1]), csv[3]);
      continue;
    }

    let stamp = "";
    let speaker = "";
    // 時刻→話者、話者→時刻のどちらの並びでも剥がせるよう2巡する。
    for (let i = 0; i < 2; i++) {
      const t = line.match(LEAD_TIME);
      if (t && !stamp) {
        stamp = trimStamp(t[1]);
        line = line.slice(t[0].length);
        continue;
      }
      const c = line.match(LEAD_CLOCK);
      if (c && !stamp) {
        stamp = c[1];
        line = line.slice(c[0].length);
        continue;
      }
      const s = speaker ? null : matchSpeaker(line);
      if (s) {
        speaker = s.name;
        line = s.rest;
        continue;
      }
      break;
    }
    pushBlock(out, speaker, stamp, line);
  }
  return out;
}

/**
 * 文字起こしテキストを発話配列へ変換する。
 * SRT / WebVTT / 「時刻 話者：本文」 / CSV / 素のテキストに対応する。
 */
export function parseTranscript(input: string): Utterance[] {
  const normalized = normalizeWidth(input).replace(/\r\n?/g, "\n");
  if (!normalized.trim()) return [];
  const lines = normalized.split("\n");
  if (lines.some((l) => SRT_TIME.test(l.trim()))) return parseCue(lines);

  const parsed = parseLines(lines);
  // 行頭情報も改行も乏しい場合は、句点区切りの段落として扱う。
  const hasMarkers = parsed.some((u) => u.speaker || u.stamp);
  if (!hasMarkers && parsed.length <= 2) {
    const chunks = normalized
      .split(/(?<=[。！？])/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (chunks.length > parsed.length) {
      return chunks.map((text, i) => ({
        index: i + 1,
        speaker: "",
        stamp: "",
        text,
      }));
    }
  }
  return parsed;
}

/** 発話者の一覧を出現順で返す。 */
export function speakersOf(utterances: Utterance[]): string[] {
  const seen: string[] = [];
  for (const u of utterances) {
    if (u.speaker && !seen.includes(u.speaker)) seen.push(u.speaker);
  }
  return seen;
}
