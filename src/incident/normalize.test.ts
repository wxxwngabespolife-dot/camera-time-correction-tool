import { describe, expect, it } from "vitest";
import {
  dedupe,
  isBackchannel,
  normalizeWidth,
  splitSentences,
  stripFillers,
  tidy,
  toPlainForm,
} from "./normalize";

describe("normalizeWidth", () => {
  it("全角の数字と記号を半角へ寄せる", () => {
    expect(normalizeWidth("１０時０５分")).toBe("10時05分");
    expect(normalizeWidth("係員Ａ：はい")).toBe("係員A:はい");
    expect(normalizeWidth("現場　到着")).toBe("現場 到着");
  });
});

describe("stripFillers", () => {
  it("つなぎ言葉を落とす", () => {
    expect(stripFillers("えーと、9時40分に入電がありました。")).toBe(
      "9時40分に入電がありました。",
    );
    expect(stripFillers("まあ、写真撮影をしました。")).toBe(
      "写真撮影をしました。",
    );
    expect(stripFillers("あの、私が対応しました。")).toBe("私が対応しました。");
  });

  it("読点を伴わない指示語は残す", () => {
    expect(stripFillers("あの車を確認しました。")).toBe("あの車を確認しました。");
    expect(stripFillers("その痕跡を撮影しました。")).toBe(
      "その痕跡を撮影しました。",
    );
  });
});

describe("isBackchannel", () => {
  it("相づちだけの発話を判定する", () => {
    expect(isBackchannel("はい。")).toBe(true);
    expect(isBackchannel("なるほど")).toBe(true);
    expect(isBackchannel("えーと、はい。")).toBe(true);
    expect(isBackchannel("はい、10時に到着しました。")).toBe(false);
  });
});

describe("splitSentences", () => {
  it("句点と改行で分割する", () => {
    expect(splitSentences("到着した。見分した。\n領置した。")).toEqual([
      "到着した。",
      "見分した。",
      "領置した。",
    ]);
  });

  it("かぎ括弧内の句点では切らない", () => {
    expect(splitSentences("店長は「困ります。」と述べた。")).toEqual([
      "店長は「困ります。」と述べた。",
    ]);
  });
});

describe("toPlainForm", () => {
  it("敬体を常体へ変換する", () => {
    expect(toPlainForm("実施しました。")).toBe("実施した。");
    expect(toPlainForm("入電がありました。")).toBe("入電があった。");
    expect(toPlainForm("採取できませんでした。")).toBe("採取できなかった。");
    expect(toPlainForm("確認しています。")).toBe("確認している。");
    expect(toPlainForm("待っている状況です。")).toBe("待っている状況である。");
    expect(toPlainForm("照会は実施していません。")).toBe(
      "照会は実施していない。",
    );
  });

  it("中止形と依頼表現も整える", () => {
    expect(toPlainForm("見分を実施しまして、写真を撮りました。")).toBe(
      "見分を実施し、写真を撮った。",
    );
    expect(toPlainForm("ご確認ください。")).toBe("ご確認されたい。");
  });

  it("現場にいた・言ったを取り違えない", () => {
    expect(toPlainForm("店長が現場にいました。")).toBe("店長が現場にいた。");
    expect(toPlainForm("店長がそう言いました。")).toBe("店長がそう言った。");
  });
});

describe("tidy", () => {
  it("空白を詰め、文末に句点を補う", () => {
    expect(tidy("  写真を 撮影した ")).toBe("写真を撮影した。");
    expect(tidy("確認した。")).toBe("確認した。");
    expect(tidy("確認した、")).toBe("確認した。");
  });
});

describe("dedupe", () => {
  it("同一文と包含される文を落とす", () => {
    expect(dedupe(["指紋を採取した。", "指紋を採取した。"])).toEqual([
      "指紋を採取した。",
    ]);
    expect(dedupe(["指紋を採取した。", "ドアノブから指紋を採取した。"])).toEqual([
      "ドアノブから指紋を採取した。",
    ]);
  });
});
