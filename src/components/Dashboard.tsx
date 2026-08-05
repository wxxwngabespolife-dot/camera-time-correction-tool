import { percent, signedPercent, signedYen, yen } from "../domain/format";
import type { Change } from "../domain/history";
import { assetKindLabels, type AssetKind, type HistoryEntry } from "../domain/types";
import { byKind, byOwner, totalCost, totalValue, type Valued } from "../domain/valuation";

const kindColor: Record<AssetKind, string> = {
  cash: "bg-sky-500",
  jpStock: "bg-emerald-500",
  fund: "bg-indigo-500",
  dc: "bg-amber-500",
};

function StackedBar({ rows }: { rows: { key: string; label: string; share: number; color: string }[] }) {
  const visible = rows.filter((r) => r.share > 0);
  if (visible.length === 0) {
    return <div className="h-3 w-full rounded-full bg-slate-200" />;
  }
  return (
    <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200">
      {visible.map((row) => (
        <div
          key={row.key}
          className={row.color}
          style={{ width: `${row.share * 100}%` }}
          title={`${row.label} ${percent(row.share)}`}
        />
      ))}
    </div>
  );
}

function HistoryChart({ history }: { history: HistoryEntry[] }) {
  if (history.length < 2) {
    return (
      <p className="safe-note">
        記録が2か月分たまるとグラフが出ます（今 {history.length} 件）。
      </p>
    );
  }
  const width = 640;
  const height = 140;
  const pad = 8;
  const values = history.map((e) => e.total);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const points = history
    .map((entry, i) => {
      const x = pad + (i / (history.length - 1)) * (width - pad * 2);
      const y = height - pad - ((entry.total - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="資産総額の推移">
        <polyline points={points} fill="none" stroke="#4f46e5" strokeWidth="2.5" />
      </svg>
      <div className="flex justify-between">
        <span className="safe-note">
          {history[0].month} {yen(history[0].total)}
        </span>
        <span className="safe-note">
          {history[history.length - 1].month} {yen(history[history.length - 1].total)}
        </span>
      </div>
    </div>
  );
}

type Props = {
  valued: Valued[];
  history: HistoryEntry[];
  change: Change | null;
  onRecord: () => void;
};

export default function Dashboard({ valued, history, change, onRecord }: Props) {
  const total = totalValue(valued);
  const cost = totalCost(valued);
  const gain = total - cost;
  const kinds = byKind(valued, (k) => assetKindLabels[k]);
  const owners = byOwner(valued);

  return (
    <div className="space-y-4">
      <section className="card">
        <p className="text-sm font-semibold text-slate-500">世帯合計</p>
        <p className="text-3xl font-bold">{yen(total)}</p>
        {change && (
          <p className="mt-1 text-sm font-semibold text-slate-600">
            前回 {change.previous.month} 比 {signedYen(change.diff)}
            {change.rate !== null && ` / ${signedPercent(change.rate)}`}
          </p>
        )}
        <p className="safe-note mt-2">
          取得原価 {yen(cost)} ／ 評価損益 {signedYen(gain)}
          {cost > 0 && ` (${signedPercent(gain / cost)})`}
        </p>
        <p className="safe-note mt-1">
          現金・預金は評価損益に影響しません（取得原価＝残高として扱っています）。
        </p>
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-bold">資産クラス別</h2>
        <StackedBar rows={kinds.map((r) => ({ ...r, color: kindColor[r.key] }))} />
        <ul className="space-y-1">
          {kinds.map((row) => (
            <li key={row.key} className="flex items-center gap-2 text-sm">
              <span className={`inline-block h-3 w-3 rounded-sm ${kindColor[row.key]}`} />
              <span className="w-36 font-semibold">{row.label}</span>
              <span className="tabular-nums">{yen(row.value)}</span>
              <span className="safe-note">({percent(row.share)})</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-bold">持ち主別</h2>
        {owners.length === 0 ? (
          <p className="safe-note">まだ資産が登録されていません。</p>
        ) : (
          <ul className="space-y-2">
            {owners.map((row) => (
              <li key={row.key}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold">{row.label}</span>
                  <span className="tabular-nums">
                    {yen(row.value)} <span className="safe-note">({percent(row.share)})</span>
                  </span>
                </div>
                <div className="mt-1 h-2 w-full rounded-full bg-slate-200">
                  <div className="h-2 rounded-full bg-slate-700" style={{ width: `${row.share * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">推移</h2>
          <button className="btn bg-slate-900 text-white" type="button" onClick={onRecord}>
            今月の残高を記録
          </button>
        </div>
        <HistoryChart history={history} />
        <p className="safe-note">同じ月に何度記録しても、その月の記録は上書きされます。</p>
      </section>
    </div>
  );
}
