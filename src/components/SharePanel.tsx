import { useRef, useState } from "react";
import type { Change } from "../domain/history";
import { buildSummary, type SummaryDetail } from "../domain/summary";
import { exportFileName, exportJson, parseImport } from "../domain/transfer";
import type { PortfolioDoc } from "../domain/types";
import type { Valued } from "../domain/valuation";

type Props = {
  me: PortfolioDoc;
  docs: PortfolioDoc[];
  valued: Valued[];
  change: Change | null;
  onImport: (doc: PortfolioDoc) => void;
};

export default function SharePanel({ me, docs, valued, change, onImport }: Props) {
  const [detail, setDetail] = useState<SummaryDetail>("full");
  const [message, setMessage] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const summary = buildSummary({ valued, docs, change, detail, now: new Date() });

  const download = () => {
    const blob = new Blob([exportJson(me)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFileName(me, new Date());
    link.click();
    URL.revokeObjectURL(url);
  };

  const readFile = async (file: File) => {
    const result = parseImport(await file.text());
    if (!result.ok) {
      setMessage(result.error);
      setWarnings([]);
      return;
    }
    if (result.doc.ownerId === me.ownerId) {
      setMessage("自分自身のファイルです。相手から受け取ったファイルを選んでください。");
      setWarnings([]);
      return;
    }
    onImport(result.doc);
    setMessage(`${result.doc.ownerName} のデータを取り込みました（${result.doc.holdings.length}件）。`);
    setWarnings(result.warnings);
  };

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <h2 className="text-lg font-bold">共有テキスト</h2>
        <div className="flex gap-2">
          <button
            className={`btn ${detail === "full" ? "bg-slate-900 text-white" : "bg-slate-200 text-slate-800"}`}
            type="button"
            onClick={() => setDetail("full")}
          >
            内訳あり
          </button>
          <button
            className={`btn ${detail === "totalOnly" ? "bg-slate-900 text-white" : "bg-slate-200 text-slate-800"}`}
            type="button"
            onClick={() => setDetail("totalOnly")}
          >
            総額のみ
          </button>
        </div>
        <p className="safe-note">
          LINEのトークは標準ではエンドツーエンド暗号化されません。内訳を送るならSignalを、LINEを使うなら「総額のみ」を選んでください。
        </p>
        <textarea className="input h-56 font-mono text-sm" readOnly value={summary} />
        <button
          className="btn bg-slate-900 text-white"
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(summary);
            setMessage("共有テキストをコピーしました。");
          }}
        >
          コピー
        </button>
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-bold">自分のデータを書き出す</h2>
        <p className="safe-note">
          相手に渡すJSONです。資産の内訳がそのまま入っているので、送るならSignalなど暗号化された経路にしてください。
        </p>
        <button className="btn bg-slate-900 text-white" type="button" onClick={download}>
          JSONを書き出す
        </button>
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-bold">相手のデータを取り込む</h2>
        <p className="safe-note">
          持ち主ごと丸ごと置き換えます。自分の資産には触れないため、同時に編集していても消えることはありません。
        </p>
        <input
          ref={fileRef}
          className="input"
          type="file"
          accept="application/json,.json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void readFile(file);
            // 同じファイルを選び直せるように毎回リセットする
            if (fileRef.current) fileRef.current.value = "";
          }}
        />
      </section>

      {message && <p className="card text-sm font-semibold">{message}</p>}
      {warnings.length > 0 && (
        <div className="card space-y-1">
          <p className="text-sm font-bold text-amber-700">取り込めなかった明細があります</p>
          <ul className="list-disc pl-5">
            {warnings.map((w) => (
              <li key={w} className="safe-note">
                {w}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
