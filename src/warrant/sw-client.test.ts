import { describe, expect, it } from "vitest";
import { registrable, swEligibility, worksOffline, SW_URL } from "./sw-client";

describe("登録してよい環境か", () => {
  it("https配信では登録を試みる", () => {
    expect(
      swEligibility({ supported: true, served: true, protocol: "https:", hostname: "server.local" }),
    ).toBeNull();
  });

  it("localhost も安全な文脈として扱う", () => {
    expect(swEligibility({ supported: true, served: true, protocol: "http:", hostname: "localhost" })).toBeNull();
  });

  it("単一ファイル配布では登録しない", () => {
    // file:// には配信元が無く、仕様上登録できない。
    expect(swEligibility({ supported: true, served: true, protocol: "file:", hostname: "" })).toBe("登録できない");
  });

  it("署内のhttp配信では登録しない", () => {
    // ここで無理に登録を試みると、毎回失敗の記録がコンソールに残る。
    expect(swEligibility({ supported: true, served: true, protocol: "http:", hostname: "192.168.1.20" })).toBe(
      "登録できない",
    );
  });

  it("仕組みを持たないブラウザではそう答える", () => {
    expect(swEligibility({ supported: false, served: true, protocol: "https:", hostname: "x.local" })).toBe(
      "対応していない",
    );
  });

  it("単一ファイル版をサーバに置いた場合も登録しない", () => {
    // 配信版でなければ sw.js は付いていない。取りに行っても404が出るだけで、
    // 開発者ツールに説明のいらない失敗が残る。
    expect(
      swEligibility({ supported: true, served: false, protocol: "https:", hostname: "x.local" }),
    ).toBe("登録できない");
  });
});

describe("圏外対応を用意できる配り方か", () => {
  it("配信版だけが用意できる", () => {
    expect(registrable("有効")).toBe(true);
    expect(registrable("次の起動から有効")).toBe(true);
    expect(registrable("更新あり")).toBe(true);
  });

  it("用意しようがない状態を区別する", () => {
    // 「まだ効いていない」と「これから先も効かない」を混ぜない。
    expect(registrable("登録できない")).toBe(false);
    expect(registrable("対応していない")).toBe(false);
  });
});

describe("圏外で開けるか", () => {
  it("管理下にあるときだけ開ける", () => {
    expect(worksOffline("有効")).toBe(true);
    expect(worksOffline("更新あり")).toBe(true);
  });

  it("登録直後はまだ開けない", () => {
    // この画面はサービスワーカーより先に読み込まれており、管理下にない。
    expect(worksOffline("次の起動から有効")).toBe(false);
    expect(worksOffline("登録できない")).toBe(false);
    expect(worksOffline("対応していない")).toBe(false);
  });
});

describe("参照先", () => {
  it("配信物と同じ場所を相対で指す", () => {
    // 署内サーバの下層フォルダに置かれても動くようにするため。
    expect(SW_URL).toBe("./sw.js");
  });
});
