// 動作環境の自己診断。
//
// 配布先は組織が管理する端末で、こちらから触ることができない。
// 「動かない」と言われたときに原因を特定できるよう、端末側で分かることを
// 端末自身に答えさせる。
//
// 判定はブラウザが名乗る文字列に基づく。名乗りは偽装も省略もできるため、
// 断定はせず「判定できない」を用意する。

import { offlineReadiness, type ManifestState } from "./platform";
import { registrable, worksOffline, type SwStatus } from "./sw-client";

/** ビルド時に指定した対応の下限。vite.config.ts の build.target と揃える。 */
export const MIN_VERSIONS = {
  Edge: 88,
  Chrome: 87,
  Firefox: 78,
  Safari: 14,
} as const;

export type BrowserName = keyof typeof MIN_VERSIONS | "Edge (旧版)" | "Internet Explorer" | "不明";

export type Browser = { name: BrowserName; version: number | null };

/**
 * 名乗り文字列からブラウザと版を読む。
 * Chromium系のEdgeは Chrome も名乗るため、先に Edg を見る。
 */
export const parseBrowser = (ua: string): Browser => {
  const pick = (re: RegExp): number | null => {
    const m = ua.match(re);
    return m ? Number(m[1]) : null;
  };

  // IE11は Trident、それ以前は MSIE を名乗る。
  if (/Trident\//.test(ua) || /MSIE /.test(ua))
    return { name: "Internet Explorer", version: pick(/rv:(\d+)/) ?? pick(/MSIE (\d+)/) };

  // EdgeHTML時代の旧Edge。Chromium版は Edg（gで終わる）を使う。
  if (/Edge\/(\d+)/.test(ua)) return { name: "Edge (旧版)", version: pick(/Edge\/(\d+)/) };

  if (/Edg\/(\d+)/.test(ua)) return { name: "Edge", version: pick(/Edg\/(\d+)/) };
  if (/OPR\/(\d+)/.test(ua)) return { name: "Chrome", version: pick(/Chrome\/(\d+)/) };
  if (/Firefox\/(\d+)/.test(ua)) return { name: "Firefox", version: pick(/Firefox\/(\d+)/) };
  if (/Chrome\/(\d+)/.test(ua)) return { name: "Chrome", version: pick(/Chrome\/(\d+)/) };
  // Safari は Version/ に本体の版を書く。
  if (/Safari\//.test(ua) && /Version\/(\d+)/.test(ua))
    return { name: "Safari", version: pick(/Version\/(\d+)/) };

  return { name: "不明", version: null };
};

export type Support = "対応" | "非対応" | "判定できない";

/** ビルド対象を満たすかどうか。 */
export const judgeSupport = (b: Browser): Support => {
  if (b.name === "Internet Explorer" || b.name === "Edge (旧版)") return "非対応";
  if (b.name === "不明" || b.version === null) return "判定できない";
  return b.version >= MIN_VERSIONS[b.name] ? "対応" : "非対応";
};

export type CheckLevel = "良" | "注意" | "不可" | "情報";

export type Check = {
  label: string;
  value: string;
  level: CheckLevel;
  /** 良くない結果のときに何をすればよいか。 */
  advice?: string;
};

export type Env = {
  userAgent: string;
  protocol: string;
  /** localStorage が使えるか。 */
  storage: boolean;
  /** file:// で開かれているか（保存領域が他のファイルと共有される）。 */
  sharedStorage: boolean;
  clipboard: boolean;
  print: boolean;
  /** ホーム画面のアイコンから、全画面で起動しているか。 */
  standalone: boolean;
  /** サービスワーカーの状態。圏外で起動できるかを左右する。 */
  serviceWorker: SwStatus;
  /** マニフェストを実際に取得できたか。アプリになるかどうかを左右する。 */
  manifest: ManifestState;
  buildLabel: string;
};

/** 環境の測定結果を、そのまま画面に出せる一覧へ変換する。 */
export const buildChecks = (env: Env): Check[] => {
  const b = parseBrowser(env.userAgent);
  const support = judgeSupport(b);
  const versionText = b.version === null ? "版不明" : `版${b.version}`;
  const required = b.name in MIN_VERSIONS ? MIN_VERSIONS[b.name as keyof typeof MIN_VERSIONS] : null;
  const offline = offlineReadiness({
    protocol: env.protocol,
    active: worksOffline(env.serviceWorker),
    registrable: registrable(env.serviceWorker),
  });

  const checks: Check[] = [
    {
      label: "ブラウザ",
      value: `${b.name} ${versionText}`,
      level: support === "対応" ? "良" : support === "非対応" ? "不可" : "注意",
      advice:
        support === "非対応"
          ? required
            ? `版${required}以降が必要です。Microsoft Edge か Google Chrome の新しい版で開いてください。`
            : "Microsoft Edge か Google Chrome で開いてください。"
          : support === "判定できない"
            ? "ブラウザを判別できませんでした。画面が正しく表示されていれば、そのまま使えます。"
            : undefined,
    },
    {
      label: "開き方",
      value:
        env.protocol === "file:"
          ? "端末上のファイル（file:）"
          : env.protocol === "https:"
            ? "サーバ配信（https:）"
            : env.protocol === "http:"
              ? "サーバ配信（http:）"
              : env.protocol,
      level: "情報",
    },
    {
      label: "起動のしかた",
      value: env.standalone
        ? "アプリとして起動（ホーム画面のアイコン）"
        : "ブラウザの中で起動",
      level: "情報",
    },
    {
      label: "オフライン",
      value: offline,
      level: offline === "オフラインで起動できる" ? "良" : "注意",
      advice:
        offline === "起動のたびに接続が必要"
          ? "圏外での起動に必要な準備が済んでいます。画面を一度読み直すと、次からは電波が無くても開きます。"
          : offline === "オフライン対応なし"
            ? "この配り方では、圏外で開けません。圏外でも開きたいときは、単一ファイル版を端末に置いて使うか、https:// で配信された配信版を使ってください。"
            : undefined,
    },
    {
      label: "配信の設定",
      value:
        env.manifest === "読める"
          ? "アプリとして配信されている"
          : env.manifest === "取得できない"
            ? "設定が足りない（マニフェストを取得できない）"
            : "配信版ではない",
      level: env.manifest === "取得できない" ? "注意" : env.manifest === "読める" ? "良" : "情報",
      advice:
        env.manifest === "取得できない"
          ? "サーバにマニフェストが置かれていないか、拡張子 .webmanifest が返せていません。このままホーム画面に追加しても、全画面にならず、ただの近道になります。設置担当にこの行を伝えてください。"
          : undefined,
    },
    {
      label: "保存領域",
      value: env.storage ? "使える" : "使えない",
      level: env.storage ? "良" : "注意",
      advice: env.storage
        ? undefined
        : "下書きを保存できません。入力は続けられますが、画面を閉じると消えます。",
    },
    {
      label: "保存の分離",
      value: env.sharedStorage ? "同じ端末の他の利用者と共有される" : "この配信元だけで分離される",
      level: env.sharedStorage ? "注意" : "良",
      advice: env.sharedStorage
        ? "ファイルとして開いているため、同じ端末の同じブラウザを使う人に下書きが見えます。共用端末では「保存しない」のまま使ってください。"
        : undefined,
    },
    {
      label: "クリップボード",
      value: env.clipboard ? "使える" : "使えない",
      level: env.clipboard ? "良" : "注意",
      advice: env.clipboard
        ? undefined
        : "コピーボタンが働きません。出力欄の文字を選んで手動でコピーしてください。",
    },
    {
      label: "印刷",
      value: env.print ? "使える" : "使えない",
      level: env.print ? "良" : "注意",
      advice: env.print ? undefined : "印刷ボタンが働きません。出力をコピーして別の文書で印刷してください。",
    },
    { label: "配布物の版", value: env.buildLabel, level: "情報" },
  ];

  return checks;
};

/** 全体の可否。1つでも不可があれば不可。 */
export const overall = (checks: Check[]): CheckLevel => {
  if (checks.some((c) => c.level === "不可")) return "不可";
  if (checks.some((c) => c.level === "注意")) return "注意";
  return "良";
};

/**
 * 担当者へ伝えるための一枚のテキスト。
 * 事件情報は一切含めない。含めてしまうと、この報告自体が持ち出しになる。
 */
export const reportText = (env: Env, checks: Check[]): string => {
  const lines = ["【動作確認の結果】", ""];
  checks.forEach((c) => {
    lines.push(`${c.label}: ${c.value}`);
  });
  lines.push("", `総合: ${overall(checks)}`);
  const advices = checks.filter((c) => c.advice).map((c) => `・${c.label}: ${c.advice}`);
  if (advices.length > 0) lines.push("", "対応:", ...advices);
  lines.push("", `ブラウザの名乗り: ${env.userAgent}`);
  lines.push("", "※このテキストに事件情報は含まれていません。");
  return lines.join("\n");
};
