import { describe, expect, it } from "vitest";
import { crimeByKey, type Crime } from "./crimes";
import { prescriptionOf, prescriptionStatus } from "./prescription";

const c = (key: string): Crime => {
  const found = crimeByKey(key);
  if (!found) throw new Error(`未収録の罪名: ${key}`);
  return found;
};

describe("公訴時効の期間（刑訴法第250条第2項・人を死亡させた罪以外）", () => {
  it("死刑に当たる罪は25年", () => {
    // 現住建造物等放火（死刑を含む）は人を死亡させた罪ではない。
    const p = prescriptionOf(c("arson"));
    expect(p.years).toBe(25);
    expect(p.basis).toContain("第250条第2項第1号");
  });

  it("無期に当たる罪は15年", () => {
    const p = prescriptionOf(c("robberyInjury")); // 無期又は6年以上
    expect(p.years).toBe(15);
    expect(p.basis).toContain("第2号");
  });

  it("長期15年以上は10年", () => {
    expect(prescriptionOf(c("injury")).years).toBe(10); // 15年以下の拘禁刑
    expect(prescriptionOf(c("robbery")).years).toBe(10); // 5年以上の有期＝長期20年
  });

  it("長期10年以上15年未満は7年", () => {
    expect(prescriptionOf(c("extortion")).years).toBe(7); // 10年以下の拘禁刑
    expect(prescriptionOf(c("theft")).years).toBe(7);
    expect(prescriptionOf(c("fraud")).years).toBe(7);
  });

  it("長期5年以上10年未満は5年", () => {
    expect(prescriptionOf(c("confinement")).years).toBe(5); // 3月以上7年以下
  });

  it("長期5年未満は3年", () => {
    expect(prescriptionOf(c("assault")).years).toBe(3); // 2年以下
    expect(prescriptionOf(c("intimidation")).years).toBe(3);
    expect(prescriptionOf(c("trespass")).years).toBe(3); // 3年以下
  });
});

describe("公訴時効の期間（刑訴法第250条第1項・人を死亡させた罪）", () => {
  it("死刑に当たるものは公訴時効の適用がない", () => {
    const p = prescriptionOf(c("murder"));
    expect(p.years).toBeNull();
    expect(p.basis).toContain("第250条第1項柱書");
  });

  it("長期20年に当たるものは20年", () => {
    expect(prescriptionOf(c("injuryDeath")).years).toBe(20); // 3年以上の有期＝長期20年
    expect(prescriptionOf(c("confinementDeath")).years).toBe(20);
  });

  it("同じ長期20年でも、人を死亡させた罪かどうかで期間が変わる", () => {
    // 強盗（長期20年・非致死）は10年、傷害致死（長期20年・致死）は20年。
    expect(prescriptionOf(c("robbery")).years).toBe(10);
    expect(prescriptionOf(c("injuryDeath")).years).toBe(20);
  });
});

describe("性犯罪の加算（刑訴法第250条第3項・第4項）", () => {
  it("第3項により5年加算する", () => {
    const p = prescriptionOf(c("sexualAssault")); // 本則10年
    expect(p.years).toBe(15);
    expect(p.extensions[0].reason).toContain("第250条第3項");

    const q = prescriptionOf(c("indecency")); // 本則7年
    expect(q.years).toBe(12);
  });

  it("被害者が犯行時18歳未満なら第4項の加算も算入する", () => {
    const p = prescriptionOf(c("sexualAssault"), {
      victimBirthDate: "2015-04-01",
      crimeEndDate: "2026-04-01", // 犯行時11歳
    });
    // 本則10年 + 第3項5年 + 第4項7年（18-11）
    expect(p.years).toBe(22);
    expect(p.extensions).toHaveLength(2);
    expect(p.extensions[1].reason).toContain("第250条第4項");
  });

  it("被害者が18歳以上なら第4項の加算はしない", () => {
    const p = prescriptionOf(c("sexualAssault"), {
      victimBirthDate: "2000-01-01",
      crimeEndDate: "2026-04-01",
    });
    expect(p.years).toBe(15);
    expect(p.extensions).toHaveLength(1);
  });

  it("性犯罪以外では被害者の年齢による加算をしない", () => {
    const p = prescriptionOf(c("assault"), {
      victimBirthDate: "2015-04-01",
      crimeEndDate: "2026-04-01",
    });
    expect(p.years).toBe(3);
    expect(p.extensions).toEqual([]);
  });
});

describe("満了日の算出（初日算入・刑訴法第55条第1項但書）", () => {
  it("満了日は起算日のN年後の応当日の前日", () => {
    // 暴行（3年）: 令和5年1月1日に犯した場合、満了は令和7年12月31日。
    const st = prescriptionStatus(c("assault"), "2023-01-01", "2026-01-01");
    expect(st?.expiryDate).toBe("2025-12-31");
  });

  it("残日数と満了の判定", () => {
    const st = prescriptionStatus(c("assault"), "2023-01-01", "2025-12-31");
    expect(st?.remainingDays).toBe(0);
    expect(st?.expired).toBe(false);

    const after = prescriptionStatus(c("assault"), "2023-01-01", "2026-01-01");
    expect(after?.remainingDays).toBe(-1);
    expect(after?.expired).toBe(true);
  });

  it("うるう日を起算日としても満了日を返す", () => {
    // 2024-02-29 + 3年 → 2027-02-28（応当日なし）→ その前日 2027-02-27。
    const st = prescriptionStatus(c("assault"), "2024-02-29", "2026-01-01");
    expect(st?.expiryDate).toBe("2027-02-27");
  });

  it("時効の適用がない罪は満了日を返さない", () => {
    const st = prescriptionStatus(c("murder"), "1990-01-01", "2026-01-01");
    expect(st?.expiryDate).toBeNull();
    expect(st?.expired).toBe(false);
  });

  it("起算日が不正なら算出しない", () => {
    expect(prescriptionStatus(c("assault"), "", "2026-01-01")).toBeNull();
  });
});
