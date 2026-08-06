import { useState } from "react";
import { assetKindLabels, type AssetKind, type Holding } from "../domain/types";
import { newId } from "../storage";

type Props = {
  initial: Holding | null;
  onSubmit: (holding: Holding) => void;
  onCancel: () => void;
};

function emptyHolding(kind: AssetKind): Holding {
  const now = new Date().toISOString();
  const base = { id: newId(), name: "", institution: "", note: "", createdAt: now, updatedAt: now };
  switch (kind) {
    case "cash":
      return { ...base, kind, amount: 0 };
    case "jpStock":
      return { ...base, kind, code: "", shares: 0, avgCost: 0, price: 0, priceSource: "manual", priceAsOf: "" };
    case "fund":
      return { ...base, kind, code: "", units: 0, nav: 0, acquisitionCost: 0, priceSource: "manual", priceAsOf: "" };
    case "dc":
      return { ...base, kind, valuation: 0, contributed: 0 };
  }
}

function NumberField({
  label,
  value,
  hint,
  onChange,
}: {
  label: string;
  value: number;
  hint?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="text-sm font-semibold text-slate-700">{label}</span>
      <input
        className="input"
        type="number"
        inputMode="decimal"
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
      />
      {hint && <span className="safe-note mt-1 block">{hint}</span>}
    </label>
  );
}

function TextField({
  label,
  value,
  hint,
  onChange,
}: {
  label: string;
  value: string;
  hint?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="text-sm font-semibold text-slate-700">{label}</span>
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} />
      {hint && <span className="safe-note mt-1 block">{hint}</span>}
    </label>
  );
}

export default function HoldingForm({ initial, onSubmit, onCancel }: Props) {
  const [draft, setDraft] = useState<Holding>(initial ?? emptyHolding("cash"));

  const patch = (values: Partial<Holding>) => setDraft({ ...draft, ...values } as Holding);

  const changeKind = (kind: AssetKind) => {
    // クラスごとに持つ項目が違うため、切り替え時は名称だけ引き継いで作り直す
    const next = emptyHolding(kind);
    setDraft({ ...next, id: draft.id, name: draft.name, institution: draft.institution, note: draft.note });
  };

  return (
    <form
      className="card space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ ...draft, updatedAt: new Date().toISOString() });
      }}
    >
      <h3 className="text-lg font-bold">{initial ? "資産を編集" : "資産を追加"}</h3>

      <label className="block">
        <span className="text-sm font-semibold text-slate-700">資産クラス</span>
        <select
          className="input"
          value={draft.kind}
          disabled={initial !== null}
          onChange={(e) => changeKind(e.target.value as AssetKind)}
        >
          {(Object.keys(assetKindLabels) as AssetKind[]).map((kind) => (
            <option key={kind} value={kind}>
              {assetKindLabels[kind]}
            </option>
          ))}
        </select>
        {initial && <span className="safe-note mt-1 block">資産クラスは変更できません。削除して作り直してください。</span>}
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="名称" value={draft.name} onChange={(name) => patch({ name })} />
        <TextField
          label="金融機関"
          value={draft.institution}
          onChange={(institution) => patch({ institution })}
        />
      </div>

      {draft.kind === "cash" && (
        <NumberField label="残高（円）" value={draft.amount} onChange={(amount) => patch({ amount })} />
      )}

      {draft.kind === "jpStock" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="銘柄コード" value={draft.code} hint="例: 7203" onChange={(code) => patch({ code })} />
          <NumberField label="株数" value={draft.shares} onChange={(shares) => patch({ shares })} />
          <NumberField label="現在株価（円）" value={draft.price} onChange={(price) => patch({ price })} />
          <NumberField
            label="平均取得単価（円）"
            value={draft.avgCost}
            hint="損益の計算に使います"
            onChange={(avgCost) => patch({ avgCost })}
          />
        </div>
      )}

      {draft.kind === "fund" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="ファンドコード" value={draft.code} onChange={(code) => patch({ code })} />
          <NumberField label="保有口数" value={draft.units} onChange={(units) => patch({ units })} />
          <NumberField
            label="基準価額（円）"
            value={draft.nav}
            hint="1万口あたりの金額をそのまま入れてください"
            onChange={(nav) => patch({ nav })}
          />
          <NumberField
            label="取得金額（円）"
            value={draft.acquisitionCost}
            hint="分配金再投資で口数がずれるため、積立の合計額を直接入れます"
            onChange={(acquisitionCost) => patch({ acquisitionCost })}
          />
        </div>
      )}

      {draft.kind === "dc" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberField label="評価額（円）" value={draft.valuation} onChange={(valuation) => patch({ valuation })} />
          <NumberField
            label="拠出金累計（円）"
            value={draft.contributed}
            onChange={(contributed) => patch({ contributed })}
          />
        </div>
      )}

      {(draft.kind === "jpStock" || draft.kind === "fund") && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={draft.priceSource === "auto"}
            onChange={(e) => patch({ priceSource: e.target.checked ? "auto" : "manual" })}
          />
          <span className="text-sm">価格を自動取得の対象にする（設定タブでプロバイダの登録が必要）</span>
        </label>
      )}

      <TextField label="メモ" value={draft.note} onChange={(note) => patch({ note })} />

      <div className="flex gap-2">
        <button className="btn bg-slate-900 text-white" type="submit">
          保存
        </button>
        <button className="btn bg-slate-200 text-slate-800" type="button" onClick={onCancel}>
          キャンセル
        </button>
      </div>
    </form>
  );
}
