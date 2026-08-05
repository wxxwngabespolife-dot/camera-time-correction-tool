import { describe, expect, it } from "vitest";
import {
  buildReport,
  defaultOptions,
  renderBriefing,
  renderMarkdown,
  renderText,
  type ReportOptions,
} from "./report";
import { sampleTranscript } from "./sample";

const opt = (over: Partial<ReportOptions> = {}): ReportOptions => ({
  ...defaultOptions,
  internalNo: "K-001",
  reporter: "係員A",
  recipient: "係長",
  occurredOn: "2026-08-05",
  reportedAt: "2026-08-05 13:00",
  ...over,
});

describe("buildReport（サンプル文字起こし）", () => {
  const o = opt();
  const r = buildReport(sampleTranscript, o);

  it("事案区分と報告種別を推定する", () => {
    expect(r.title).toBe("侵入窃盗対応に関する中間報告");
    expect(r.kind).toBe("中間報告");
  });

  it("要点は事案・措置・現状・上司判断の4点になる", () => {
    expect(r.summary.map(([k]) => k)).toEqual([
      "事案",
      "措置",
      "現状",
      "上司判断",
    ]);
    expect(r.summary[0][1]).toContain("臨場要請");
    expect(r.summary[3][1]).toContain("ご判断");
  });

  it("覚知時刻・場所・対応者を概要へ載せる", () => {
    const overview = Object.fromEntries(r.overview);
    expect(overview["発生・覚知時刻"]).toBe("09:40");
    expect(overview["場所"]).toContain("コンビニエンスストア");
    // 報告先である係長は聞き手なので対応者に含めない。
    expect(overview["対応者"]).toBe("係員A");
  });

  it("実施した措置を拾う", () => {
    const actions = r.buckets.action.map((e) => e.text).join("\n");
    expect(actions).toContain("実況見分");
    expect(actions).toContain("指紋を3点採取している");
    expect(actions).toContain("領置した");
  });

  it("未実施の作業は措置ではなく未処理へ回す", () => {
    const actions = r.buckets.action.map((e) => e.text).join("\n");
    expect(actions).not.toContain("まだ実施していない");
    const pending = r.pending.map((p) => p.text).join("\n");
    expect(pending).toContain("照会");
    expect(pending).toContain("原票");
  });

  it("未処理事項に期限と担当を付ける", () => {
    const genpyo = r.pending.find((p) => p.text.includes("原票"));
    expect(genpyo?.due).toBe("本日中");
    expect(genpyo?.owner).toBe("係員A");
  });

  it("上司判断と特異事項を分けて拾う", () => {
    expect(r.buckets.decision.map((e) => e.text).join()).toContain("鑑定嘱託");
    expect(r.buckets.risk.map((e) => e.text).join()).toContain("苦情");
  });

  it("時系列を時刻順の見出し付きで作る", () => {
    expect(r.timeline.length).toBeGreaterThan(3);
    expect(r.timeline[0].time).toBe("09:40");
    expect(r.timeline.map((t) => t.time)).toContain("11:20");
  });

  it("個人特定情報を伏せ、件数を備考へ残す", () => {
    const text = renderText(r, o);
    expect(text).not.toContain("090-1234-5678");
    expect(text).not.toContain("山田太郎");
    expect(r.stats.maskCounts["電話番号"]).toBe(1);
    expect(r.stats.maskCounts["氏名"]).toBe(1);
    expect(text).toContain("個人特定情報のマスク：電話番号1件、氏名1件");
  });

  it("参考として出す発言もマスク後の本文になる", () => {
    const withUnused = opt({ includeUnused: true });
    const text = renderText(buildReport(sampleTranscript, withUnused), withUnused);
    expect(text).toContain("〔電話番号〕");
    expect(text).toContain("〔氏名〕さん");
  });

  it("相づちを本文へ持ち込まない", () => {
    const text = renderText(r, o);
    expect(text).not.toContain("・はい。");
    expect(text).not.toContain("・わかった。");
  });

  it("マスクを切ると原文の値が残る", () => {
    const raw = opt({ mask: false, includeUnused: true });
    expect(renderText(buildReport(sampleTranscript, raw), raw)).toContain(
      "090-1234-5678",
    );
  });
});

describe("renderText", () => {
  const o = opt();
  const r = buildReport(sampleTranscript, o);
  const text = renderText(r, o);

  it("上司が読む順に見出しを並べる", () => {
    const heads = text
      .split("\n")
      .filter((l) => l.startsWith("■ "))
      .map((l) => l.slice(2));
    expect(heads).toEqual([
      "要点",
      "事案概要",
      "対応経過",
      "実施した措置",
      "判明事項",
      "現在の状況",
      "未処理事項・今後の対応",
      "上司の指示・判断を要する事項",
      "特異事項・留意点",
      "備考",
    ]);
  });

  it("見出し情報と自動生成である旨を明示する", () => {
    expect(text).toContain("係内番号：K-001");
    expect(text).toContain("報告先：係長");
    expect(text).toContain("原文との相違、抜けの有無を確認すること");
  });

  it("根拠番号は指定した時だけ付く", () => {
    expect(text).not.toContain("〔#");
    expect(renderText(r, opt({ includeEvidence: true }))).toContain("〔#");
  });

  it("時系列は指定を外すと省ける", () => {
    expect(renderText(r, opt({ includeTimeline: false }))).not.toContain(
      "■ 対応経過",
    );
  });
});

describe("renderBriefing", () => {
  it("口頭報告用に5行までへ圧縮する", () => {
    const r = buildReport(sampleTranscript, opt());
    const lines = renderBriefing(r).split("\n");
    expect(lines).toHaveLength(6);
    expect(lines[1]).toMatch(/^1 事案：/);
    expect(lines[4]).toMatch(/^4 判断を求める点：/);
    expect(lines[5]).toMatch(/^5 直近の未処理：/);
  });
});

describe("renderMarkdown", () => {
  it("表と箇条書きで出力する", () => {
    const o = opt();
    const md = renderMarkdown(buildReport(sampleTranscript, o), o);
    expect(md).toContain("# 事案対応報告（中間報告）");
    expect(md).toContain("| 係内番号 | K-001 |");
    expect(md).toContain("## 上司の指示・判断を要する事項");
    expect(md).toMatch(/^- /m);
  });
});

describe("抽出できない場合", () => {
  it("空入力でも体裁を保ち、要確認と示す", () => {
    const o = opt();
    const r = buildReport("", o);
    const text = renderText(r, o);
    expect(r.kind).toBe("第一報");
    expect(text).toContain("■ 要点");
    expect(text).toContain("（文字起こしから抽出できず。要確認）");
    expect(text).toContain("判断を要する事項は認められない。");
  });

  it("該当が無い節は「特になし」と書き、事実を作らない", () => {
    const o = opt();
    const r = buildReport("10時に現場へ臨場し、写真を撮影した。", o);
    const text = renderText(r, o);
    expect(r.kind).toBe("結果報告");
    expect(text).toContain("■ 特異事項・留意点\n・特になし。");
    expect(text).toContain("■ 未処理事項・今後の対応\n・特になし。");
  });

  it("分類外の発言は本文へ入れず、備考で件数を知らせる", () => {
    const o = opt({ includeUnused: false });
    const r = buildReport("係員A：昨日の天気の話をしていた。", o);
    expect(r.unused.length).toBe(1);
    expect(renderText(r, o)).toContain("分類できなかった発言 1 件");
    expect(renderText(r, opt({ includeUnused: true }))).toContain(
      "■ 参考（分類できなかった発言）",
    );
  });
});
