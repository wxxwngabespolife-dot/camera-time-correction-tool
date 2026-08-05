import { useState } from "react";
import HoldingForm from "./HoldingForm";
import { signedYen, yen } from "../domain/format";
import { assetKindLabels, type Holding, type PortfolioDoc } from "../domain/types";
import { costOf, valueOf } from "../domain/valuation";

type Props = {
  me: PortfolioDoc;
  partners: PortfolioDoc[];
  onSave: (holding: Holding) => void;
  onDelete: (id: string) => void;
  onRemovePartner: (ownerId: string) => void;
};

function HoldingRow({ holding }: { holding: Holding }) {
  const value = valueOf(holding);
  const cost = costOf(holding);
  const gain = value - cost;
  const detail =
    holding.kind === "jpStock"
      ? `${holding.shares.toLocaleString()}株 × ${yen(holding.price)}`
      : holding.kind === "fund"
        ? `${holding.units.toLocaleString()}口 × 基準価額 ${yen(holding.nav)}`
        : holding.kind === "dc"
          ? `拠出累計 ${yen(holding.contributed)}`
          : holding.institution;

  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="badge bg-slate-100 text-slate-700">{assetKindLabels[holding.kind]}</span>
        <span className="font-semibold">{holding.name || "（名称未設定）"}</span>
        {holding.institution && holding.kind !== "cash" && (
          <span className="safe-note">{holding.institution}</span>
        )}
      </div>
      <p className="safe-note mt-1">{detail}</p>
      <p className="mt-1 tabular-nums">
        {yen(value)}
        {holding.kind !== "cash" && (
          <span className={gain >= 0 ? "ml-2 text-emerald-700" : "ml-2 text-rose-700"}>{signedYen(gain)}</span>
        )}
      </p>
      {holding.note && <p className="safe-note mt-1">{holding.note}</p>}
    </div>
  );
}

export default function HoldingsPanel({ me, partners, onSave, onDelete, onRemovePartner }: Props) {
  const [editing, setEditing] = useState<Holding | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{me.ownerName} の資産</h2>
          <button className="btn bg-slate-900 text-white" type="button" onClick={openNew}>
            資産を追加
          </button>
        </div>
        <p className="safe-note">編集できるのは自分の資産だけです。相手の資産は取り込んだJSONの内容がそのまま表示されます。</p>

        {formOpen && (
          <HoldingForm
            initial={editing}
            onSubmit={(holding) => {
              onSave(holding);
              setFormOpen(false);
              setEditing(null);
            }}
            onCancel={() => {
              setFormOpen(false);
              setEditing(null);
            }}
          />
        )}

        {me.holdings.length === 0 ? (
          <p className="safe-note">まだ登録がありません。</p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {me.holdings.map((holding) => (
              <li key={holding.id} className="flex items-start gap-3 py-3">
                <HoldingRow holding={holding} />
                <div className="flex shrink-0 flex-col gap-1">
                  <button
                    className="btn bg-slate-200 text-slate-800"
                    type="button"
                    onClick={() => {
                      setEditing(holding);
                      setFormOpen(true);
                    }}
                  >
                    編集
                  </button>
                  <button
                    className="btn bg-rose-100 text-rose-800"
                    type="button"
                    onClick={() => {
                      if (confirm(`「${holding.name || "名称未設定"}」を削除しますか。`)) onDelete(holding.id);
                    }}
                  >
                    削除
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {partners.map((doc) => (
        <section key={doc.ownerId} className="card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">
              {doc.ownerName} の資産 <span className="badge bg-slate-100 text-slate-600">取り込み・読み取り専用</span>
            </h2>
            <button
              className="btn bg-rose-100 text-rose-800"
              type="button"
              onClick={() => {
                if (confirm(`${doc.ownerName} のデータをこの端末から削除しますか。`)) onRemovePartner(doc.ownerId);
              }}
            >
              削除
            </button>
          </div>
          <p className="safe-note">取り込み時点: {doc.updatedAt ? doc.updatedAt.slice(0, 10) : "不明"}</p>
          {doc.holdings.length === 0 ? (
            <p className="safe-note">明細がありません。</p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {doc.holdings.map((holding) => (
                <li key={holding.id} className="py-3">
                  <HoldingRow holding={holding} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
