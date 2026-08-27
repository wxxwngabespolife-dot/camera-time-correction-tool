// iPhoneで「アプリとして」使うための判定。
//
// iOSには、審査を通さずアプリを配る仕組みがない。App Store か、組織が契約した
// 配布の仕組み（Apple Business Manager と MDM）を通す以外に、アイコンを
// ホーム画面へ置く方法は「Safariの共有メニューからホーム画面に追加」だけである。
// このファイルは、その追加ができる状態かどうかを端末側で判定する。
//
// 判定を誤ると利用者は「書いてあるとおりにやっても出てこない」状態に陥る。
// 実際に外れやすいのは次の3つで、いずれもここで拾う。
//   ・iOS版のChrome・Edge・Firefoxは中身がSafariでも、追加の項目を持たない
//   ・iPadOSは既定でMacintoshと名乗るため、UAだけではiOSと分からない
//   ・file:// で開いたファイルは配信元を持たないため、追加できない
//
// なお「ホーム画面に追加」を実際にiPhoneで押した確認は行えていない。
// 判定できるのは、追加の条件を満たしているかどうかまでである。

export type IosBrowser = "Safari" | "Chrome" | "Edge" | "Firefox" | "アプリ内ブラウザ" | "その他";

export type Ios = { ios: boolean; version: number | null };

/**
 * iOS（iPadOSを含む）かどうかと、その版を読む。
 *
 * iPadOS 13以降は既定で「Macintosh」と名乗る。デスクトップ表示を既定にしたためで、
 * UA文字列だけでは判別できない。指で触れる点の数を併せて見る。
 * Macに外付けのタッチ機器を挿すと誤検知しうるが、案内を出すだけなので害はない。
 */
export const parseIos = (userAgent: string, maxTouchPoints = 0): Ios => {
  const mobile = /iPhone|iPad|iPod/.test(userAgent);
  const ipadDesktop = /Macintosh/.test(userAgent) && maxTouchPoints > 1;
  if (!mobile && !ipadDesktop) return { ios: false, version: null };
  // 「CPU iPhone OS 17_0 like Mac OS X」「CPU OS 16_6 like ...」の両方に当たる。
  const m = userAgent.match(/OS (\d+)[_.]/);
  return { ios: true, version: m ? Number(m[1]) : null };
};

/**
 * iOS上で何のブラウザとして動いているか。
 *
 * iOSのブラウザはすべて中身がSafariだが、外側の作りが違う。
 * ホーム画面への追加はSafariの共有メニューにしかない。
 */
export const iosBrowser = (userAgent: string): IosBrowser => {
  if (/CriOS\//.test(userAgent)) return "Chrome";
  if (/EdgiOS\//.test(userAgent)) return "Edge";
  if (/FxiOS\//.test(userAgent)) return "Firefox";
  // 他のアプリが内側で開くブラウザ。共有メニュー自体が別物になる。
  if (/(FBAN|FBAV|Instagram|Line\/|Twitter|MicroMessenger|OPiOS|GSA\/)/.test(userAgent))
    return "アプリ内ブラウザ";
  if (/Safari\//.test(userAgent)) return "Safari";
  return "その他";
};

export type InstallState =
  /** すでにホーム画面のアイコンから起動している。 */
  | "アプリとして起動中"
  /** iPhoneのSafariで、配信元から開いている。追加できる。 */
  | "ホーム画面に追加できる"
  /** iPhoneだが、Safari以外で開いている。 */
  | "Safariで開き直す"
  /** iPhoneのSafariだが、ファイルとして開いているため配信元がない。 */
  | "配信が必要"
  /** 配信されてはいるが、アプリ用の配布物ではない（単一ファイル版を置いたもの）。 */
  | "配信版ではない"
  /** iPhone・iPad以外。 */
  | "iPhone以外";

export type InstallEnv = {
  userAgent: string;
  maxTouchPoints: number;
  protocol: string;
  hostname: string;
  /** アプリ用の配布物か（マニフェストを伴っているか）。 */
  served: boolean;
  /** ホーム画面のアイコンから起動しているか。 */
  standalone: boolean;
};

/** 「ホーム画面に追加」ができる状態かどうか。 */
export const installState = (env: InstallEnv): InstallState => {
  if (env.standalone) return "アプリとして起動中";
  // 配信元の有無を先に見る。file: にも about: にも配信元がなく、ホーム画面の
  // アイコンは開く先を持てない。これは端末の種類より前に効く条件で、
  // パソコンで単一ファイル版を開いている人にも同じことが当てはまる。
  if (env.protocol !== "http:" && env.protocol !== "https:") return "配信が必要";
  // 単一ファイル版をサーバに置いただけの場合。iOSは「ホーム画面に追加」自体は
  // させてくれるが、できるのはただの近道で、全画面にも圏外対応にもならない。
  // 追加できると言い切ると、期待した物と違う結果になる。
  if (!env.served) return "配信版ではない";
  if (!parseIos(env.userAgent, env.maxTouchPoints).ios) return "iPhone以外";
  if (iosBrowser(env.userAgent) !== "Safari") return "Safariで開き直す";
  return "ホーム画面に追加できる";
};

/**
 * サービスワーカーを登録できる文脈か。
 *
 * 仕様上、安全な文脈（https、または localhost 相当）でしか登録できない。
 * 署内のパソコンでファイルを配るような http:// のアドレスでは登録に失敗し、
 * ホーム画面に追加はできても、圏外では起動しなくなる。
 */
export const secureForServiceWorker = (protocol: string, hostname: string): boolean =>
  protocol === "https:" ||
  hostname === "localhost" ||
  hostname === "127.0.0.1" ||
  hostname === "[::1]" ||
  hostname === "::1" ||
  hostname.endsWith(".localhost");

export type Offline = "オフラインで起動できる" | "起動のたびに接続が必要" | "オフライン対応なし";

/**
 * 電波の届かない場所で起動できるか。
 * 現場や取調室で開けないと使い物にならないため、独立して判定する。
 */
export const offlineReadiness = (env: {
  protocol: string;
  /** サービスワーカーがこの画面を管理下に置いているか。 */
  active: boolean;
  /** そもそも圏外対応を用意できる配布物・配信のしかたか。 */
  registrable: boolean;
}): Offline => {
  // 端末上のファイルとして持っているなら、そもそも接続を必要としない。
  if (env.protocol === "file:") return "オフラインで起動できる";
  if (env.active) return "オフラインで起動できる";
  // 単一ファイル版をどこかに置いた場合や、http:// 配信の場合。
  // 待っても効くようにはならないので、「準備中」とは言わない。
  if (!env.registrable) return "オフライン対応なし";
  return "起動のたびに接続が必要";
};

/**
 * ホーム画面のアイコンから、全画面で起動しているか。
 *
 * iOSは古くから navigator.standalone で答える。標準の表示モードの問い合わせにも
 * 応じるようになったが、版によって食い違うため両方を見る。
 */
export const detectStandalone = (): boolean => {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches
  );
};

/** いまの実行環境を読む。測れないものは追加できない側に倒す。 */
export const readInstallEnv = (): InstallEnv => ({
  userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
  maxTouchPoints: typeof navigator === "undefined" ? 0 : (navigator.maxTouchPoints ?? 0),
  protocol: typeof location === "undefined" ? "" : location.protocol,
  hostname: typeof location === "undefined" ? "" : location.hostname,
  // 配信版だけがマニフェストを伴う（src/build/pwa-assets.ts が足す）。
  served: typeof document !== "undefined" && !!document.querySelector('link[rel="manifest"]'),
  standalone: detectStandalone(),
});

/**
 * 置き場所を用意してもらうために、情報管理担当へ渡す依頼文。
 *
 * 事件情報は一切含めない。含めた時点で、この依頼自体が持ち出しになる。
 * 何を置くのか・何をしないのかを先に書くのは、審査の側が知りたいのが
 * 「外へ出るか」「何が残るか」の2点だからである。
 */
export const hostingRequest = (info: { buildLabel: string; fingerprint?: string }): string =>
  [
    "【ウェブサーバへの設置依頼】",
    "",
    "■ 置きたいもの",
    "　HTML 1つと、付随するファイル5つ（マニフェスト・サービスワーカー・アイコン3つ）。",
    "　合計およそ340キロバイト。データベースもサーバ側の処理も使いません。",
    `　版: ${info.buildLabel}`,
    // 中身から作られる名前なので、同じ文字列なら同じ配布物だと言い切れる。
    ...(info.fingerprint ? [`　配布物の指紋: ${info.fingerprint}`] : []),
    "",
    "■ 通信",
    "　起動後、外部への通信は行いません（外部の配信網・分析・広告のいずれも使いません）。",
    "　置いたサーバから、上記6ファイルを取得するだけです。",
    "",
    "■ 入力した内容の行き先",
    "　すべて端末内で処理し、送信しません。",
    "　「保存する」を選んだときだけ、そのブラウザの保存領域に残ります。",
    "　「保存・消去」画面の消去で、残したものを消せます。",
    "",
    "■ お願いしたい設定",
    "　1. https:// で配信してください。http:// では、圏外で開けるようにする仕組みが働きません。",
    "　2. 閲覧できる範囲を、必要な職員に限ってください。",
    "　3. 置き換え（版の更新）の手順を決めてください。古い版が手元に残ると記載が食い違います。",
    "",
    "■ 用途",
    "　逮捕状・捜索差押許可状の請求に添える報告書の起案の下書きを作る補助です。",
    "　決裁を代替するものではありません。",
    "",
    "※この依頼文に事件情報は含まれていません。",
  ].join("\n");

export type ManifestState =
  /** 実際に取得でき、中身も読めた。 */
  | "読める"
  /** 宣言はあるのに取得できない。サーバの設定不足。 */
  | "取得できない"
  /** 配信版ではない、または圏外で確かめられない。断定しない。 */
  | "確認していない";

/** HTMLが宣言しているマニフェストの場所。無ければ null。 */
export const manifestHref = (): string | null =>
  typeof document === "undefined"
    ? null
    : (document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href ?? null);

/**
 * マニフェストが本当に取得できるかを確かめる。
 *
 * 宣言があることと、置いてあることは別である。実測したところ、IISのように
 * 未知の拡張子へ404を返すサーバでは、宣言だけが残って中身が無い状態になる。
 * このとき利用者から見ると「手順どおり追加したのに、ただの近道ができただけ」
 * になり、原因が分からない。宣言の有無だけで判断してはいけない。
 *
 * なお、MIME種別の誤り（text/plain で返す等）は実測では影響しなかった。
 * 効くのは取得できるかどうかである。
 *
 * 取りに行けなかったときは「取得できない」と断定しない。圏外かもしれないため。
 */
export const probeManifest = async (
  href: string | null,
  fetcher: typeof fetch = fetch,
): Promise<ManifestState> => {
  if (!href) return "確認していない";
  try {
    const res = await fetcher(href);
    if (!res.ok) return "取得できない";
    // 200でもエラーページが返っていることがある。読めることまで確かめる。
    JSON.parse(await res.text());
    return "読める";
  } catch (e) {
    // JSONとして読めなかった場合と、通信できなかった場合を分ける。
    return e instanceof SyntaxError ? "取得できない" : "確認していない";
  }
};

export type Guide = { heading: string; steps: string[]; note?: string };

/** 状態ごとの手順。画面にそのまま並べる。 */
export const installGuide = (state: InstallState): Guide => {
  switch (state) {
    case "アプリとして起動中":
      return {
        heading: "アプリとして起動しています",
        steps: [
          "画面の上に、住所を入れる欄（アドレスバー）が出ていないはずです。それがアプリとして動いている印です。",
          "次からはホーム画面のアイコンを押すだけで開きます。",
        ],
        note: "アプリとして起動しているときは、Safariの共有ボタンがありません。印刷したいときは、Safariで同じアドレスを開き直してください。",
      };
    case "ホーム画面に追加できる":
      return {
        heading: "ホーム画面に追加できます",
        steps: [
          "画面のいちばん下（機種によっては上）にある、四角から上向きの矢印が出ているボタンを押します。これが「共有」ボタンです。",
          "出てきた一覧を指で上へスクロールします。",
          "「ホーム画面に追加」を押します。",
          "名前が「強制捜査報告書」になっていることを確かめて、右上の「追加」を押します。",
          "ホーム画面に紺色のアイコンができます。次からはそれを押して開きます。",
        ],
        note: "アイコンから開くと、住所を入れる欄やタブが消えて、ふつうのアプリと同じ見た目になります。",
      };
    case "Safariで開き直す":
      return {
        heading: "Safariで開き直してください",
        steps: [
          "いま使っているのはSafari以外のブラウザ（Chrome・Edge・Firefox、またはメールやSNSの中で開くブラウザ）です。",
          "これらには「ホーム画面に追加」がありません。iPhoneでは、追加できるのはSafariだけです。",
          "画面のどこかにある「Safariで開く」を押すか、アドレスをコピーしてSafariに貼り付けてください。",
          "Safariで開き直すと、この画面に手順が出ます。",
        ],
      };
    case "配信が必要":
      return {
        heading: "いまの開き方では追加できません",
        steps: [
          "この画面は、端末の中のファイルを直接開いています（アドレスが file: で始まります）。",
          "ホーム画面のアイコンは「どこを開くか」を覚える仕組みのため、ファイルを直接開いた状態では作れません。",
          "アプリにするには、署内のウェブサーバなど、アドレス（https:// から始まるもの）で開ける場所に置く必要があります。",
          "置き場所は情報管理担当に相談してください。この画面の下にある確認事項をそのまま渡せます。",
        ],
        note: "ファイルのまま使い続けることもできます。その場合はアイコンこそできませんが、電波が届かなくても開けます。",
      };
    case "配信版ではない":
      return {
        heading: "このコピーはアプリ用の配布物ではありません",
        steps: [
          "いま開いているのは、1つのHTMLにまとめた単一ファイル版です。中身は同じですが、アプリにするための添え物（表示名・アイコン・圏外対応）が付いていません。",
          "このまま「ホーム画面に追加」を押すこともできますが、できるのはただの近道です。開くとふつうにブラウザが立ち上がり、全画面にも、圏外で開けるようにもなりません。",
          "アプリにするには、配信版（dist-pwa の6ファイル）を https:// で配信できる場所に置いてください。",
          "置き場所は情報管理担当に相談してください。この画面の下にある依頼文をそのまま渡せます。",
        ],
      };
    case "iPhone以外":
      return {
        heading: "この端末はiPhone・iPadではありません",
        steps: [
          "パソコンではブラウザのアドレス欄の右にある「インストール」の印から、同じようにアプリとして置けます（Edge・Chrome）。",
          "Androidでは、メニューの「アプリをインストール」または「ホーム画面に追加」です。",
          "iPhoneで試すときは、iPhoneのSafariでこのアドレスを開いてください。",
        ],
      };
  }
};
