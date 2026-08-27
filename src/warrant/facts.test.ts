import { describe, expect, it } from "vitest";
import { blankPerson, blankReport, blankSuspect, type Report } from "./domain";
import { crimeByKey, type Crime } from "./crimes";
import { composeFact, derivedSlots, missingElements } from "./facts";

const c = (key: string): Crime => {
  const found = crimeByKey(key);
  if (!found) throw new Error(`未収録の罪名: ${key}`);
  return found;
};

const base = (): Report => {
  const r = blankReport("2026-02-02");
  r.crimeFrom = { date: "2022-01-27", time: "18:23" };
  r.crimeTo = { date: "2022-01-27", time: "19:21" };
  r.crimePlace = "大分県○○市○○町二丁目42番地\n株式会社○○　○○店";
  const s = blankSuspect();
  s.id = "s1";
  s.name = "丙野三郎";
  r.suspects = [s];
  const v = blankPerson("被害者");
  v.id = "v1";
  v.name = "戊野五郎";
  r.people = [v];
  return r;
};

describe("自動で決まるスロット", () => {
  it("犯罪日時・場所・被害者を報告書から引く", () => {
    const d = derivedSlots(base());
    expect(d.日時).toBe("令和4年1月27日午後6時23分頃から同日午後7時21分頃までの間");
    expect(d.場所).toBe("大分県○○市○○町二丁目42番地株式会社○○　○○店");
    expect(d.被害者).toBe("戊野五郎");
    expect(d.共謀).toBe("");
  });

  it("被疑者が複数なら共謀を差し込む", () => {
    const r = base();
    const s2 = blankSuspect();
    s2.id = "s2";
    s2.name = "丁野四郎";
    r.suspects.push(s2);
    expect(derivedSlots(r).共謀).toBe("共謀の上、");
  });
});

describe("犯罪事実の組み立て", () => {
  it("構成要件要素を差し込んで定型文を完成させる", () => {
    const r = base();
    const { text, missing } = composeFact(c("extortion"), r, {
      脅迫文言: "「お前、ほんとに殺すぞ」",
      財物: "現金40万円",
      交付の日時場所: "同日同所において",
    });
    expect(missing).toEqual([]);
    expect(text).toBe(
      "被疑者は、戊野五郎から金員を喝取しようと企て、令和4年1月27日午後6時23分頃から同日午後7時21分頃までの間、大分県○○市○○町二丁目42番地株式会社○○　○○店において、同人に対し、「お前、ほんとに殺すぞ」などと語気鋭く申し向けて脅迫し、同人をして、その要求に応じなければ自己の身体等にいかなる危害を加えられるかもしれないと畏怖させ、よって、同日同所において、同人から現金40万円の交付を受けてこれを喝取したものである。",
    );
  });

  it("被疑者が複数なら「被疑者両名は、共謀の上、」となる", () => {
    const r = base();
    const s2 = blankSuspect();
    s2.id = "s2";
    s2.name = "丁野四郎";
    r.suspects.push(s2);
    const { text } = composeFact(c("assault"), r, { 暴行の態様: "その左肩に自己の右肩をぶつける" });
    expect(text.startsWith("被疑者両名は、共謀の上、")).toBe(true);
  });

  it("未入力の必須要素は【項目名】として残し、欠落として返す", () => {
    const { text, missing } = composeFact(c("injury"), base(), {
      暴行の態様: "その顔面を手拳で殴打する",
    });
    expect(text).toContain("【傷害の内容】");
    expect(text).toContain("【加療期間】");
    expect(missing.map((m) => m.label)).toEqual(["加療期間", "傷害の内容"]);
  });

  it("任意の要素は空欄でも欠落にせず、文から詰めて出力する", () => {
    const { text, missing } = composeFact(c("theft"), base(), {
      被害品: "現金5万円在中の財布1個",
    });
    expect(missing).toEqual([]);
    expect(text).not.toContain("【");
    expect(text).toContain("現金5万円在中の財布1個を窃取したものである。");
  });

  it("未遂は結語を差し替える", () => {
    const { text } = composeFact(
      c("extortion"),
      base(),
      { 脅迫文言: "「金を出せ」", 財物: "現金200万円" },
      { attempt: true },
    );
    expect(text.endsWith("喝取したものであるが、その目的を遂げなかったものである。")).toBe(true);
  });

  it("読点の重なりを整える", () => {
    // 侵入方法は任意要素。空欄でも「、、」が残らないこと。
    const { text } = composeFact(c("trespass"), base(), { 侵入先: "同人方居宅" });
    expect(text).not.toContain("、、");
    expect(text).toContain("正当な理由がないのに、同人方居宅に侵入したものである。");
  });
});

describe("構成要件要素の欠落", () => {
  it("必須要素のみを欠落として数える", () => {
    expect(missingElements(c("theft"), {}).map((e) => e.slot)).toEqual(["被害品"]);
    expect(missingElements(c("theft"), { 被害品: "財布1個" })).toEqual([]);
  });

  it("空白のみの入力は未入力として扱う", () => {
    expect(missingElements(c("assault"), { 暴行の態様: "  " })).toHaveLength(1);
  });
});

describe("罪名データベースの整合", () => {
  it("定型文が参照するスロットは、要素か自動スロットのいずれかで定義されている", () => {
    const auto = new Set(["日時", "場所", "被害者", "共謀"]);
    crimeByKey("extortion"); // 収録確認
    for (const crime of [
      "assault",
      "injury",
      "injuryDeath",
      "murder",
      "intimidation",
      "extortion",
      "coercion",
      "theft",
      "robbery",
      "robberyInjury",
      "postRobbery",
      "fraud",
      "computerFraud",
      "embezzlementBusiness",
      "trespass",
      "damage",
      "obstruction",
      "confinement",
      "confinementDeath",
      "arson",
      "indecency",
      "sexualAssault",
      "stimulantUse",
      "stimulantPossession",
    ]) {
      const cr = c(crime);
      const slots = new Set(cr.elements.map((e) => e.slot));
      const used = [...cr.factTemplate.matchAll(/\{(.+?)\}/g)].map((m) => m[1]);
      for (const u of used) {
        expect(auto.has(u) || slots.has(u), `${crime}: 未定義のスロット ${u}`).toBe(true);
      }
      // 定義した要素が定型文で使われていないことがないように。
      for (const e of cr.elements) {
        expect(used.includes(e.slot), `${crime}: 未使用の要素 ${e.slot}`).toBe(true);
      }
    }
  });
});
