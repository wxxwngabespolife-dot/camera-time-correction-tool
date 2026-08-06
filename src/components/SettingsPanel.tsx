import { useState } from "react";
import type { PriceProviderConfig } from "../domain/types";
import type { QuoteResult } from "../prices/provider";

type Props = {
  ownerName: string;
  provider: PriceProviderConfig;
  autoCount: number;
  onRenameOwner: (name: string) => void;
  onChangeProvider: (config: PriceProviderConfig) => void;
  onRefreshPrices: () => Promise<QuoteResult[]>;
};

export default function SettingsPanel({
  ownerName,
  provider,
  autoCount,
  onRenameOwner,
  onChangeProvider,
  onRefreshPrices,
}: Props) {
  const [results, setResults] = useState<QuoteResult[] | null>(null);
  const [running, setRunning] = useState(false);
  const [headerText, setHeaderText] = useState(
    Object.entries(provider.headers)
      .map(([k, v]) => `${k}: ${v}`)
      .join("\n"),
  );

  const applyHeaders = (text: string) => {
    setHeaderText(text);
    const headers: Record<string, string> = {};
    for (const line of text.split("\n")) {
      const index = line.indexOf(":");
      if (index <= 0) continue;
      headers[line.slice(0, index).trim()] = line.slice(index + 1).trim();
    }
    onChangeProvider({ ...provider, headers });
  };

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <h2 className="text-lg font-bold">自分の表示名</h2>
        <input className="input" value={ownerName} onChange={(e) => onRenameOwner(e.target.value)} />
        <p className="safe-note">書き出したJSONと共有テキストに、この名前が入ります。</p>
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-bold">株価の自動取得</h2>
        <p className="safe-note">
          このアプリはサーバーを持たないため、ブラウザから直接APIを呼びます。
          呼び出し先が CORS を許可していないと取得は失敗します。失敗しても手入力の価格は残るので、資産額が壊れることはありません。
        </p>
        <p className="safe-note">
          利用するAPIは各自の利用規約の確認のうえ設定してください。投資信託の基準価額を無料で取れるAPIはほとんどないため、
          投信は手入力のままにしておくのが確実です。
        </p>

        <label className="block">
          <span className="text-sm font-semibold text-slate-700">リクエストURL</span>
          <input
            className="input font-mono text-sm"
            placeholder="https://example.com/quote?symbol={code}&apikey=XXXX"
            value={provider.urlTemplate}
            onChange={(e) => onChangeProvider({ ...provider, urlTemplate: e.target.value })}
          />
          <span className="safe-note mt-1 block">{"{code}"} が銘柄コードに置き換わります。</span>
        </label>

        <label className="block">
          <span className="text-sm font-semibold text-slate-700">価格のJSONパス</span>
          <input
            className="input font-mono text-sm"
            placeholder="data.0.close"
            value={provider.pricePath}
            onChange={(e) => onChangeProvider({ ...provider, pricePath: e.target.value })}
          />
          <span className="safe-note mt-1 block">ドット区切り。数字は配列の添字として扱います。</span>
        </label>

        <label className="block">
          <span className="text-sm font-semibold text-slate-700">追加ヘッダー（1行に1つ）</span>
          <textarea
            className="input h-20 font-mono text-sm"
            placeholder="Authorization: Bearer XXXX"
            value={headerText}
            onChange={(e) => applyHeaders(e.target.value)}
          />
          <span className="safe-note mt-1 block">
            APIキーはこの端末の localStorage に保存されます。共用端末では入力しないでください。
          </span>
        </label>

        <button
          className="btn bg-slate-900 text-white disabled:opacity-50"
          type="button"
          disabled={running || autoCount === 0}
          onClick={async () => {
            setRunning(true);
            try {
              setResults(await onRefreshPrices());
            } finally {
              setRunning(false);
            }
          }}
        >
          {running ? "取得中..." : `価格を更新（対象 ${autoCount} 件）`}
        </button>
        {autoCount === 0 && (
          <p className="safe-note">自動取得の対象がありません。資産の編集画面でチェックを入れてください。</p>
        )}

        {results && (
          <ul className="space-y-1">
            {results.map((result) => (
              <li key={result.code} className="text-sm">
                {result.ok ? (
                  <span className="text-emerald-700">
                    {result.code}: {result.price.toLocaleString()} 円に更新
                  </span>
                ) : (
                  <span className="text-rose-700">
                    {result.code}: {result.error}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
