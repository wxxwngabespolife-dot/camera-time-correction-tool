import { describe, expect, it } from "vitest";
import { applyVars } from "./ui";

describe("文例の差込み", () => {
  it("入力済みの値で置き換える", () => {
    expect(applyVars("被疑者は、{{前科前歴}}を有し", { 前科前歴: "詐欺等7回" })).toBe(
      "被疑者は、詐欺等7回を有し",
    );
  });

  it("値が無い箇所は残して後で埋めさせる", () => {
    expect(applyVars("{{前科前歴}}と{{所属組織}}", { 前科前歴: "詐欺等7回" })).toBe(
      "詐欺等7回と{{所属組織}}",
    );
    expect(applyVars("{{前科前歴}}", { 前科前歴: "  " })).toBe("{{前科前歴}}");
    expect(applyVars("{{前科前歴}}")).toBe("{{前科前歴}}");
  });

  it("同じ項目が複数あればすべて置き換える", () => {
    expect(applyVars("{{場所}}及び{{場所}}", { 場所: "被疑者方" })).toBe("被疑者方及び被疑者方");
  });
});
