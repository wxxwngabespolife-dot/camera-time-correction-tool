// サービスワーカーの登録と、版の入れ替えの見張り。
//
// 目的は2つある。
//   ・電波の届かない場所（現場・取調室・地下）でも起動できるようにする
//   ・配った先の版がばらけたときに、利用者自身が気づけるようにする
//
// 入れ替えを黙って行わないのは、入力の途中で画面が作り直されると、
// 書きかけの内容を失うため。新しい版が控えたら知らせるだけにして、
// 押されたときに初めて入れ替える。
//
// 単一ファイル配布（file://）ではそもそも登録できない。その場合は何もせず、
// 理由を状態として返す。ファイルとして持っている以上、圏外でも開けるので実害はない。

import { secureForServiceWorker } from "./platform";

/** 配信物に置くサービスワーカーの場所。pwa-assets.ts の出力と揃える。 */
export const SW_URL = "./sw.js";

export type SwStatus =
  /** ブラウザが仕組みを持っていない。 */
  | "対応していない"
  /** 仕組みはあるが、この開き方では登録できない（file:// や http:// 配信）。 */
  | "登録できない"
  /** 登録は済んだが、この画面はまだ管理下にない。次の起動から効く。 */
  | "次の起動から有効"
  /** 管理下にある。圏外でも起動できる。 */
  | "有効"
  /** 新しい版が控えている。 */
  | "更新あり";

export type SwEnv = {
  /** navigator に serviceWorker があるか。 */
  supported: boolean;
  /** この配布物が配信版か（マニフェストを伴っているか）。 */
  served: boolean;
  protocol: string;
  hostname: string;
};

/**
 * 登録を試みてよい環境か。
 * 試みてはいけない場合だけ、その理由を状態として返す（試みてよければ null）。
 */
export const swEligibility = (env: SwEnv): SwStatus | null => {
  if (!env.supported) return "対応していない";
  // 単一ファイル版には sw.js が付いていない。取りに行けば404が出るだけなので、
  // そもそも試さない。https でどこかに置かれた場合にも効く判定にしておく。
  if (!env.served) return "登録できない";
  // 仕様上、安全な文脈でしか登録できない。file:// も http:// 配信も外れる。
  if (!secureForServiceWorker(env.protocol, env.hostname)) return "登録できない";
  return null;
};

/** 配信版として置かれているか。配信版だけがマニフェストを伴う。 */
const servedCopy = (): boolean =>
  typeof document !== "undefined" && !!document.querySelector('link[rel="manifest"]');

/** 圏外でもこの画面が開けるか。 */
export const worksOffline = (status: SwStatus): boolean =>
  status === "有効" || status === "更新あり";

/**
 * 手元に取り込んだ配布物の指紋。
 *
 * キャッシュの名前は配布物の中身から作られている（pwa-assets.ts の cacheName）。
 * 同じ文字列なら同じ中身だと言い切れるので、係内で配ったコピーが
 * 揃っているかどうかを、通信も外部の道具も使わずに照合できる。
 *
 * 版の入れ替えを待っている間だけ、新旧2つが並ぶ。どちらで動いているかを
 * 言い切れないので、そのときは答えない。照合に使う値である以上、
 * 当てにならない値を出すくらいなら出さないほうがよい。
 */
export const cacheFingerprint = async (): Promise<string | null> => {
  if (typeof caches === "undefined") return null;
  try {
    const found = (await caches.keys()).filter((k) => k.startsWith("warrant-"));
    return found.length === 1 ? found[0] : null;
  } catch {
    return null;
  }
};

/** 圏外対応を用意できる配布物・配信のしかたか。 */
export const registrable = (status: SwStatus): boolean =>
  status !== "対応していない" && status !== "登録できない";

export type SwHandle = {
  /** 控えている新しい版を有効にして、画面を読み直す。 */
  apply: () => void;
};

const noop: SwHandle = { apply: () => {} };

// 1つの画面につき登録は一度でよい。開発時の二重実行や、画面の作り直しで
// 見張りが二重になると、更新の適用時に再読み込みが重なる。
let started: SwHandle | null = null;

/**
 * 登録し、状態の変化を報告する。
 * 画面の描画とは切り離してあるので、報告の受け手が状態を持てばよい。
 */
export const startServiceWorker = (report: (status: SwStatus) => void): SwHandle => {
  if (started) return started;
  if (typeof navigator === "undefined" || typeof location === "undefined") return noop;

  const ineligible = swEligibility({
    supported: "serviceWorker" in navigator,
    served: servedCopy(),
    protocol: location.protocol,
    hostname: location.hostname,
  });
  if (ineligible) {
    report(ineligible);
    started = noop;
    return noop;
  }

  const container = navigator.serviceWorker;
  let waiting: ServiceWorker | null = null;
  // 利用者が「更新する」を押したときだけ読み直す。
  // 初回の登録でも管理者は入れ替わるため、押されたかどうかで区別する。
  let requested = false;

  container.addEventListener("controllerchange", () => {
    if (requested) location.reload();
  });

  const settled = () => report(container.controller ? "有効" : "次の起動から有効");

  const track = (worker: ServiceWorker | null) => {
    if (!worker) return;
    const check = () => {
      // すでに管理者がいる状態で新しいものが入ったなら、それは版の入れ替え。
      if (worker.state === "installed" && container.controller) {
        waiting = worker;
        report("更新あり");
      } else if (worker.state === "activated") {
        settled();
      }
    };
    check();
    worker.addEventListener("statechange", check);
  };

  container
    .register(SW_URL)
    .then((reg) => {
      if (reg.active) settled();
      track(reg.waiting);
      track(reg.installing);
      reg.addEventListener("updatefound", () => track(reg.installing));
    })
    .catch(() => {
      // 置き場所にファイルが無い、配信元の設定で拒まれた、など。
      // 起動そのものには影響しないので、状態として残すだけにする。
      report("登録できない");
    });

  started = {
    apply: () => {
      if (!waiting) return;
      requested = true;
      waiting.postMessage({ type: "skip-waiting" });
    },
  };
  return started;
};
