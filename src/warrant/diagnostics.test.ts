import { describe, expect, it } from "vitest";
import { buildChecks, judgeSupport, overall, parseBrowser, reportText, type Env } from "./diagnostics";

// 実在の名乗り文字列で確かめる。並び順の思い込みで誤判定しやすいところなので、
// Chromium系Edge（Chromeも名乗る）と旧Edge、IEを必ず含める。
const UA = {
  edge120:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.2210.91",
  edge87:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/87.0.4280.88 Safari/537.36 Edg/87.0.664.66",
  edgeLegacy18:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/64.0.3282.140 Safari/537.36 Edge/18.17763",
  ie11:
    "Mozilla/5.0 (Windows NT 10.0; WOW64; Trident/7.0; rv:11.0) like Gecko",
  chrome120:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  chrome80:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.132 Safari/537.36",
  firefox115:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:115.0) Gecko/20100101 Firefox/115.0",
  safari17:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  unknown: "SomeInternalBrowser/1.0",
};

describe("ブラウザの判別", () => {
  it("Chromium系のEdgeをEdgeとして読む（Chromeも名乗るため順序が重要）", () => {
    expect(parseBrowser(UA.edge120)).toEqual({ name: "Edge", version: 120 });
    expect(parseBrowser(UA.edge87)).toEqual({ name: "Edge", version: 87 });
  });

  it("旧Edgeを別物として扱う", () => {
    expect(parseBrowser(UA.edgeLegacy18)).toEqual({ name: "Edge (旧版)", version: 18 });
  });

  it("Internet Explorer を判別する", () => {
    expect(parseBrowser(UA.ie11)).toEqual({ name: "Internet Explorer", version: 11 });
  });

  it("Chrome・Firefox・Safariを判別する", () => {
    expect(parseBrowser(UA.chrome120)).toEqual({ name: "Chrome", version: 120 });
    expect(parseBrowser(UA.firefox115)).toEqual({ name: "Firefox", version: 115 });
    expect(parseBrowser(UA.safari17)).toEqual({ name: "Safari", version: 17 });
    expect(parseBrowser(UA.iphone)).toEqual({ name: "Safari", version: 17 });
  });

  it("判別できない名乗りは不明とする", () => {
    expect(parseBrowser(UA.unknown)).toEqual({ name: "不明", version: null });
  });
});

describe("対応可否", () => {
  it("下限を満たせば対応", () => {
    expect(judgeSupport(parseBrowser(UA.edge120))).toBe("対応");
    expect(judgeSupport(parseBrowser(UA.chrome120))).toBe("対応");
    expect(judgeSupport(parseBrowser(UA.firefox115))).toBe("対応");
    expect(judgeSupport(parseBrowser(UA.safari17))).toBe("対応");
  });

  it("下限を下回れば非対応", () => {
    // Edgeの下限は88。87は落ちる。
    expect(judgeSupport(parseBrowser(UA.edge87))).toBe("非対応");
    // Chromeの下限は87。80は落ちる。
    expect(judgeSupport(parseBrowser(UA.chrome80))).toBe("非対応");
  });

  it("旧EdgeとIEは版によらず非対応", () => {
    expect(judgeSupport(parseBrowser(UA.edgeLegacy18))).toBe("非対応");
    expect(judgeSupport(parseBrowser(UA.ie11))).toBe("非対応");
  });

  it("判別できないものは断定しない", () => {
    expect(judgeSupport(parseBrowser(UA.unknown))).toBe("判定できない");
  });
});

const env = (over: Partial<Env> = {}): Env => ({
  userAgent: UA.edge120,
  protocol: "https:",
  storage: true,
  sharedStorage: false,
  clipboard: true,
  print: true,
  standalone: false,
  serviceWorker: "有効",
  manifest: "読める",
  buildLabel: "版 令和8年8月20日",
  ...over,
});

describe("診断の一覧", () => {
  it("すべて良なら総合も良", () => {
    const checks = buildChecks(env());
    expect(overall(checks)).toBe("良");
    expect(checks.every((c) => c.advice === undefined)).toBe(true);
  });

  it("非対応ブラウザは不可とし、必要な版を示す", () => {
    const checks = buildChecks(env({ userAgent: UA.edge87 }));
    const b = checks[0];
    expect(b.level).toBe("不可");
    expect(b.advice).toContain("版88以降");
    expect(overall(checks)).toBe("不可");
  });

  it("IEでは不可とし、別のブラウザを案内する", () => {
    const checks = buildChecks(env({ userAgent: UA.ie11 }));
    expect(checks[0].level).toBe("不可");
    expect(checks[0].advice).toContain("Microsoft Edge");
  });

  it("アプリとして起動しているかを記録する", () => {
    expect(buildChecks(env()).find((c) => c.label === "起動のしかた")!.value).toContain("ブラウザ");
    expect(
      buildChecks(env({ standalone: true })).find((c) => c.label === "起動のしかた")!.value,
    ).toContain("アプリ");
  });

  it("サービスワーカーが効く前は、読み直しを促す", () => {
    const checks = buildChecks(env({ serviceWorker: "次の起動から有効" }));
    const off = checks.find((c) => c.label === "オフライン")!;
    expect(off.level).toBe("注意");
    expect(off.advice).toContain("読み直す");
  });

  it("http配信では圏外で開けないことを明示する", () => {
    // 署内サーバをhttpで立てた場合。アイコンは作れるのに圏外で開けない、が起きる。
    const checks = buildChecks(
      env({ protocol: "http:", serviceWorker: "登録できない", manifest: "読める" }),
    );
    const off = checks.find((c) => c.label === "オフライン")!;
    expect(off.value).toBe("オフライン対応なし");
    expect(off.advice).toContain("単一ファイル版");
  });

  it("ファイルとして開いていれば、圏外でも開ける", () => {
    const checks = buildChecks(
      env({
        protocol: "file:",
        sharedStorage: true,
        serviceWorker: "登録できない",
        manifest: "確認していない",
      }),
    );
    expect(checks.find((c) => c.label === "オフライン")!.level).toBe("良");
  });

  it("宣言だけあってマニフェストが取れないときは注意にする", () => {
    // IISで拡張子が未登録のときに起きる。追加してもただの近道になる。
    const checks = buildChecks(env({ manifest: "取得できない" }));
    const m = checks.find((c) => c.label === "配信の設定")!;
    expect(m.level).toBe("注意");
    expect(m.advice).toContain(".webmanifest");
    expect(overall(checks)).toBe("注意");
  });

  it("単一ファイル版では配信の設定を問題にしない", () => {
    const checks = buildChecks(env({ manifest: "確認していない", protocol: "file:" }));
    const m = checks.find((c) => c.label === "配信の設定")!;
    expect(m.level).toBe("情報");
    expect(m.advice).toBeUndefined();
  });

  it("file:// では保存の分離を注意にする", () => {
    const checks = buildChecks(env({ protocol: "file:", sharedStorage: true }));
    const sep = checks.find((c) => c.label === "保存の分離")!;
    expect(sep.level).toBe("注意");
    expect(sep.advice).toContain("共用端末");
    expect(checks.find((c) => c.label === "開き方")!.value).toContain("file:");
  });

  it("保存領域が使えなければ注意にする", () => {
    const checks = buildChecks(env({ storage: false }));
    expect(checks.find((c) => c.label === "保存領域")!.level).toBe("注意");
    expect(overall(checks)).toBe("注意");
  });

  it("クリップボードと印刷が使えないときの案内を出す", () => {
    const checks = buildChecks(env({ clipboard: false, print: false }));
    expect(checks.find((c) => c.label === "クリップボード")!.advice).toContain("手動でコピー");
    expect(checks.find((c) => c.label === "印刷")!.advice).toContain("別の文書で印刷");
  });
});

describe("担当者へ渡すテキスト", () => {
  it("結果と対応をまとめる", () => {
    const e = env({ userAgent: UA.edge87, protocol: "file:", sharedStorage: true });
    const t = reportText(e, buildChecks(e));
    expect(t).toContain("【動作確認の結果】");
    expect(t).toContain("ブラウザ: Edge 版87");
    expect(t).toContain("総合: 不可");
    expect(t).toContain("版88以降");
    expect(t).toContain(UA.edge87);
  });

  it("事件情報を含めない旨を明記する", () => {
    const e = env();
    expect(reportText(e, buildChecks(e))).toContain("事件情報は含まれていません");
  });
});
