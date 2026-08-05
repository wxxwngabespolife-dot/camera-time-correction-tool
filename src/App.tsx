import { useEffect, useMemo, useState } from "react";
import Dashboard from "./components/Dashboard";
import HoldingsPanel from "./components/HoldingsPanel";
import SettingsPanel from "./components/SettingsPanel";
import SharePanel from "./components/SharePanel";
import { buildEntry, changeSince, upsertEntry } from "./domain/history";
import type { AppState, Holding, PortfolioDoc, PriceProviderConfig } from "./domain/types";
import { totalValue, valueAll } from "./domain/valuation";
import { fetchQuotes, type QuoteResult } from "./prices/provider";
import { loadState, saveState } from "./storage";

const tabs = ["ダッシュボード", "保有資産", "共有", "設定"] as const;
type Tab = (typeof tabs)[number];

export default function App() {
  const [state, setState] = useState<AppState>(() => loadState());
  const [tab, setTab] = useState<Tab>("ダッシュボード");

  useEffect(() => {
    saveState(state);
  }, [state]);

  const docs = useMemo<PortfolioDoc[]>(
    () => [state.me, ...Object.values(state.partners)],
    [state.me, state.partners],
  );
  const valued = useMemo(() => valueAll(docs), [docs]);
  const change = useMemo(
    () => changeSince(state.history, totalValue(valued), new Date()),
    [state.history, valued],
  );

  const provider: PriceProviderConfig = state.priceProviders[0];
  const autoTargets = state.me.holdings.filter(
    (h) => (h.kind === "jpStock" || h.kind === "fund") && h.priceSource === "auto" && h.code,
  );

  const updateMe = (holdings: Holding[]) =>
    setState((prev) => ({
      ...prev,
      me: { ...prev.me, holdings, updatedAt: new Date().toISOString() },
    }));

  const saveHolding = (holding: Holding) => {
    const exists = state.me.holdings.some((h) => h.id === holding.id);
    updateMe(
      exists
        ? state.me.holdings.map((h) => (h.id === holding.id ? holding : h))
        : [...state.me.holdings, holding],
    );
  };

  const refreshPrices = async (): Promise<QuoteResult[]> => {
    const codes = autoTargets.map((h) => ("code" in h ? h.code : ""));
    const results = await fetchQuotes(provider, codes, (url, init) => fetch(url, init));
    const priceByCode = new Map(
      results.flatMap((r) => (r.ok ? [[r.code, r.price] as const] : [])),
    );
    const now = new Date().toISOString();

    updateMe(
      state.me.holdings.map((holding) => {
        if (holding.kind !== "jpStock" && holding.kind !== "fund") return holding;
        if (holding.priceSource !== "auto") return holding;
        const price = priceByCode.get(holding.code);
        if (price === undefined) return holding;
        // 株は株価、投信は基準価額。どちらも「1単位あたりの価格」として同じ経路で受け取る
        return holding.kind === "jpStock"
          ? { ...holding, price, priceAsOf: now }
          : { ...holding, nav: price, priceAsOf: now };
      }),
    );
    return results;
  };

  return (
    <div className="mx-auto max-w-3xl p-4 pb-16">
      <header className="mb-4">
        <h1 className="text-2xl font-bold">世帯資産ボード</h1>
        <p className="safe-note mt-1">
          データはこの端末のブラウザにのみ保存されます。相手とはJSONの受け渡しで共有します。
        </p>
      </header>

      <nav className="mb-4 flex flex-wrap gap-2">
        {tabs.map((name) => (
          <button
            key={name}
            type="button"
            className={`btn ${
              tab === name ? "bg-slate-900 text-white" : "border border-slate-300 bg-white text-slate-700"
            }`}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </nav>

      {tab === "ダッシュボード" && (
        <Dashboard
          valued={valued}
          history={state.history}
          change={change}
          onRecord={() =>
            setState((prev) => ({
              ...prev,
              history: upsertEntry(prev.history, buildEntry(valued, new Date())),
            }))
          }
        />
      )}

      {tab === "保有資産" && (
        <HoldingsPanel
          me={state.me}
          partners={Object.values(state.partners)}
          onSave={saveHolding}
          onDelete={(id) => updateMe(state.me.holdings.filter((h) => h.id !== id))}
          onRemovePartner={(ownerId) =>
            setState((prev) => {
              const partners = { ...prev.partners };
              delete partners[ownerId];
              return { ...prev, partners };
            })
          }
        />
      )}

      {tab === "共有" && (
        <SharePanel
          me={state.me}
          docs={docs}
          valued={valued}
          change={change}
          onImport={(doc) =>
            setState((prev) => ({ ...prev, partners: { ...prev.partners, [doc.ownerId]: doc } }))
          }
        />
      )}

      {tab === "設定" && (
        <SettingsPanel
          ownerName={state.me.ownerName}
          provider={provider}
          autoCount={autoTargets.length}
          onRenameOwner={(ownerName) => setState((prev) => ({ ...prev, me: { ...prev.me, ownerName } }))}
          onChangeProvider={(config) =>
            setState((prev) => ({ ...prev, priceProviders: [config, ...prev.priceProviders.slice(1)] }))
          }
          onRefreshPrices={refreshPrices}
        />
      )}
    </div>
  );
}
