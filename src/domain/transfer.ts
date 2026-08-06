import { assetKinds, type AssetKind, type Holding, type PortfolioDoc } from "./types";

export type ImportResult =
  | { ok: true; doc: PortfolioDoc; warnings: string[] }
  | { ok: false; error: string };

export function exportJson(doc: PortfolioDoc): string {
  return JSON.stringify(doc, null, 2);
}

export function exportFileName(doc: PortfolioDoc, now: Date): string {
  const date = now.toISOString().slice(0, 10);
  // ファイル名に使えない文字と空白を落とす
  const safeName = doc.ownerName.replace(/[^\p{L}\p{N}]/gu, "") || doc.ownerId;
  return `assets-${safeName}-${date}.json`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function parseHolding(raw: unknown, index: number, warnings: string[]): Holding | null {
  if (!isRecord(raw)) {
    warnings.push(`${index + 1}件目: オブジェクトではないため取り込みませんでした`);
    return null;
  }
  const kind = raw.kind;
  if (typeof kind !== "string" || !(assetKinds as readonly string[]).includes(kind)) {
    warnings.push(`${index + 1}件目: 未知の資産クラス「${String(kind)}」のため取り込みませんでした`);
    return null;
  }
  const base = {
    id: str(raw.id) || `imported-${index}`,
    name: str(raw.name),
    institution: str(raw.institution),
    note: str(raw.note),
    createdAt: str(raw.createdAt),
    updatedAt: str(raw.updatedAt),
  };
  const fail = (field: string): null => {
    warnings.push(`${index + 1}件目「${base.name}」: ${field} が数値でないため取り込みませんでした`);
    return null;
  };

  switch (kind as AssetKind) {
    case "cash": {
      const amount = num(raw.amount);
      if (amount === null) return fail("残高");
      return { ...base, kind: "cash", amount };
    }
    case "jpStock": {
      const shares = num(raw.shares);
      const price = num(raw.price);
      const avgCost = num(raw.avgCost);
      if (shares === null) return fail("株数");
      if (price === null) return fail("株価");
      return {
        ...base,
        kind: "jpStock",
        code: str(raw.code),
        shares,
        price,
        avgCost: avgCost ?? 0,
        priceSource: raw.priceSource === "auto" ? "auto" : "manual",
        priceAsOf: str(raw.priceAsOf),
      };
    }
    case "fund": {
      const units = num(raw.units);
      const nav = num(raw.nav);
      const acquisitionCost = num(raw.acquisitionCost);
      if (units === null) return fail("口数");
      if (nav === null) return fail("基準価額");
      return {
        ...base,
        kind: "fund",
        code: str(raw.code),
        units,
        nav,
        acquisitionCost: acquisitionCost ?? 0,
        priceSource: raw.priceSource === "auto" ? "auto" : "manual",
        priceAsOf: str(raw.priceAsOf),
      };
    }
    case "dc": {
      const valuation = num(raw.valuation);
      const contributed = num(raw.contributed);
      if (valuation === null) return fail("評価額");
      return { ...base, kind: "dc", valuation, contributed: contributed ?? 0 };
    }
  }
}

/**
 * 相手から受け取ったJSONを検証する。
 * 壊れた明細は捨てて残りを活かす（1件の不正で全部が入らないほうが困るため）。
 */
export function parseImport(text: string): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "JSONとして読めませんでした。ファイルの中身を確認してください。" };
  }
  if (!isRecord(raw)) {
    return { ok: false, error: "資産データの形式ではありません。" };
  }
  if (raw.schemaVersion !== 1) {
    return {
      ok: false,
      error: `対応していないバージョンです（schemaVersion: ${String(raw.schemaVersion)}）。送信側のアプリを更新してください。`,
    };
  }
  const ownerId = str(raw.ownerId);
  if (!ownerId) {
    return { ok: false, error: "持ち主IDが入っていないため、誰のデータか判別できません。" };
  }
  if (!Array.isArray(raw.holdings)) {
    return { ok: false, error: "保有資産の一覧が入っていません。" };
  }

  const warnings: string[] = [];
  const holdings = raw.holdings
    .map((h, i) => parseHolding(h, i, warnings))
    .filter((h): h is Holding => h !== null);

  return {
    ok: true,
    warnings,
    doc: {
      schemaVersion: 1,
      ownerId,
      ownerName: str(raw.ownerName) || ownerId,
      updatedAt: str(raw.updatedAt),
      holdings,
    },
  };
}
