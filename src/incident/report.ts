// 文字起こしから上司報告用の報告書を組み立て、各書式へ整形する。

import { dedupe, toPlainForm } from "./normalize";
import {
  maskText,
  formatMaskCounts,
  mergeMaskCounts,
  type MaskCount,
} from "./mask";
import { parseTranscript, speakersOf } from "./transcript";
import {
  detectIncidentType,
  extractPlace,
  sectionLabels,
  toLines,
  toPendingItem,
  type Line,
  type PendingItem,
  type Section,
} from "./extract";

export const reportKinds = ["第一報", "中間報告", "結果報告"] as const;
export type ReportKind = (typeof reportKinds)[number];

export type ReportOptions = {
  internalNo: string;
  reporter: string;
  recipient: string;
  occurredOn: string;
  reportedAt: string;
  /** 個人特定情報を〔種別〕へ置換する。 */
  mask: boolean;
  /** 敬体を常体（報告書体）へ変換する。 */
  plainForm: boolean;
  includeTimeline: boolean;
  /** 各行に根拠となる発言番号〔#n〕を付す。 */
  includeEvidence: boolean;
  includeUnused: boolean;
  kind: ReportKind | "自動";
};

export const defaultOptions: ReportOptions = {
  internalNo: "",
  reporter: "",
  recipient: "係長",
  occurredOn: "",
  reportedAt: "",
  mask: true,
  plainForm: true,
  includeTimeline: true,
  includeEvidence: false,
  includeUnused: false,
  kind: "自動",
};

export type Entry = { text: string; no: number };

export type Report = {
  kind: ReportKind;
  title: string;
  meta: [label: string, value: string][];
  /** 冒頭の要点。上司はここだけで判断できるようにする。 */
  summary: [label: string, text: string][];
  overview: [label: string, value: string][];
  timeline: { time: string; text: string; no: number }[];
  buckets: Record<Section, Entry[]>;
  pending: PendingItem[];
  unused: Entry[];
  lines: Line[];
  stats: {
    utterances: number;
    sentences: number;
    adopted: number;
    maskCounts: MaskCount;
  };
  notes: string[];
};

const UNKNOWN = "（文字起こしから抽出できず。要確認）";
const NONE = "特になし。";

function decide(kind: ReportOptions["kind"], b: Record<Section, Entry[]>): ReportKind {
  if (kind !== "自動") return kind;
  if (!b.action.length) return "第一報";
  if (b.pending.length) return "中間報告";
  return "結果報告";
}

/** 文字起こしテキストから報告書データを組み立てる。 */
export function buildReport(transcript: string, opt: ReportOptions): Report {
  const utterances = parseTranscript(transcript);
  let maskCounts: MaskCount = {};
  const masked = utterances.map((u) => {
    if (!opt.mask) return u;
    const { text, counts } = maskText(u.text);
    maskCounts = mergeMaskCounts(maskCounts, counts);
    return { ...u, text };
  });

  const lines = toLines(masked);
  const convert = (t: string) => (opt.plainForm ? toPlainForm(t) : t);

  const buckets = {} as Record<Section, Entry[]>;
  for (const key of Object.keys(sectionLabels) as Section[]) {
    const picked = lines.filter((l) => l.section === key);
    const texts = dedupe(picked.map((l) => convert(l.text)));
    buckets[key] = texts.map((text) => ({
      text,
      no: picked.find((l) => convert(l.text) === text)?.no ?? 0,
    }));
  }

  const unusedLines = lines.filter((l) => l.section === "other");
  const unused = dedupe(unusedLines.map((l) => convert(l.text))).map((text) => ({
    text,
    no: unusedLines.find((l) => convert(l.text) === text)?.no ?? 0,
  }));

  const fallbackOwner = opt.reporter || "報告者";
  // 期限・担当は原文から拾い、表示文だけ報告書体へ直す。
  const pending = lines
    .filter((l) => l.section === "pending")
    .map((l) => toPendingItem(l, fallbackOwner))
    .map((p) => ({ ...p, text: convert(p.text) }));
  const pendingSeen = new Set<string>();
  const pendingUnique = pending.filter((p) => {
    const key = p.text.replace(/\s/g, "");
    if (pendingSeen.has(key)) return false;
    pendingSeen.add(key);
    return true;
  });

  const allText = lines.map((l) => l.text).join("\n");
  const incidentType = detectIncidentType(allText);
  const place = extractPlace(lines);
  const clocks = lines.map((l) => l.clock).filter(Boolean);
  const firstClock = clocks[0] ?? "";
  const lastClock = clocks.length > 1 ? clocks[clocks.length - 1] : "";
  // 報告先（上司）は聞き手であり、対応者ではない。
  const speakers = speakersOf(utterances).filter(
    (s) => !opt.recipient || s !== opt.recipient,
  );

  const kind = decide(opt.kind, buckets);
  const title = `${incidentType || "事案"}対応に関する${kind}`;

  const meta: [string, string][] = [
    ["件名", title],
    ["係内番号", opt.internalNo || "未設定"],
    ["報告先", opt.recipient || "未設定"],
    ["報告者", opt.reporter || "未設定"],
    ["発生年月日", opt.occurredOn || "未設定"],
    ["報告日時", opt.reportedAt || "未設定"],
  ];

  const overview: [string, string][] = [
    ["事案区分", incidentType || UNKNOWN],
    ["覚知", buckets.occurrence[0]?.text ?? UNKNOWN],
    ["発生・覚知時刻", firstClock || UNKNOWN],
    ["場所", place || UNKNOWN],
    ["対応者", speakers.length ? speakers.join("、") : opt.reporter || UNKNOWN],
  ];

  const summary: [string, string][] = [
    ["事案", buckets.occurrence[0]?.text ?? UNKNOWN],
    [
      "措置",
      buckets.action.length
        ? buckets.action.slice(0, 2).map((e) => e.text).join("")
        : UNKNOWN,
    ],
    [
      "現状",
      buckets.status[0]?.text ??
        buckets.finding[buckets.finding.length - 1]?.text ??
        UNKNOWN,
    ],
    [
      "上司判断",
      buckets.decision.length
        ? buckets.decision.map((e) => e.text).join("")
        : "判断を要する事項は認められない。",
    ],
  ];

  const timeline = buildTimeline(lines, convert);

  const notes = [
    "本報告は文字起こしデータから自動生成したものである。原文との相違、抜けの有無を確認すること。",
    `文字起こし発話数 ${utterances.length}／解析文数 ${lines.length}／報告書採用 ${lines.length - unusedLines.length}`,
  ];
  if (opt.mask) {
    notes.push(`個人特定情報のマスク：${formatMaskCounts(maskCounts)}`);
  }
  if (unusedLines.length) {
    notes.push(
      `分類できなかった発言 ${unusedLines.length} 件は本文へ採用していない。必要に応じ原文を確認すること。`,
    );
  }
  if (lastClock && lastClock !== firstClock) {
    notes.push(`文字起こし中の時刻表記は ${firstClock} から ${lastClock} まで。`);
  }

  return {
    kind,
    title,
    meta,
    summary,
    overview,
    timeline,
    buckets,
    pending: pendingUnique,
    unused,
    lines,
    stats: {
      utterances: utterances.length,
      sentences: lines.length,
      adopted: lines.length - unusedLines.length,
      maskCounts,
    },
    notes,
  };
}

/** 時刻を持つ発言を時系列に並べる。時刻表記が乏しい場合は経過時間で補う。 */
function buildTimeline(lines: Line[], convert: (t: string) => string) {
  const withClock = lines.filter((l) => l.clock);
  const source =
    withClock.length >= 2
      ? withClock
      : lines.filter((l) =>
          ["occurrence", "action", "finding"].includes(l.section),
        );
  return dedupe(source.map((l) => convert(l.text))).map((text) => {
    const l = source.find((x) => convert(x.text) === text)!;
    return { time: l.clock || l.stamp || "--:--", text, no: l.no };
  });
}

const evidence = (no: number, on: boolean) => (on && no ? `〔#${no}〕` : "");

function bullets(entries: Entry[], opt: ReportOptions, empty = NONE): string[] {
  if (!entries.length) return [`・${empty}`];
  return entries.map((e) => `・${e.text}${evidence(e.no, opt.includeEvidence)}`);
}

function pendingBullets(items: PendingItem[], opt: ReportOptions): string[] {
  if (!items.length) return [`・${NONE}`];
  return items.map((p) => {
    const tags = [
      p.due ? `期限：${p.due}` : "期限：未定",
      p.owner ? `担当：${p.owner}` : "担当：未定",
    ].join("／");
    return `・（${tags}）${p.text}${evidence(p.no, opt.includeEvidence)}`;
  });
}

/** 提出・貼り付け用のプレーンテキスト報告書。 */
export function renderText(r: Report, opt: ReportOptions): string {
  const out: string[] = [];
  out.push(`【事案対応報告（${r.kind}）】`, "");
  for (const [k, v] of r.meta) out.push(`${k}：${v}`);
  out.push("", "■ 要点");
  for (const [k, v] of r.summary) out.push(`【${k}】${v}`);

  out.push("", "■ 事案概要");
  for (const [k, v] of r.overview) out.push(`・${k}：${v}`);

  if (opt.includeTimeline && r.timeline.length) {
    out.push("", "■ 対応経過");
    for (const t of r.timeline) {
      out.push(`${t.time}　${t.text}${evidence(t.no, opt.includeEvidence)}`);
    }
  }

  const section = (key: Section, empty?: string) => {
    out.push("", `■ ${sectionLabels[key]}`);
    out.push(...bullets(r.buckets[key], opt, empty));
  };

  section("action", UNKNOWN);
  if (r.buckets.finding.length) section("finding");
  section("status", UNKNOWN);

  out.push("", `■ ${sectionLabels.pending}`);
  out.push(...pendingBullets(r.pending, opt));

  section("decision");
  section("risk");

  if (opt.includeUnused && r.unused.length) {
    out.push("", "■ 参考（分類できなかった発言）");
    out.push(...bullets(r.unused, opt));
  }

  out.push("", "■ 備考");
  for (const n of r.notes) out.push(`・${n}`);
  return out.join("\n");
}

/** 口頭報告用の短縮版。 */
export function renderBriefing(r: Report): string {
  const trim = (s: string, n = 90) =>
    s.length > n ? `${s.slice(0, n)}…` : s;
  const lines = [
    `【口頭報告（${r.kind}）】`,
    `1 事案：${trim(r.summary[0][1])}`,
    `2 措置：${trim(r.summary[1][1])}`,
    `3 現状：${trim(r.summary[2][1])}`,
    `4 判断を求める点：${trim(r.summary[3][1])}`,
  ];
  if (r.pending.length) {
    const p = r.pending[0];
    lines.push(
      `5 直近の未処理：${trim(p.text, 60)}（期限：${p.due || "未定"}／担当：${p.owner || "未定"}）`,
    );
  }
  return lines.join("\n");
}

/** 資料へ貼り付けやすい Markdown 版。 */
export function renderMarkdown(r: Report, opt: ReportOptions): string {
  const out: string[] = [];
  out.push(`# 事案対応報告（${r.kind}）`, "");
  out.push("| 項目 | 内容 |", "| --- | --- |");
  for (const [k, v] of r.meta) out.push(`| ${k} | ${v} |`);
  out.push("", "## 要点", "");
  for (const [k, v] of r.summary) out.push(`- **${k}**：${v}`);

  out.push("", "## 事案概要", "");
  for (const [k, v] of r.overview) out.push(`- **${k}**：${v}`);

  if (opt.includeTimeline && r.timeline.length) {
    out.push("", "## 対応経過", "", "| 時刻 | 内容 |", "| --- | --- |");
    for (const t of r.timeline) {
      out.push(`| ${t.time} | ${t.text}${evidence(t.no, opt.includeEvidence)} |`);
    }
  }

  const md = (key: Section, empty?: string) => {
    out.push("", `## ${sectionLabels[key]}`, "");
    out.push(...bullets(r.buckets[key], opt, empty).map((b) => b.replace(/^・/, "- ")));
  };

  md("action", UNKNOWN);
  if (r.buckets.finding.length) md("finding");
  md("status", UNKNOWN);

  out.push("", `## ${sectionLabels.pending}`, "");
  out.push(...pendingBullets(r.pending, opt).map((b) => b.replace(/^・/, "- ")));

  md("decision");
  md("risk");

  if (opt.includeUnused && r.unused.length) {
    out.push("", "## 参考（分類できなかった発言）", "");
    out.push(...bullets(r.unused, opt).map((b) => b.replace(/^・/, "- ")));
  }

  out.push("", "## 備考", "");
  for (const n of r.notes) out.push(`- ${n}`);
  return out.join("\n");
}
