import { describe, expect, it } from "vitest";
import { parseTranscript, speakersOf } from "./transcript";

describe("parseTranscript", () => {
  it("「[時刻] 話者：本文」を分解する", () => {
    const u = parseTranscript(
      "[00:00:04] 係員A：9時40分に入電がありました。\n[00:00:16] 係長：了解しました。",
    );
    expect(u).toHaveLength(2);
    expect(u[0]).toMatchObject({
      index: 1,
      speaker: "係員A",
      stamp: "00:04",
      text: "9時40分に入電がありました。",
    });
    expect(u[1].speaker).toBe("係長");
  });

  it("【話者】形式と日本語時刻を分解する", () => {
    const u = parseTranscript("10時05分 【係員B】現場に到着した。");
    expect(u[0]).toMatchObject({
      speaker: "係員B",
      stamp: "10時05分",
      text: "現場に到着した。",
    });
  });

  it("SRT形式を取り込む", () => {
    const srt = `1
00:00:01,000 --> 00:00:04,000
係員A：臨場要請を受けた。

2
00:00:04,000 --> 00:00:08,000
指紋を採取した。`;
    const u = parseTranscript(srt);
    expect(u).toHaveLength(2);
    expect(u[0]).toMatchObject({ speaker: "係員A", text: "臨場要請を受けた。" });
    expect(u[1].stamp).toBe("00:04");
  });

  it("WebVTT形式を取り込む", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:03.000
現場に到着した。`;
    expect(parseTranscript(vtt)[0].text).toBe("現場に到着した。");
  });

  it("CSV形式を取り込む", () => {
    const u = parseTranscript("10:05,係員A,現場に到着した。");
    expect(u[0]).toMatchObject({
      stamp: "10:05",
      speaker: "係員A",
      text: "現場に到着した。",
    });
  });

  it("話者も時刻もない素のテキストは文ごとに分ける", () => {
    const u = parseTranscript("現場に到着した。指紋を採取した。引き揚げた。");
    expect(u).toHaveLength(3);
    expect(u[2].text).toBe("引き揚げた。");
    expect(u[0].speaker).toBe("");
  });

  it("空入力は空配列を返す", () => {
    expect(parseTranscript("   \n  ")).toEqual([]);
  });

  it("本文中のコロンを話者と誤認しない", () => {
    const u = parseTranscript("防犯カメラの時刻表示は10:05を示していた。");
    expect(u[0].speaker).toBe("");
    expect(u[0].text).toContain("防犯カメラ");
  });
});

describe("speakersOf", () => {
  it("話者を出現順に重複なく返す", () => {
    const u = parseTranscript(
      "係員A：一つ目。\n係長：二つ目。\n係員A：三つ目。",
    );
    expect(speakersOf(u)).toEqual(["係員A", "係長"]);
  });
});
