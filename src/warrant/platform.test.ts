import { describe, expect, it } from "vitest";
import {
  hostingRequest,
  installGuide,
  installState,
  iosBrowser,
  offlineReadiness,
  parseIos,
  probeManifest,
  secureForServiceWorker,
  type InstallEnv,
} from "./platform";

// 実在の名乗り文字列で確かめる。iOSのブラウザはすべて Safari を名乗るため、
// 見分けの順序を間違えると全部 Safari になる。
const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.6422.80 Mobile/15E148 Safari/604.1",
  iphoneEdge:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 EdgiOS/121.0.2277.107 Mobile/15E148 Safari/604.1",
  iphoneFirefox:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/126.0 Mobile/15E148 Safari/605.1.15",
  iphoneLine:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari/604.1 Line/14.5.0",
  ipadOldStyle:
    "Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1",
  // iPadOS 13以降はこの名乗り。UAだけではMacと区別できない。
  ipadDesktopMode:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  windowsEdge:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.2210.91",
};

describe("iOSの判別", () => {
  it("iPhone・iPadを版とともに読む", () => {
    expect(parseIos(UA.iphoneSafari)).toEqual({ ios: true, version: 17 });
    expect(parseIos(UA.ipadOldStyle)).toEqual({ ios: true, version: 16 });
  });

  it("デスクトップ表示のiPadを、触れる点の数で見分ける", () => {
    expect(parseIos(UA.ipadDesktopMode, 5)).toEqual({ ios: true, version: null });
    // 同じ名乗りでも、触れないならMacとして扱う。
    expect(parseIos(UA.mac, 0)).toEqual({ ios: false, version: null });
  });

  it("Windowsは対象外", () => {
    expect(parseIos(UA.windowsEdge, 10)).toEqual({ ios: false, version: null });
  });
});

describe("iOS上のブラウザの判別", () => {
  it("Safari以外を見分ける（すべてSafariを名乗るため順序が重要）", () => {
    expect(iosBrowser(UA.iphoneSafari)).toBe("Safari");
    expect(iosBrowser(UA.iphoneChrome)).toBe("Chrome");
    expect(iosBrowser(UA.iphoneEdge)).toBe("Edge");
    expect(iosBrowser(UA.iphoneFirefox)).toBe("Firefox");
  });

  it("他のアプリの中で開くブラウザを見分ける", () => {
    expect(iosBrowser(UA.iphoneLine)).toBe("アプリ内ブラウザ");
  });
});

const env = (over: Partial<InstallEnv> = {}): InstallEnv => ({
  userAgent: UA.iphoneSafari,
  maxTouchPoints: 5,
  protocol: "https:",
  hostname: "example.local",
  served: true,
  standalone: false,
  ...over,
});

describe("ホーム画面に追加できるか", () => {
  it("iPhoneのSafariで配信元から開いていれば追加できる", () => {
    expect(installState(env())).toBe("ホーム画面に追加できる");
  });

  it("すでにアイコンから起動していれば、それを最優先で答える", () => {
    // Safari以外・file: であっても、起動済みの事実が優先される。
    expect(installState(env({ standalone: true, protocol: "file:" }))).toBe("アプリとして起動中");
  });

  it("Safari以外では追加できない", () => {
    expect(installState(env({ userAgent: UA.iphoneChrome }))).toBe("Safariで開き直す");
    expect(installState(env({ userAgent: UA.iphoneEdge }))).toBe("Safariで開き直す");
    expect(installState(env({ userAgent: UA.iphoneLine }))).toBe("Safariで開き直す");
  });

  it("ファイルとして開いている場合は配信が要る", () => {
    expect(installState(env({ protocol: "file:", hostname: "" }))).toBe("配信が必要");
  });

  it("パソコンで単一ファイル版を開いている場合も、配信が要ると答える", () => {
    // 端末の種類より、配信元の有無が先に効く。ここを取り違えると
    // パソコン向けの「インストールの印から追加できます」を出してしまい、
    // その印が出ないまま利用者が探し続けることになる。
    expect(
      installState(
        env({ userAgent: UA.windowsEdge, maxTouchPoints: 0, protocol: "file:", hostname: "" }),
      ),
    ).toBe("配信が必要");
  });

  it("単一ファイル版をサーバに置いただけなら、そう答える", () => {
    // iOSは追加自体はさせてくれるが、できるのはただの近道で、
    // 全画面にも圏外対応にもならない。「追加できる」と言い切らない。
    expect(installState(env({ served: false }))).toBe("配信版ではない");
  });

  it("iPhone以外はそう答える", () => {
    expect(installState(env({ userAgent: UA.windowsEdge, maxTouchPoints: 0 }))).toBe("iPhone以外");
  });
});

describe("サービスワーカーを登録できる文脈", () => {
  it("httpsとlocalhostだけを認める", () => {
    expect(secureForServiceWorker("https:", "example.local")).toBe(true);
    expect(secureForServiceWorker("http:", "localhost")).toBe(true);
    expect(secureForServiceWorker("http:", "127.0.0.1")).toBe(true);
  });

  it("署内のhttp配信は安全な文脈にならない", () => {
    // ここを取り違えると「アイコンはできたのに圏外で開けない」になる。
    expect(secureForServiceWorker("http:", "192.168.1.20")).toBe(false);
    expect(secureForServiceWorker("http:", "server.keisatsu.local")).toBe(false);
  });
});

describe("オフラインで起動できるか", () => {
  it("ファイルとして持っていれば接続は要らない", () => {
    expect(offlineReadiness({ protocol: "file:", active: false, registrable: false })).toBe(
      "オフラインで起動できる",
    );
  });

  it("サービスワーカーが動いていれば圏外でも起動できる", () => {
    expect(offlineReadiness({ protocol: "https:", active: true, registrable: true })).toBe(
      "オフラインで起動できる",
    );
  });

  it("配信版で、まだ効いていないなら接続が必要と答える", () => {
    // 読み直せば効く状態。待てば変わるので「対応なし」とは言わない。
    expect(offlineReadiness({ protocol: "https:", active: false, registrable: true })).toBe(
      "起動のたびに接続が必要",
    );
  });

  it("用意のしようがない配り方では、対応なしと答える", () => {
    // http:// 配信、または単一ファイル版をサーバに置いた場合。
    expect(offlineReadiness({ protocol: "http:", active: false, registrable: false })).toBe(
      "オフライン対応なし",
    );
    expect(offlineReadiness({ protocol: "https:", active: false, registrable: false })).toBe(
      "オフライン対応なし",
    );
  });
});

describe("手順の文面", () => {
  it("状態ごとに手順が用意されている", () => {
    const states = [
      "アプリとして起動中",
      "ホーム画面に追加できる",
      "Safariで開き直す",
      "配信が必要",
      "配信版ではない",
      "iPhone以外",
    ] as const;
    states.forEach((s) => {
      const g = installGuide(s);
      expect(g.heading.length).toBeGreaterThan(0);
      expect(g.steps.length).toBeGreaterThan(0);
    });
  });

  it("追加できるときは共有ボタンから始める", () => {
    const g = installGuide("ホーム画面に追加できる");
    expect(g.steps[0]).toContain("共有");
    expect(g.steps.some((s) => s.includes("ホーム画面に追加"))).toBe(true);
  });

  it("起動中は、印刷の導線が変わることを伝える", () => {
    // 全画面表示ではSafariの共有ボタンが無くなる。ここを黙っていると詰まる。
    expect(installGuide("アプリとして起動中").note).toContain("印刷");
  });
});

describe("マニフェストが本当に置いてあるか", () => {
  const res = (init: { ok: boolean; body: string }) =>
    ({ ok: init.ok, text: async () => init.body }) as unknown as Response;

  it("取得できて中身が読めれば「読める」", async () => {
    const f = async () => res({ ok: true, body: '{"name":"x"}' });
    expect(await probeManifest("https://x/manifest.webmanifest", f as typeof fetch)).toBe("読める");
  });

  it("404なら「取得できない」", async () => {
    // IISのように未知の拡張子へ404を返すサーバで実際に起きる。
    // 宣言だけ残って中身が無く、追加してもただの近道になる。
    const f = async () => res({ ok: false, body: "not found" });
    expect(await probeManifest("https://x/manifest.webmanifest", f as typeof fetch)).toBe(
      "取得できない",
    );
  });

  it("200でもエラーページが返っていれば「取得できない」", async () => {
    const f = async () => res({ ok: true, body: "<html>error</html>" });
    expect(await probeManifest("https://x/manifest.webmanifest", f as typeof fetch)).toBe(
      "取得できない",
    );
  });

  it("通信できないときは断定しない", async () => {
    // 圏外かもしれない。サーバの設定不足と決めつけない。
    const f = async () => {
      throw new TypeError("Failed to fetch");
    };
    expect(await probeManifest("https://x/manifest.webmanifest", f as typeof fetch)).toBe(
      "確認していない",
    );
  });

  it("宣言が無ければ確かめに行かない", async () => {
    // 単一ファイル版。取りに行くと説明のいらない404が出る。
    let called = false;
    const f = async () => {
      called = true;
      return res({ ok: true, body: "{}" });
    };
    expect(await probeManifest(null, f as typeof fetch)).toBe("確認していない");
    expect(called).toBe(false);
  });
});

describe("設置依頼の文面", () => {
  const t = hostingRequest({ buildLabel: "版 令和8年8月20日", fingerprint: "warrant-a7d9c55b" });

  it("審査で最初に問われることを先に書く", () => {
    expect(t).toContain("通信");
    expect(t).toContain("送信しません");
    expect(t).toContain("版 令和8年8月20日");
    expect(t).toContain("warrant-a7d9c55b");
  });

  it("httpsが要る理由を書く", () => {
    expect(t).toContain("https://");
    expect(t).toContain("圏外");
  });

  it("事件情報を含めない旨を明記する", () => {
    expect(t).toContain("事件情報は含まれていません");
  });

  it("指紋が分からなくても文面になる", () => {
    expect(hostingRequest({ buildLabel: "開発版" })).not.toContain("指紋");
  });
});
