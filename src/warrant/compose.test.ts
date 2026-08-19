import { describe, expect, it } from "vitest";
import { blankPlace, blankReport, blankSuspect, type Report } from "./domain";
import {
  composeArrestBrief,
  composeAttachments,
  composeReport,
  composeWarrantSheet,
} from "./compose";

const base = (): Report => {
  const r = blankReport("2026-02-02");
  r.classification = "捜査関係専用";
  r.addresseeOffice = "別府警察署長";
  r.addresseeTitle = "司法警察員警視";
  r.addresseeName = "甲野一郎";
  r.authorOffice = "別府警察署";
  r.authorTitle = "司法警察員警部補";
  r.authorName = "乙野二郎";
  r.agency = "大分県警察";
  r.crimeName = "暴行";
  r.penalCode = "刑法第208条";
  r.crimeFrom = { date: "2026-02-02", time: "13:25" };
  r.crimePlace = "大分県別府市○○町1番1号";
  r.tansho = "被害者からの通報による。";
  r.summary = "被疑者が被害者に暴行を加えた事案である。";
  r.hijitsu = "被疑者は、令和8年2月2日、暴行を加えたものである。";
  r.progress = [{ id: "p1", heading: "認知", body: "通報により認知した。" }];
  r.evidences = [{ id: "e1", name: "被害届" }];
  r.kengiText = "犯行嫌疑は相当である。";
  const s = blankSuspect();
  s.id = "s1";
  s.name = "丙野三郎";
  s.kana = "へいのさぶろう";
  s.honseki = "兵庫県尼崎市○○9丁目8番";
  s.jukyo = "兵庫県尼崎市○○9丁目8番2号";
  s.birthDate = "1967-11-17";
  s.zenka = "傷害等9回";
  s.escapeText = "重刑を恐れて逃亡するおそれがある。";
  r.suspects = [s];
  return r;
};

describe("報告書本文", () => {
  it("柱書に被疑者名・罪名・求める処分が入る", () => {
    const text = composeReport(base());
    expect(text).toContain(
      "被疑者丙野三郎に対する暴行被疑事件につき、強制捜査（逮捕）の必要性が認められるので、関係書類を添えて報告する。",
    );
  });

  it("作成日は和暦で出力する", () => {
    expect(composeReport(base())).toContain("令和8年2月2日");
  });

  it("人定欄は4文字幅に揃え、犯行時年齢を付す", () => {
    const text = composeReport(base());
    expect(text).toContain("本　　籍");
    expect(text).toContain("生年月日　昭和42年11月17日生（58歳）");
    expect(text).toContain("氏　　名　丙野三郎（へいのさぶろう）");
  });

  it("被疑者の人定欄は判明しない項目を「不詳」と明示する", () => {
    const r = base();
    r.suspects[0].jukyo = "";
    r.suspects[0].futyo = "大分県○○市○○町1番地の1";
    const text = composeReport(r);
    expect(text).toContain("住　　居　不詳");
    expect(text).toContain("附票住所　大分県○○市○○町1番地の1");
    expect(text).toContain("職　　業　不詳");
  });

  it("職業欄に組織名を括弧書きで併記する", () => {
    const r = base();
    r.suspects[0].shokugyo = "不詳";
    r.suspects[0].soshiki = "○○会組員";
    expect(composeReport(r)).toContain("職　　業　不詳（○○会組員）");
  });

  it("章番号は処分の増減に応じて振り直される", () => {
    const withArrest = composeReport(base());
    const r = base();
    r.measures.search = true;
    r.measures.inspection = true;
    r.searchText = "蓋然性が認められる。";
    r.inspectionText = "写真撮影の必要がある。";
    const p = blankPlace();
    p.id = "pl1";
    p.label = "被疑者方居室";
    p.address = "兵庫県尼崎市○○9丁目8番2号";
    p.forInspection = true;
    r.places = [p];
    r.seizures = [{ id: "g1", placeLabel: "被疑者方居室", items: ["衣類"] }];
    const withSearch = composeReport(r);

    // 逮捕のみでは場所の節が出ない。
    expect(withArrest).not.toContain("捜索差押え・検証をすべき場所");
    expect(withSearch).toContain("捜索差押え・検証をすべき場所");
    // 節が増えても連番が崩れないこと。
    const nums = withSearch
      .split("\n")
      .filter((l) => /^\d+ \S/.test(l))
      .map((l) => Number(l.split(" ")[0]));
    expect(nums).toEqual(nums.map((_, i) => i + 1));
  });

  it("求める処分が複数なら柱書に並べる", () => {
    const r = base();
    r.measures.search = true;
    r.measures.inspection = true;
    expect(composeReport(r)).toContain("強制捜査（逮捕、捜索差押え、検証）の必要性");
  });

  it("複数被疑者は外数表記になり、逮捕の必要性を枝番で書き分ける", () => {
    const r = base();
    const s2 = blankSuspect();
    s2.id = "s2";
    s2.name = "丁野四郎";
    s2.birthDate = "1990-01-01";
    s2.escapeText = "逃亡するおそれがある。";
    s2.inchi = "中津警察署";
    r.suspects.push(s2);
    r.suspects[0].inchi = "別府警察署";
    const text = composeReport(r);
    expect(text).toContain("被疑者丙野三郎外1名に対する暴行被疑事件");
    expect(text).toContain("ア 被疑者丙野三郎");
    expect(text).toContain("イ 被疑者丁野四郎");
    expect(text).toContain("被疑者丙野三郎　別府警察署");
    expect(text).toContain("被疑者丁野四郎　中津警察署");
  });

  it("秘匿措置の被害者は住居を伏せる", () => {
    const r = base();
    r.people = [
      {
        id: "v1",
        role: "被害者",
        name: "戊野五郎",
        kana: "",
        honseki: "大分県○○市○○町1番",
        jukyo: "大分県○○市○○町1番1号",
        shokugyo: "会社員",
        birthDate: "1999-08-11",
        hidden: true,
        hiddenReason: "暴力団事件につき秘匿とする",
        note: "",
      },
    ];
    const text = composeReport(r);
    expect(text).toContain("住　　居　暴力団事件につき秘匿とする");
    expect(text).not.toContain("大分県○○市○○町1番1号");
  });

  it("犯罪日時は期間表記になる", () => {
    const r = base();
    r.crimeTo = { date: "2026-02-02", time: "14:10" };
    expect(composeReport(r)).toContain(
      "令和8年2月2日午後1時25分頃から同日午後2時10分頃までの間",
    );
  });
});

describe("別紙", () => {
  it("被疑事実の要旨は常に別紙1になる", () => {
    const atts = composeAttachments(base());
    expect(atts[0]).toMatchObject({ key: "hijitsu", no: 1, title: "被疑事実の要旨" });
  });

  it("処分に応じて別紙が増え、本文の引用番号が追従する", () => {
    const r = base();
    r.measures.search = true;
    r.measures.remoteAccess = true;
    r.measures.nightExecution = true;
    r.searchText = "蓋然性が認められる。";
    r.remoteScope = "使用者のアカウントによりアクセス可能な領域";
    r.remoteText = "サーバ領域にのみ証拠が存在する可能性が高い。";
    const p = blankPlace();
    p.id = "pl1";
    p.label = "被疑者方居室";
    p.address = "兵庫県尼崎市○○9丁目8番2号";
    p.nightExecution = true;
    p.nightReason = "着手が日没後に及ぶ可能性がある。";
    r.places = [p];
    r.seizures = [{ id: "g1", placeLabel: "被疑者方居室", items: ["被疑者が使用する携帯電話機"] }];

    const atts = composeAttachments(r);
    expect(atts.map((a) => a.key)).toEqual([
      "hijitsu",
      "places",
      "seizure-g1",
      "remoteScope",
      "night",
    ]);

    const text = composeReport(r);
    expect(text).toContain("別紙2記載のとおり");
    expect(text).toContain("別紙3（被疑者方居室）記載のとおり");
    expect(text).toContain("別紙4記載のとおり");
    expect(text).toContain("別紙5記載のとおり");
  });

  it("捜索場所と検証場所を書き分ける", () => {
    const r = base();
    r.measures.search = true;
    r.measures.inspection = true;
    r.searchText = "蓋然性が認められる。";
    r.inspectionText = "写真撮影の必要がある。";
    const home = blankPlace();
    home.id = "pl1";
    home.label = "被疑者方居室";
    home.address = "住所A";
    const office = blankPlace();
    office.id = "pl2";
    office.label = "○○組事務所";
    office.address = "住所B";
    office.forSearch = false; // 検証のみを求める場所
    office.forInspection = true;
    r.places = [home, office];
    r.seizures = [{ id: "g1", placeLabel: "被疑者方居室", items: ["衣類"] }];

    const body = composeAttachments(r).find((a) => a.key === "places")?.body ?? "";
    const search = body.slice(body.indexOf("第1"), body.indexOf("第2"));
    const inspect = body.slice(body.indexOf("第2"));
    expect(search).toContain("被疑者方居室");
    expect(search).not.toContain("○○組事務所");
    expect(inspect).toContain("○○組事務所");
    expect(inspect).not.toContain("被疑者方居室");
  });

  it("検証のみを求めるときは表題から捜索差押えが落ちる", () => {
    const r = base();
    r.measures.inspection = true;
    r.inspectionText = "写真撮影の必要がある。";
    const p = blankPlace();
    p.id = "pl1";
    p.label = "犯行現場";
    p.forSearch = false;
    p.forInspection = true;
    r.places = [p];
    const att = composeAttachments(r).find((a) => a.key === "places");
    expect(att?.title).toBe("検証をすべき場所");
    expect(composeReport(r)).toContain("検証をすべき場所");
    expect(composeReport(r)).not.toContain("捜索差押えをすべき場所");
  });

  it("差押目的物は番号付きで並ぶ", () => {
    const r = base();
    r.measures.search = true;
    r.seizures = [{ id: "g1", placeLabel: "被疑者方", items: ["衣類", "携帯電話機"] }];
    const a = composeAttachments(r).find((x) => x.key === "seizure-g1");
    expect(a?.body).toBe("1 衣類\n2 携帯電話機");
  });
});

describe("逮捕状請求書添付用の簡略報告書", () => {
  it("詳細版とは別の柱書と構成になる", () => {
    const text = composeArrestBrief(base());
    expect(text).toContain("裁判官からの逮捕状の発付を得て、捜査する必要性があるので");
    expect(text).toContain("被疑者が罪を犯したことを疑うに足りる相当な理由の疎明資料等");
    expect(text).toContain("逮捕の必要性");
    // 詳細版にしか無い節は含まれない。
    expect(text).not.toContain("捜査の経過");
    expect(text).not.toContain("強制捜査の必要性");
  });
});

describe("捜索差押許可状請求書の記載事項", () => {
  it("様式の7欄を出力し、該当なしを明示する", () => {
    const r = base();
    r.measures.search = true;
    r.seizures = [{ id: "g1", placeLabel: "被疑者方", items: ["衣類"] }];
    const p = blankPlace();
    p.id = "pl1";
    p.label = "被疑者方居室";
    r.places = [p];
    const text = composeWarrantSheet(r);
    expect(text).toContain("1 被疑者の氏名");
    expect(text).toContain("丙野三郎　昭和42年11月17日生（58歳）");
    expect(text).toContain("2 差し押さえるべき物");
    expect(text).toContain("3 捜索し又は検証すべき場所、身体若しくは物");
    expect(text).toContain("4 7日を超える有効期間を必要とするときは、その期間及び事由");
    expect(text).toContain("刑事訴訟法第218条第2項の規定による差押えをする必要があるとき");
    expect(text).toContain("6 日出前又は日没後に行う必要があるときは、その旨及び事由");
    expect(text).toContain("7 犯罪事実の要旨");
    expect(text).toContain("（該当なし）");
  });
});

describe("空欄の扱い", () => {
  it("未入力の節は出力しない", () => {
    const r = blankReport("2026-02-02");
    const text = composeReport(r);
    expect(text).not.toContain("事案の概要");
    expect(text).not.toContain("捜査の経過");
    expect(text).toContain("記");
  });
});
