// 下書きの保存・復元・消去。
//
// 捜査情報を扱うため、保存に関する挙動はすべてここに集約し、単体テストで固定する。
// 画面側に散らすと「消去したのに残っていた」類の事故を検出できない。
//
// 方針:
//   ・既定では保存しない（オプトイン）。
//   ・保存を止めたときは、保存済みの下書きも同時に消す。
//   ・消去は保存設定ごと落とす。保存が有効なままだと自動保存が書き戻してしまう。
//   ・保存領域が使えない環境（プライベートモード等）でも入力は継続できるようにする。

import type { Report } from "./domain";

export const DRAFT_KEY = "warrant-report-draft-v1";
export const PERSIST_KEY = "warrant-report-persist-v1";

/** localStorage 互換の最小インタフェース。テストで差し替える。 */
export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** 保存領域が使えない環境では例外を投げるため、すべての操作を保護する。 */
const guard = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

export const loadPersist = (store: Store | undefined): boolean =>
  store ? guard(() => store.getItem(PERSIST_KEY) === "1", false) : false;

/** 保存設定を書き換える。無効化したときは保存済みの下書きも消す。 */
export const setPersist = (store: Store | undefined, on: boolean): void => {
  if (!store) return;
  guard(() => {
    store.setItem(PERSIST_KEY, on ? "1" : "0");
    if (!on) store.removeItem(DRAFT_KEY);
  }, undefined);
};

/** 保存が有効なときだけ書き込む。無効なら何もしない。 */
export const saveDraft = (store: Store | undefined, persist: boolean, report: Report): void => {
  if (!store || !persist) return;
  guard(() => store.setItem(DRAFT_KEY, JSON.stringify(report)), undefined);
};

/**
 * 下書きを読み出す。保存が無効なとき、壊れているとき、版が違うときは fallback を返す。
 * 版の違いを黙って読み込むと、欄の欠けた状態で起案が進んでしまう。
 */
export const loadDraft = (store: Store | undefined, fallback: Report): Report => {
  if (!store || !loadPersist(store)) return fallback;
  return guard(() => {
    const raw = store.getItem(DRAFT_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Report;
    return parsed?.version === 1 ? { ...fallback, ...parsed } : fallback;
  }, fallback);
};

/**
 * 保存済みの下書きと保存設定の双方を消す。
 * 保存設定を残すと、画面が白紙に戻った直後に自動保存が働いて痕跡が復活する。
 */
export const wipe = (store: Store | undefined): void => {
  if (!store) return;
  guard(() => {
    store.removeItem(DRAFT_KEY);
    store.removeItem(PERSIST_KEY);
  }, undefined);
};

/** 保存領域が使えるか。使えない環境では画面に断りを出す。 */
export const storageAvailable = (store: Store | undefined): boolean => {
  if (!store) return false;
  return guard(() => {
    const probe = "__warrant_probe__";
    store.setItem(probe, "1");
    store.removeItem(probe);
    return true;
  }, false);
};

/**
 * file:// で開かれているか。
 *
 * ブラウザは file:// の保存領域をファイル単位ではなくまとめて1つ持つ。
 * このため、同じ端末の同じブラウザを使う人どうしは、別々のコピーを開いていても
 * 保存した下書きを互いに読める。共用端末へ配る場合の注意喚起に用いる。
 */
export const isSharedFileStorage = (loc?: { protocol: string }): boolean => {
  const l = loc ?? (typeof location === "undefined" ? undefined : location);
  return l?.protocol === "file:";
};

/** ブラウザの localStorage。取得自体が例外になる環境があるため保護する。 */
export const browserStore = (): Store | undefined => {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
};
