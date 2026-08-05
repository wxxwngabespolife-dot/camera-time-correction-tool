import { assetKinds, type AssetKind, type Holding, type PortfolioDoc } from "./types";

export type Valued = {
  holding: Holding;
  ownerId: string;
  ownerName: string;
  /** 現在の評価額（円） */
  value: number;
  /** 取得原価（円）。現金は評価額と同額とし、損益0になる */
  cost: number;
  gain: number;
  /** 原価0のときは null。0除算で Infinity を出さないため */
  gainRate: number | null;
};

export function valueOf(holding: Holding): number {
  switch (holding.kind) {
    case "cash":
      return holding.amount;
    case "jpStock":
      return holding.shares * holding.price;
    case "fund":
      // 基準価額は1万口あたりで表示されるため、口数に掛けたあと1万で割る
      return (holding.units * holding.nav) / 10000;
    case "dc":
      return holding.valuation;
  }
}

export function costOf(holding: Holding): number {
  switch (holding.kind) {
    case "cash":
      return holding.amount;
    case "jpStock":
      return holding.shares * holding.avgCost;
    case "fund":
      return holding.acquisitionCost;
    case "dc":
      return holding.contributed;
  }
}

export function valueHolding(holding: Holding, doc: PortfolioDoc): Valued {
  const value = valueOf(holding);
  const cost = costOf(holding);
  return {
    holding,
    ownerId: doc.ownerId,
    ownerName: doc.ownerName,
    value,
    cost,
    gain: value - cost,
    gainRate: cost === 0 ? null : (value - cost) / cost,
  };
}

export function valueAll(docs: PortfolioDoc[]): Valued[] {
  return docs.flatMap((doc) => doc.holdings.map((h) => valueHolding(h, doc)));
}

export type Breakdown<K extends string> = {
  key: K;
  label: string;
  value: number;
  cost: number;
  gain: number;
  /** 全体に占める構成比。総額0のときは0 */
  share: number;
};

function sum(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

export function totalValue(valued: Valued[]): number {
  return sum(valued.map((v) => v.value));
}

export function totalCost(valued: Valued[]): number {
  return sum(valued.map((v) => v.cost));
}

function group<K extends string>(
  valued: Valued[],
  keys: readonly K[],
  keyOf: (v: Valued) => K,
  labelOf: (key: K) => string,
): Breakdown<K>[] {
  const total = totalValue(valued);
  return keys.map((key) => {
    const rows = valued.filter((v) => keyOf(v) === key);
    const value = totalValue(rows);
    const cost = totalCost(rows);
    return {
      key,
      label: labelOf(key),
      value,
      cost,
      gain: value - cost,
      share: total === 0 ? 0 : value / total,
    };
  });
}

export function byKind(valued: Valued[], labelOf: (k: AssetKind) => string): Breakdown<AssetKind>[] {
  return group(valued, assetKinds, (v) => v.holding.kind, labelOf);
}

export function byOwner(valued: Valued[]): Breakdown<string>[] {
  // 表示順を安定させるため、登場順にownerIdを拾う
  const ids: string[] = [];
  const names = new Map<string, string>();
  for (const v of valued) {
    if (!names.has(v.ownerId)) {
      ids.push(v.ownerId);
      names.set(v.ownerId, v.ownerName);
    }
  }
  return group(valued, ids, (v) => v.ownerId, (id) => names.get(id) ?? id);
}

export function emptyKindTotals(): Record<AssetKind, number> {
  return { cash: 0, jpStock: 0, fund: 0, dc: 0 };
}
