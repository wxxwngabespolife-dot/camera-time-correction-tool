import { describe, expect, it } from "vitest";
import type { FundHolding, Holding, JpStockHolding, PortfolioDoc } from "./types";
import { assetKindLabels } from "./types";
import { byKind, byOwner, costOf, totalValue, valueAll, valueOf } from "./valuation";
import { exportFileName, parseImport } from "./transfer";
import { buildEntry, changeSince, upsertEntry } from "./history";
import { buildSummary } from "./summary";
import { buildUrl, fetchQuote, pickPath, toPrice } from "../prices/provider";

const base = { name: "", institution: "", note: "", createdAt: "", updatedAt: "" };

function doc(ownerId: string, ownerName: string, holdings: Holding[]): PortfolioDoc {
  return { schemaVersion: 1, ownerId, ownerName, updatedAt: "2026-08-01T00:00:00.000Z", holdings };
}

const stock: JpStockHolding = {
  ...base,
  id: "s1",
  kind: "jpStock",
  name: "トヨタ",
  code: "7203",
  shares: 100,
  avgCost: 2000,
  price: 2500,
  priceSource: "manual",
  priceAsOf: "",
};

const fund: FundHolding = {
  ...base,
  id: "f1",
  kind: "fund",
  name: "オルカン",
  code: "0331418A",
  units: 1_000_000,
  nav: 25000,
  acquisitionCost: 2_000_000,
  priceSource: "manual",
  priceAsOf: "",
};

describe("評価額の計算", () => {
  it("現金は残高がそのまま評価額になり、損益は出ない", () => {
    const cash: Holding = { ...base, id: "c1", kind: "cash", amount: 1_500_000 };
    expect(valueOf(cash)).toBe(1_500_000);
    expect(costOf(cash)).toBe(1_500_000);
  });

  it("日本株は株数×株価", () => {
    expect(valueOf(stock)).toBe(250_000);
    expect(costOf(stock)).toBe(200_000);
  });

  it("投信は基準価額が1万口あたりなので1万で割る", () => {
    // 100万口 × 25,000円 / 10,000口 = 250万円
    expect(valueOf(fund)).toBe(2_500_000);
    expect(costOf(fund)).toBe(2_000_000);
  });

  it("iDeCo・企業型DCは評価額と拠出累計をそのまま使う", () => {
    const dc: Holding = { ...base, id: "d1", kind: "dc", valuation: 3_000_000, contributed: 2_400_000 };
    expect(valueOf(dc)).toBe(3_000_000);
    expect(costOf(dc)).toBe(2_400_000);
  });

  it("取得原価0のときは騰落率をnullにして0除算を避ける", () => {
    const gift: Holding = { ...stock, id: "s2", avgCost: 0 };
    const [valued] = valueAll([doc("me", "太郎", [gift])]);
    expect(valued.gainRate).toBeNull();
  });
});

describe("集計", () => {
  const valued = valueAll([
    doc("me", "太郎", [stock]), // 250,000
    doc("spouse", "花子", [fund]), // 2,500,000
  ]);

  it("合計を出す", () => {
    expect(totalValue(valued)).toBe(2_750_000);
  });

  it("資産クラス別に構成比を出す", () => {
    const rows = byKind(valued, (k) => assetKindLabels[k]);
    const stocks = rows.find((r) => r.key === "jpStock")!;
    const funds = rows.find((r) => r.key === "fund")!;
    expect(stocks.share + funds.share).toBeCloseTo(1);
    expect(funds.value).toBe(2_500_000);
  });

  it("持ち主別に分けても各自の合計は保たれる", () => {
    const rows = byOwner(valued);
    expect(rows.map((r) => r.label)).toEqual(["太郎", "花子"]);
    expect(rows[0].value).toBe(250_000);
    expect(rows[1].value).toBe(2_500_000);
  });

  it("総額0でも構成比が NaN にならない", () => {
    const zero = valueAll([doc("me", "太郎", [{ ...base, id: "c0", kind: "cash", amount: 0 }])]);
    expect(byKind(zero, (k) => assetKindLabels[k]).every((r) => r.share === 0)).toBe(true);
  });
});

describe("相手データの取り込み", () => {
  const valid = JSON.stringify(doc("spouse", "花子", [stock]));

  it("正しいJSONを取り込める", () => {
    const result = parseImport(valid);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.ownerName).toBe("花子");
    expect(result.doc.holdings).toHaveLength(1);
  });

  it("JSONとして壊れていれば理由を返す", () => {
    const result = parseImport("{ぐちゃぐちゃ");
    expect(result.ok).toBe(false);
  });

  it("未対応のスキーマバージョンは拒否する", () => {
    const result = parseImport(JSON.stringify({ schemaVersion: 99, ownerId: "x", holdings: [] }));
    expect(result.ok).toBe(false);
  });

  it("持ち主IDがなければ拒否する（誰のデータか判別できないため）", () => {
    const result = parseImport(JSON.stringify({ schemaVersion: 1, holdings: [] }));
    expect(result.ok).toBe(false);
  });

  it("壊れた明細だけを捨てて、残りは取り込む", () => {
    const mixed = JSON.stringify({
      schemaVersion: 1,
      ownerId: "spouse",
      ownerName: "花子",
      updatedAt: "",
      holdings: [stock, { kind: "cash", name: "普通預金", amount: "たくさん" }, { kind: "宇宙" }],
    });
    const result = parseImport(mixed);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.holdings).toHaveLength(1);
    expect(result.warnings).toHaveLength(2);
  });

  it("ファイル名に使えない文字を落とす", () => {
    const name = exportFileName(doc("me", "太郎 / 山田", []), new Date("2026-08-05T00:00:00Z"));
    expect(name).toBe("assets-太郎山田-2026-08-05.json");
  });
});

describe("履歴", () => {
  const now = new Date("2026-08-05T00:00:00Z");
  const valued = valueAll([doc("me", "太郎", [stock])]);

  it("同じ月に何度記録しても1件に保たれる", () => {
    const first = buildEntry(valued, now);
    const second = { ...buildEntry(valued, now), total: 999 };
    const history = upsertEntry(upsertEntry([], first), second);
    expect(history).toHaveLength(1);
    expect(history[0].total).toBe(999);
  });

  it("前回比は当月の記録を無視して直前の月と比べる", () => {
    const history = [
      { month: "2026-06", recordedAt: "", total: 1_000_000, byOwner: {}, byKind: { cash: 0, jpStock: 0, fund: 0, dc: 0 } },
      { month: "2026-08", recordedAt: "", total: 5_000_000, byOwner: {}, byKind: { cash: 0, jpStock: 0, fund: 0, dc: 0 } },
    ];
    const change = changeSince(history, 1_500_000, now);
    expect(change?.previous.month).toBe("2026-06");
    expect(change?.diff).toBe(500_000);
    expect(change?.rate).toBeCloseTo(0.5);
  });

  it("過去の記録がなければ前回比を出さない", () => {
    expect(changeSince([], 100, now)).toBeNull();
  });
});

describe("共有テキスト", () => {
  const now = new Date("2026-08-05T00:00:00Z");
  const docs = [doc("me", "太郎", [stock]), doc("spouse", "花子", [fund])];
  const valued = valueAll(docs);

  it("内訳ありでは持ち主と資産クラスを載せる", () => {
    const text = buildSummary({ valued, docs, change: null, detail: "full", now });
    expect(text).toContain("世帯合計 2,750,000円");
    expect(text).toContain("太郎");
    expect(text).toContain(assetKindLabels.fund);
  });

  it("総額のみでは内訳を一切載せない", () => {
    const text = buildSummary({ valued, docs, change: null, detail: "totalOnly", now });
    expect(text).toContain("世帯合計 2,750,000円");
    expect(text).not.toContain("太郎");
    expect(text).not.toContain(assetKindLabels.fund);
  });

  it("残高0の資産クラスは行を出さない", () => {
    const text = buildSummary({ valued, docs, change: null, detail: "full", now });
    expect(text).not.toContain(assetKindLabels.dc);
  });
});

describe("価格プロバイダ", () => {
  const config = {
    id: "test",
    label: "テスト",
    urlTemplate: "https://example.test/quote?symbol={code}",
    pricePath: "data.0.close",
    headers: {},
  };

  const respond = (body: unknown, ok = true, status = 200) => async () => ({
    ok,
    status,
    json: async () => body,
  });

  it("URLの {code} を置換する", () => {
    expect(buildUrl(config.urlTemplate, "7203")).toBe("https://example.test/quote?symbol=7203");
  });

  it("配列添字を含むパスを辿れる", () => {
    expect(pickPath({ data: [{ close: 2500 }] }, "data.0.close")).toBe(2500);
    expect(pickPath({ data: [] }, "data.0.close")).toBeUndefined();
  });

  it("カンマ区切りの文字列価格も数値にする", () => {
    expect(toPrice("1,234.5")).toBe(1234.5);
    expect(toPrice("N/A")).toBeNull();
  });

  it("価格を取得できる", async () => {
    const result = await fetchQuote(config, "7203", respond({ data: [{ close: 2500 }] }));
    expect(result).toEqual({ code: "7203", ok: true, price: 2500 });
  });

  it("URLに {code} がなければ呼び出す前に弾く", async () => {
    const broken = { ...config, urlTemplate: "https://example.test/quote" };
    const result = await fetchQuote(broken, "7203", async () => {
      throw new Error("呼ばれてはいけない");
    });
    expect(result.ok).toBe(false);
  });

  it("通信失敗はCORSの可能性を添えて返す", async () => {
    const result = await fetchQuote(config, "7203", async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("CORS");
  });

  it("パスが外れていれば取得失敗として扱う", async () => {
    const result = await fetchQuote(config, "7203", respond({ data: [{ open: 1 }] }));
    expect(result.ok).toBe(false);
  });

  it("HTTPエラーはステータスを添えて返す", async () => {
    const result = await fetchQuote(config, "7203", respond({}, false, 429));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("429");
  });
});
