import { percent, signedPercent, signedYen, today, yen } from "./format";
import type { Change } from "./history";
import { assetKindLabels, type PortfolioDoc } from "./types";
import { byKind, byOwner, totalValue, type Valued } from "./valuation";

/**
 * 総額だけ / 内訳込み の2段階。
 * LINEのトークは標準でエンドツーエンド暗号化されないため、
 * 内訳を載せない選択肢を必ず残しておく。
 */
export type SummaryDetail = "totalOnly" | "full";

export type SummaryInput = {
  valued: Valued[];
  docs: PortfolioDoc[];
  change: Change | null;
  detail: SummaryDetail;
  now: Date;
};

export function buildSummary({ valued, docs, change, detail, now }: SummaryInput): string {
  const total = totalValue(valued);
  const lines: string[] = [`【世帯資産サマリー】${today(now)}時点`];

  const changeText = change
    ? `（前回 ${change.previous.month} 比 ${signedYen(change.diff)}${
        change.rate === null ? "" : ` / ${signedPercent(change.rate)}`
      }）`
    : "";
  lines.push(`世帯合計 ${yen(total)}${changeText}`);

  if (detail === "full") {
    lines.push("", "■ 持ち主別");
    for (const row of byOwner(valued)) {
      lines.push(`  ${row.label}  ${yen(row.value)}  (${percent(row.share)})`);
    }

    lines.push("", "■ 資産クラス別");
    for (const row of byKind(valued, (k) => assetKindLabels[k])) {
      if (row.value === 0) continue;
      lines.push(`  ${row.label}  ${yen(row.value)}  (${percent(row.share)})`);
    }
  }

  const dated = docs.filter((doc) => doc.updatedAt);
  if (dated.length > 0) {
    if (detail === "full") {
      lines.push("", "■ データ更新日");
      for (const doc of dated) {
        lines.push(`  ${doc.ownerName}: ${doc.updatedAt.slice(0, 10)}`);
      }
    } else {
      // 総額のみのときは持ち主名も出さない。誰の資産が何件あるか自体を伏せるため
      const oldest = dated.map((doc) => doc.updatedAt).sort()[0];
      lines.push(`※ データ最終更新 ${oldest.slice(0, 10)}`);
    }
  }

  return lines.join("\n");
}
