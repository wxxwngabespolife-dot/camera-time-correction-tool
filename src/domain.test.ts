import { describe, expect, it, vi } from "vitest";
import {
  hasSensitiveText,
  isOverdue,
  shareSignalText,
  signalText,
  userEnteredText,
  type Task,
} from "./domain";

const task: Task = {
  id: "1",
  internalNo: "K-1",
  category: "鑑識用務",
  type: "証拠品の鑑識",
  assignee: "A係員",
  status: "着手中",
  priority: "通常",
  dueDate: "2026-01-01",
  done: "詳細",
  remaining: "係長確認",
  chiefCheck: "確認あり",
  memo: "秘匿",
  checklist: {},
  createdAt: "",
  updatedAt: "",
};

describe("domain", () => {
  it("Signal共有文は安全な項目だけを含む", () => {
    const text = signalText(task);
    expect(text).toContain("係内番号：K-1");
    expect(text).not.toContain("実施済み");
    expect(text).not.toContain("秘匿");
  });

  it("禁止ワードと電話番号らしい形式を検知する", () => {
    expect(hasSensitiveText("被害者")).toBe(true);
    expect(hasSensitiveText("090-1234-5678")).toBe(true);
    expect(hasSensitiveText("係内番号K-1")).toBe(false);
  });

  it("保存時の警告対象は利用者入力欄に限定する", () => {
    expect(userEnteredText({ ...task, type: "被疑者鑑識" })).not.toContain(
      "被疑者鑑識",
    );
    expect(
      hasSensitiveText(userEnteredText({ ...task, memo: "被害者の氏名" })),
    ).toBe(true);
  });

  it("期限超過を判定する", () => {
    expect(isOverdue(task, "2026-01-02")).toBe(true);
    expect(isOverdue({ ...task, status: "完了" }, "2026-01-02")).toBe(false);
  });
});

describe("shareSignalText", () => {
  it("共有シートに本文だけを渡す", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const copy = vi.fn().mockResolvedValue(undefined);
    expect(await shareSignalText("本文", { share, copy })).toBe("shared");
    expect(share).toHaveBeenCalledWith({ text: "本文" });
    expect(copy).not.toHaveBeenCalled();
  });

  it("共有シート非対応ならコピーにフォールバックする", async () => {
    const copy = vi.fn().mockResolvedValue(undefined);
    expect(await shareSignalText("本文", { copy })).toBe("copied");
    expect(copy).toHaveBeenCalledWith("本文");
  });

  it("canShareが拒否したらコピーにフォールバックする", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const copy = vi.fn().mockResolvedValue(undefined);
    expect(
      await shareSignalText("本文", { share, canShare: () => false, copy }),
    ).toBe("copied");
    expect(share).not.toHaveBeenCalled();
  });

  it("利用者が共有を中止したらコピーしない", async () => {
    const abort = Object.assign(new Error("abort"), { name: "AbortError" });
    const share = vi.fn().mockRejectedValue(abort);
    const copy = vi.fn().mockResolvedValue(undefined);
    expect(await shareSignalText("本文", { share, copy })).toBe("cancelled");
    expect(copy).not.toHaveBeenCalled();
  });

  it("共有が失敗したらコピーにフォールバックする", async () => {
    const share = vi.fn().mockRejectedValue(new Error("失敗"));
    const copy = vi.fn().mockResolvedValue(undefined);
    expect(await shareSignalText("本文", { share, copy })).toBe("copied");
    expect(copy).toHaveBeenCalledWith("本文");
  });
});
