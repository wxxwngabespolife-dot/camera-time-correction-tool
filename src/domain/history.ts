import { monthOf } from "./format";
import { byKind, byOwner, emptyKindTotals, totalValue, type Valued } from "./valuation";
import { assetKindLabels, type HistoryEntry } from "./types";

export function buildEntry(valued: Valued[], now: Date): HistoryEntry {
  const byKindTotals = emptyKindTotals();
  for (const row of byKind(valued, (k) => assetKindLabels[k])) {
    byKindTotals[row.key] = row.value;
  }
  const byOwnerTotals: Record<string, number> = {};
  for (const row of byOwner(valued)) {
    byOwnerTotals[row.label] = row.value;
  }
  return {
    month: monthOf(now),
    recordedAt: now.toISOString(),
    total: totalValue(valued),
    byOwner: byOwnerTotals,
    byKind: byKindTotals,
  };
}

/** 同月の記録は上書きする。月の途中で何度押しても履歴が汚れないようにするため */
export function upsertEntry(history: HistoryEntry[], entry: HistoryEntry): HistoryEntry[] {
  const rest = history.filter((e) => e.month !== entry.month);
  return [...rest, entry].sort((a, b) => a.month.localeCompare(b.month));
}

export type Change = {
  previous: HistoryEntry;
  diff: number;
  /** 前回総額が0のときは null */
  rate: number | null;
};

/** 直近の記録（当月ぶんを除く）と比べた増減 */
export function changeSince(history: HistoryEntry[], currentTotal: number, now: Date): Change | null {
  const month = monthOf(now);
  const past = history.filter((e) => e.month < month);
  const previous = past[past.length - 1];
  if (!previous) return null;
  return {
    previous,
    diff: currentTotal - previous.total,
    rate: previous.total === 0 ? null : (currentTotal - previous.total) / previous.total,
  };
}
