import { defaultProviders } from "./prices/provider";
import type { AppState, PortfolioDoc } from "./domain/types";

const STORAGE_KEY = "household-assets/v1";

export function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function emptyDoc(ownerName: string): PortfolioDoc {
  return {
    schemaVersion: 1,
    ownerId: newId(),
    ownerName,
    updatedAt: new Date().toISOString(),
    holdings: [],
  };
}

export function initialState(): AppState {
  return {
    schemaVersion: 1,
    me: emptyDoc("自分"),
    partners: {},
    history: [],
    priceProviders: defaultProviders(),
    activeProviderId: null,
  };
}

export function loadState(): AppState {
  if (typeof localStorage === "undefined") return initialState();
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return initialState();
  try {
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const fallback = initialState();
    return {
      schemaVersion: 1,
      me: parsed.me ?? fallback.me,
      partners: parsed.partners ?? {},
      history: parsed.history ?? [],
      priceProviders:
        parsed.priceProviders && parsed.priceProviders.length > 0
          ? parsed.priceProviders
          : fallback.priceProviders,
      activeProviderId: parsed.activeProviderId ?? null,
    };
  } catch {
    // 壊れた保存データで起動不能にならないよう、初期状態に戻す
    return initialState();
  }
}

export function saveState(state: AppState): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
