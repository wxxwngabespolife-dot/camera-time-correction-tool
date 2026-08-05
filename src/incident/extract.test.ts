import { describe, expect, it } from "vitest";
import {
  classify,
  detectIncidentType,
  dueToDate,
  extractClock,
  extractPlace,
  toLines,
  toPendingItem,
} from "./extract";
import { parseTranscript } from "./transcript";

describe("extractClock", () => {
  it("日本語の時刻表現を HH:MM へ正規化する", () => {
    expect(extractClock("9時40分に入電があった。")).toBe("09:40");
    expect(extractClock("午後2時35分に臨場した。")).toBe("14:35");
    expect(extractClock("10時半に到着した。")).toBe("10:30");
    expect(extractClock("11時ごろ引き揚げた。")).toBe("11:00");
    expect(extractClock("14:20に領置した。")).toBe("14:20");
  });

  it("時刻でない数値は拾わない", () => {
    expect(extractClock("指紋を3点採取した。")).toBe("");
    expect(extractClock("2時間ほど見分した。")).toBe("");
    expect(extractClock("25時99分")).toBe("");
  });
});

describe("classify", () => {
  it("覚知・措置・判明を切り分ける", () => {
    expect(classify("地域課から臨場要請の入電があった。").section).toBe(
      "occurrence",
    );
    expect(classify("ドアノブから指紋を3点採取した。").section).toBe("action");
    expect(classify("足跡痕は見当たらなかった。").section).toBe("finding");
  });

  it("未実施の表現は措置ではなく未処理に寄せる", () => {
    expect(classify("指紋の照会はまだ実施していない。").section).toBe("pending");
    expect(classify("明日の午前中に照会をかける予定である。").section).toBe(
      "pending",
    );
  });

  it("上司判断とリスクを最優先で拾う", () => {
    expect(classify("鑑定嘱託の要否について係長の判断を求める。").section).toBe(
      "decision",
    );
    expect(classify("店長から営業への影響について苦情があった。").section).toBe(
      "risk",
    );
    expect(classify("これで進めてよろしいでしょうか。").section).toBe("decision");
  });

  it("現在の状況を拾う", () => {
    expect(classify("現在は照会結果を待っている状況である。").section).toBe(
      "status",
    );
  });

  it("手掛かりの無い文は分類しない", () => {
    expect(classify("そうですねと述べた。").section).toBe("other");
  });
});

describe("detectIncidentType", () => {
  it("語彙から事案区分を推定する", () => {
    expect(detectIncidentType("深夜に侵入窃盗が発生した。侵入口はドア。")).toBe(
      "侵入窃盗",
    );
    expect(detectIncidentType("交差点で人身事故が発生した。")).toBe("交通事故");
    expect(detectIncidentType("何も該当しない文章。")).toBe("");
  });
});

describe("toLines", () => {
  const lines = toLines(
    parseTranscript(
      `[00:00:04] 係員A：えーと、本日9時40分頃、臨場要請の入電がありました。
[00:00:16] 係長：はい。
[00:00:18] 係員A：10時05分に到着し、指紋を採取しました。`,
    ),
  );

  it("相づちを落として文単位に展開する", () => {
    expect(lines.map((l) => l.speaker)).toEqual(["係員A", "係員A"]);
    expect(lines[0].text).toBe("本日9時40分頃、臨場要請の入電がありました。");
  });

  it("通し番号と時刻を保持する", () => {
    expect(lines[0].no).toBe(1);
    expect(lines[0].clock).toBe("09:40");
    expect(lines[1].clock).toBe("10:05");
    expect(lines[1].stamp).toBe("00:18");
  });
});

describe("extractPlace", () => {
  it("場所らしい表記を拾う", () => {
    const lines = toLines(
      parseTranscript("駅前のコンビニエンスストアで侵入窃盗が発生した。"),
    );
    expect(extractPlace(lines)).toContain("コンビニエンスストア");
  });
});

describe("toPendingItem", () => {
  const item = (text: string) =>
    toPendingItem(toLines(parseTranscript(text))[0], "報告者");

  it("期限表現を取り出す", () => {
    expect(item("原票の入力は本日中に終わらせる予定である。").due).toBe("本日中");
    expect(item("明日の午前中に照会をかける予定である。").due).toBe("明日");
    expect(item("8月20日までに送致する予定である。").due).toBe("8月20日まで");
  });

  it("担当を取り出し、無ければ報告者を充てる", () => {
    expect(item("係員Bが明日照会する予定である。").owner).toBe("係員B");
    expect(item("私が明日照会する予定である。").owner).toBe("報告者");
  });
});

describe("dueToDate", () => {
  // 2026-08-05（水）を基準にする。
  const base = new Date(2026, 7, 5);

  it("相対表現を期限日へ直す", () => {
    expect(dueToDate("本日中", base)).toBe("2026-08-05");
    expect(dueToDate("至急", base)).toBe("2026-08-05");
    expect(dueToDate("明日", base)).toBe("2026-08-06");
    expect(dueToDate("今週中", base)).toBe("2026-08-07");
    expect(dueToDate("来週", base)).toBe("2026-08-12");
    expect(dueToDate("月末", base)).toBe("2026-08-31");
  });

  it("月日指定は過ぎていれば翌年とする", () => {
    expect(dueToDate("8月20日", base)).toBe("2026-08-20");
    expect(dueToDate("1月10日", base)).toBe("2027-01-10");
  });

  it("解釈できない表現は空文字を返す", () => {
    expect(dueToDate("", base)).toBe("");
    expect(dueToDate("追って", base)).toBe("");
  });
});
