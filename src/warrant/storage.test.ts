import { beforeEach, describe, expect, it } from "vitest";
import { blankReport, type Report } from "./domain";
import {
  DRAFT_KEY,
  PERSIST_KEY,
  loadDraft,
  loadPersist,
  saveDraft,
  setPersist,
  isSharedFileStorage,
  storageAvailable,
  wipe,
  type Store,
} from "./storage";

class FakeStore implements Store {
  map = new Map<string, string>();
  /** 保存領域が使えない環境（プライベートモード、容量超過）を再現する。 */
  throwOn: "none" | "write" | "all" = "none";

  getItem(k: string) {
    if (this.throwOn === "all") throw new DOMException("denied", "SecurityError");
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.throwOn !== "none") throw new DOMException("full", "QuotaExceededError");
    this.map.set(k, v);
  }
  removeItem(k: string) {
    if (this.throwOn === "all") throw new DOMException("denied", "SecurityError");
    this.map.delete(k);
  }
}

let store: FakeStore;
let report: Report;

beforeEach(() => {
  store = new FakeStore();
  report = { ...blankReport("2026-02-02"), crimeName: "恐喝" };
});

describe("保存はオプトイン", () => {
  it("既定では保存しない", () => {
    expect(loadPersist(store)).toBe(false);
    saveDraft(store, false, report);
    expect(store.map.has(DRAFT_KEY)).toBe(false);
  });

  it("有効にしたときだけ書き込む", () => {
    setPersist(store, true);
    expect(loadPersist(store)).toBe(true);
    saveDraft(store, true, report);
    expect(store.map.has(DRAFT_KEY)).toBe(true);
  });

  it("保存を止めたら保存済みの下書きも消える", () => {
    setPersist(store, true);
    saveDraft(store, true, report);
    setPersist(store, false);
    expect(store.map.has(DRAFT_KEY)).toBe(false);
    expect(loadPersist(store)).toBe(false);
  });
});

describe("消去", () => {
  // 消去後に保存設定が残っていると、白紙になった直後に自動保存が書き戻す。
  it("下書きと保存設定の両方を消す", () => {
    setPersist(store, true);
    saveDraft(store, true, report);
    wipe(store);
    expect(store.map.has(DRAFT_KEY)).toBe(false);
    expect(store.map.has(PERSIST_KEY)).toBe(false);
  });

  it("消去後に自動保存が走っても痕跡が復活しない", () => {
    setPersist(store, true);
    saveDraft(store, true, report);
    wipe(store);
    // 画面が白紙に戻った直後の自動保存を再現する。消去は保存設定も落としている。
    saveDraft(store, loadPersist(store), blankReport("2026-02-02"));
    expect(store.map.size).toBe(0);
  });
});

describe("復元", () => {
  it("保存が有効なら復元する", () => {
    setPersist(store, true);
    saveDraft(store, true, report);
    expect(loadDraft(store, blankReport("2026-02-02")).crimeName).toBe("恐喝");
  });

  it("保存が無効なら復元しない", () => {
    store.map.set(DRAFT_KEY, JSON.stringify(report));
    expect(loadDraft(store, blankReport("2026-02-02")).crimeName).toBe("");
  });

  it("壊れたJSONは無視する", () => {
    setPersist(store, true);
    store.map.set(DRAFT_KEY, "{壊れている");
    expect(loadDraft(store, blankReport("2026-02-02")).crimeName).toBe("");
  });

  it("版が違えば読み込まない", () => {
    setPersist(store, true);
    store.map.set(DRAFT_KEY, JSON.stringify({ ...report, version: 99 }));
    expect(loadDraft(store, blankReport("2026-02-02")).crimeName).toBe("");
  });

  it("欠けた欄は初期値で補う", () => {
    setPersist(store, true);
    store.map.set(DRAFT_KEY, JSON.stringify({ version: 1, crimeName: "窃盗" }));
    const got = loadDraft(store, blankReport("2026-02-02"));
    expect(got.crimeName).toBe("窃盗");
    expect(got.suspects).toHaveLength(1); // 初期値から補われる
  });
});

describe("保存領域が使えない環境", () => {
  it("書き込めなくても例外を投げない", () => {
    store.throwOn = "write";
    expect(() => setPersist(store, true)).not.toThrow();
    expect(() => saveDraft(store, true, report)).not.toThrow();
    expect(storageAvailable(store)).toBe(false);
  });

  it("読み書きとも不可でも既定値で動く", () => {
    store.throwOn = "all";
    expect(loadPersist(store)).toBe(false);
    expect(loadDraft(store, blankReport("2026-02-02")).crimeName).toBe("");
    expect(() => wipe(store)).not.toThrow();
  });

  it("storeが無い環境でも落ちない", () => {
    expect(loadPersist(undefined)).toBe(false);
    expect(storageAvailable(undefined)).toBe(false);
    expect(loadDraft(undefined, report).crimeName).toBe("恐喝");
    expect(() => wipe(undefined)).not.toThrow();
    expect(() => setPersist(undefined, true)).not.toThrow();
  });

  it("使える環境では利用可と判定し、痕跡を残さない", () => {
    expect(storageAvailable(store)).toBe(true);
    expect(store.map.size).toBe(0);
  });
});

describe("file:// の保存領域", () => {
  // ブラウザは file:// の保存領域をファイル単位で分けない。
  // 共用端末では、別のコピーを開いた人にも下書きが読める。
  it("file:// なら共有と判定する", () => {
    expect(isSharedFileStorage({ protocol: "file:" })).toBe(true);
  });

  it("http/https は共有と判定しない", () => {
    expect(isSharedFileStorage({ protocol: "https:" })).toBe(false);
    expect(isSharedFileStorage({ protocol: "http:" })).toBe(false);
  });
});
