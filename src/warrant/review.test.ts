import { describe, expect, it } from "vitest";
import { blankPlace, blankReport, blankSuspect, type Report } from "./domain";
import { review, summarize } from "./review";

// 指摘の有無だけを確認するため、審査対象の項目以外は埋めた雛形を用意する。
const base = (): Report => {
  const r = blankReport("2026-02-02");
  r.addresseeOffice = "○○警察署長";
  r.addresseeName = "○○○○";
  r.authorName = "○○○○";
  r.crimeName = "暴行";
  r.penalCode = "刑法第208条";
  r.crimeFrom = { date: "2026-02-02", time: "13:25" };
  r.crimePlace = "○○県○○市○○町1番1号";
  r.tansho = "被害者からの通報による。";
  r.summary = "被疑者が被害者の肩に自己の肩をぶつける暴行を加えた事案である。";
  r.hijitsu = "被疑者は、令和8年2月2日、暴行を加えたものである。";
  r.progress = [{ id: "p1", heading: "認知", body: "通報により認知した。" }];
  r.evidences = [{ id: "e1", name: "被害届" }];
  r.kengiText = "犯行嫌疑は相当である。";
  const s = blankSuspect();
  s.id = "s1";
  s.name = "甲野太郎";
  s.jukyo = "○○県○○市○○町2番2号";
  s.birthDate = "1967-11-17";
  s.escapeFactors = ["単身・身軽"];
  s.escapeText = "逃亡するおそれが認められる。";
  r.suspects = [s];
  return r;
};

const ids = (r: Report) => review(r).map((x) => x.id);

describe("審査エンジン: 基本形", () => {
  it("必要事項が埋まっていれば必須指摘は出ない", () => {
    const f = review(base());
    expect(f.filter((x) => x.severity === "必須")).toEqual([]);
  });

  it("処分が未選択なら指摘する", () => {
    const r = base();
    r.measures.arrest = false;
    expect(ids(r)).toContain("measure-none");
  });

  it("罪名・罰条の欠落を指摘する", () => {
    const r = base();
    r.crimeName = "";
    r.penalCode = "";
    expect(ids(r)).toEqual(expect.arrayContaining(["crime-name", "crime-code"]));
  });
});

describe("審査エンジン: 逮捕の必要性", () => {
  it("逃亡・罪証隠滅のいずれも無ければ必須指摘となる", () => {
    const r = base();
    r.suspects[0].escapeFactors = [];
    r.suspects[0].escapeText = "";
    const f = review(r).find((x) => x.id === "suspect-s1-need");
    expect(f?.severity).toBe("必須");
    expect(f?.basis).toContain("刑訴規則第143条の3");
  });

  it("評価だけ書いて基礎事実が無い場合を指摘する", () => {
    const r = base();
    r.suspects[0].escapeFactors = [];
    r.suspects[0].escapeText = "逃亡するおそれが認められる。";
    expect(ids(r)).toContain("suspect-s1-escape-fact");
  });

  it("前科前歴を根拠にしながら前科前歴欄が空なら指摘する", () => {
    const r = base();
    r.suspects[0].escapeFactors = ["同種前科前歴あり"];
    expect(ids(r)).toContain("suspect-s1-zenka");
  });

  it("罪証隠滅の対象が特定されていなければ指摘する", () => {
    const r = base();
    r.suspects[0].concealText = "罪証隠滅のおそれがある。";
    expect(ids(r)).toContain("suspect-s1-conceal-target");
  });

  it("逮捕を求めなければ逮捕の必要性は審査しない", () => {
    const r = base();
    r.measures.arrest = false;
    r.measures.search = true;
    r.suspects[0].escapeFactors = [];
    r.suspects[0].escapeText = "";
    expect(ids(r)).not.toContain("suspect-s1-need");
  });
});

describe("審査エンジン: 少年・触法", () => {
  it("犯行時20歳未満なら少年事件として指摘する", () => {
    const r = base();
    r.suspects[0].birthDate = "2008-03-01";
    const f = review(r).find((x) => x.id === "suspect-s1-minor");
    expect(f?.message).toContain("17歳");
  });

  it("犯行時14歳未満は逮捕できない旨を必須指摘する", () => {
    const r = base();
    r.suspects[0].birthDate = "2014-03-01";
    const f = review(r).find((x) => x.id === "suspect-s1-under14");
    expect(f?.severity).toBe("必須");
  });

  it("年齢は書類作成日ではなく犯行日で判定する", () => {
    const r = base();
    r.crimeFrom = { date: "2025-01-01", time: "" };
    r.docDate = "2026-02-02";
    r.suspects[0].birthDate = "2005-06-01"; // 犯行時19歳、作成時20歳
    expect(ids(r)).toContain("suspect-s1-minor");
  });
});

describe("審査エンジン: 引致場所", () => {
  const twoSuspects = () => {
    const r = base();
    const s2 = blankSuspect();
    s2.id = "s2";
    s2.name = "乙野次郎";
    s2.jukyo = "○○県○○市○○町3番3号";
    s2.birthDate = "1980-01-01";
    s2.escapeFactors = ["単身・身軽"];
    s2.escapeText = "逃亡するおそれが認められる。";
    r.suspects.push(s2);
    r.kyohan = "共同正犯性が認められる。";
    return r;
  };

  it("引致場所が重複していれば通謀のおそれを指摘する", () => {
    const r = twoSuspects();
    r.suspects[0].inchi = "○○警察署";
    r.suspects[1].inchi = "○○警察署";
    expect(ids(r)).toContain("inchi-dup");
  });

  it("引致場所を分ければ指摘しない", () => {
    const r = twoSuspects();
    r.suspects[0].inchi = "甲警察署";
    r.suspects[1].inchi = "乙警察署";
    expect(ids(r)).not.toContain("inchi-dup");
    expect(ids(r)).not.toContain("inchi-missing");
  });

  it("被疑者が複数なら共犯性の擬律を求める", () => {
    const r = twoSuspects();
    r.kyohan = "";
    expect(ids(r)).toContain("kyohan");
  });
});

describe("審査エンジン: 捜索差押え", () => {
  const withSearch = () => {
    const r = base();
    r.measures.search = true;
    const p = blankPlace();
    p.id = "pl1";
    p.label = "被疑者甲野太郎方居室";
    p.address = "○○県○○市○○町2番2号";
    r.places = [p];
    r.seizures = [
      { id: "g1", placeLabel: "被疑者甲野太郎方居室", items: ["本件犯行当時着用していた衣類"] },
    ];
    r.searchText = "存置している蓋然性が高度に認められる。";
    return r;
  };

  it("必要事項が揃えば指摘しない", () => {
    expect(review(withSearch()).filter((x) => x.severity === "必須")).toEqual([]);
  });

  it("場所・目的物・必要性の欠落を指摘する", () => {
    const r = base();
    r.measures.search = true;
    expect(ids(r)).toEqual(
      expect.arrayContaining(["search-place", "search-item", "search-need"]),
    );
  });

  it("包括的な目的物の記載を特定性の問題として指摘する", () => {
    const r = withSearch();
    r.seizures[0].items.push("本件に関係する一切の物件");
    const f = review(r).find((x) => x.id === "search-overbroad");
    expect(f?.basis).toContain("憲法第35条");
  });

  it("別紙が対応していない場所を指摘する", () => {
    const r = withSearch();
    const p2 = blankPlace();
    p2.id = "pl2";
    p2.label = "被疑者使用車両";
    r.places.push(p2);
    const f = review(r).find((x) => x.id === "search-uncovered");
    expect(f?.message).toContain("被疑者使用車両");
  });
});

describe("審査エンジン: リモートアクセス", () => {
  it("複写すべき範囲の欠落を必須指摘する", () => {
    const r = base();
    r.measures.search = true;
    r.measures.remoteAccess = true;
    const f = review(r).find((x) => x.id === "remote-scope");
    expect(f?.basis).toContain("第219条第2項");
  });

  it("接続元となる電子計算機が目的物に無ければ指摘する", () => {
    const r = base();
    r.measures.search = true;
    r.measures.remoteAccess = true;
    r.seizures = [{ id: "g1", placeLabel: "被疑者方", items: ["衣類"] }];
    expect(ids(r)).toContain("remote-device");
  });

  it("端末が目的物にあれば指摘しない", () => {
    const r = base();
    r.measures.search = true;
    r.measures.remoteAccess = true;
    r.seizures = [{ id: "g1", placeLabel: "被疑者方", items: ["被疑者が使用する携帯電話機"] }];
    expect(ids(r)).not.toContain("remote-device");
  });

  it("捜索差押えを伴わないリモートアクセスを指摘する", () => {
    const r = base();
    r.measures.remoteAccess = true;
    expect(ids(r)).toContain("remote-without-search");
  });
});

describe("審査エンジン: 夜間執行", () => {
  it("理由の無い夜間執行を必須指摘する", () => {
    const r = base();
    r.measures.search = true;
    r.measures.nightExecution = true;
    const p = blankPlace();
    p.id = "pl1";
    p.label = "被疑者方居室";
    p.nightExecution = true;
    r.places = [p];
    const f = review(r).find((x) => x.id === "night-reason");
    expect(f?.basis).toContain("第116条");
    expect(f?.message).toContain("被疑者方居室");
  });

  it("場所にチェックしても処分を選んでいなければ指摘する", () => {
    const r = base();
    const p = blankPlace();
    p.nightExecution = true;
    r.places = [p];
    expect(ids(r)).toContain("night-unchecked");
  });
});

describe("審査エンジン: 強制採尿・有効期間", () => {
  it("強制採尿で目的物に尿が無ければ指摘する", () => {
    const r = base();
    r.measures.urine = true;
    r.urineText = "任意提出を拒否している。";
    expect(ids(r)).toContain("urine-item");
  });

  it("有効期間延長の事由が無ければ指摘する", () => {
    const r = base();
    r.measures.extendedTerm = true;
    expect(ids(r)).toContain("term-reason");
  });
});

describe("充足率", () => {
  it("必須指摘ほど大きく減点する", () => {
    const clean = summarize(review(base()));
    expect(clean.score).toBe(100);
    const r = base();
    r.crimeName = "";
    r.penalCode = "";
    const dirty = summarize(review(r));
    expect(dirty.counts.必須).toBe(2);
    expect(dirty.score).toBeLessThan(clean.score);
  });

  it("参考指摘は減点しない", () => {
    const findings = [
      { id: "a", severity: "参考" as const, section: "", message: "", basis: "", hint: "" },
    ];
    expect(summarize(findings).score).toBe(100);
  });
});

describe("審査エンジン: 文例の差込み残り", () => {
  it("未置換の差込み箇所を必須指摘する", () => {
    const r = base();
    r.suspects[0].escapeText = "被疑者は、{{前科前歴}}を有し、逃亡するおそれがある。";
    const f = review(r).find((x) => x.id === "placeholder");
    expect(f?.severity).toBe("必須");
    expect(f?.message).toContain("1か所");
  });

  it("複数箇所の残りをまとめて数える", () => {
    const r = base();
    r.suspects[0].escapeText = "{{前科前歴}}";
    r.kengiText = "{{根拠}}";
    r.measures.search = true;
    r.searchText = "{{場所}}に{{目的物}}が存在する。";
    const f = review(r).find((x) => x.id === "placeholder");
    expect(f?.message).toContain("3か所");
  });

  it("置換済みなら指摘しない", () => {
    expect(review(base()).map((x) => x.id)).not.toContain("placeholder");
  });
});
