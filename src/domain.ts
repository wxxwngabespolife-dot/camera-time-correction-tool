export const categories = ["鑑識用務", "記録用務"] as const;
export type Category = (typeof categories)[number];
export const taskTypes: Record<Category, string[]> = {
  鑑識用務: [
    "証拠品の鑑識",
    "被疑者鑑識",
    "被疑者写真の取り込み",
    "DNA登録処理",
    "月〆",
    "鑑定嘱託",
  ],
  記録用務: [
    "原票入力",
    "身柄付き・任意送致",
    "関係書類追送致",
    "受理簿・処理簿",
  ],
};
export const statuses = [
  "未着手",
  "資料待ち",
  "着手中",
  "確認待ち",
  "修正中",
  "決裁中",
  "完了",
  "期限超過",
] as const;
export const priorities = ["通常", "至急", "月〆対象"] as const;
export type Status = (typeof statuses)[number];
export type Priority = (typeof priorities)[number];
export type Task = {
  id: string;
  internalNo: string;
  category: Category;
  type: string;
  assignee: string;
  status: Status;
  priority: Priority;
  dueDate: string;
  done: string;
  remaining: string;
  chiefCheck: string;
  memo: string;
  checklist: Record<string, boolean>;
  createdAt: string;
  updatedAt: string;
};
export const checklistMap: Record<string, string[]> = {
  証拠品の鑑識: [
    "証拠品の受領確認",
    "証拠品番号・事件番号の確認",
    "鑑識実施",
    "写真撮影・整理",
    "結果記録",
    "返却・保管処理",
    "係長確認",
  ],
  被疑者鑑識: [
    "対象者確認",
    "実施日時確認",
    "必要資料確認",
    "鑑識実施",
    "写真・記録整理",
    "登録・保存確認",
    "完了報告",
  ],
  被疑者写真の取り込み: [
    "写真データ確認",
    "対象者確認",
    "取り込み処理",
    "登録内容確認",
    "エラー有無確認",
    "完了報告",
  ],
  DNA登録処理: [
    "対象確認",
    "必要書類確認",
    "資料確認",
    "登録処理",
    "登録結果確認",
    "完了報告",
  ],
  鑑定嘱託: [
    "嘱託対象確認",
    "鑑定事項確認",
    "嘱託書案作成",
    "添付資料確認",
    "決裁回付",
    "発送又は持込",
    "回答受領確認",
  ],
  月〆: [
    "証拠品鑑識の未処理確認",
    "被疑者鑑識の未処理確認",
    "被疑者写真取込の未処理確認",
    "DNA登録処理の未処理確認",
    "鑑定嘱託の回答待ち確認",
    "原票入力の未処理確認",
    "身柄付き・任意送致の処理確認",
    "関係書類追送致の未処理確認",
    "受理簿・処理簿の更新確認",
    "期限超過案件確認",
    "担当者別未処理確認",
    "翌月持越し案件確認",
    "上司報告が必要な案件確認",
  ],
  原票入力: [
    "入力対象確認",
    "関係資料確認",
    "原票入力",
    "入力内容確認",
    "修正",
    "完了報告",
  ],
  "身柄付き・任意送致": [
    "送致対象確認",
    "必要書類確認",
    "不備確認",
    "決裁",
    "送致",
    "処理簿更新",
  ],
  関係書類追送致: [
    "追送致対象確認",
    "追送書類作成",
    "添付資料確認",
    "決裁",
    "追送致",
    "処理簿更新",
  ],
  "受理簿・処理簿": [
    "受理入力",
    "処理状況更新",
    "未処理確認",
    "完了案件確認",
    "月末確認",
    "係長確認",
  ],
};
export const warningMessage =
  "この内容には、個人情報又は捜査情報に該当する可能性のある表現が含まれています。Signal投稿前に削除又は係内番号への置換をしてください。";
const banned =
  /(被害者|被疑者|参考人|通報者|氏名|住所|電話番号|携帯番号|生年月日|DNAの具体的内容|指紋画像|足跡画像|供述内容|令状|捜査方針|未公表|0[789]0[-\s]?\d{4}[-\s]?\d{4}|[一-龥]{1,8}(市|区|町|村)[一-龥0-9０-９ー丁目番地\-]{2,}|[一-龥]{2,4}[\s　]+[一-龥]{2,4})/;
export const hasSensitiveText = (s: string) => banned.test(s);
export const userEnteredText = (t: Partial<Task>) =>
  [t.internalNo, t.assignee, t.done, t.remaining, t.chiefCheck, t.memo]
    .filter(Boolean)
    .join("\n");
export const isOverdue = (
  t: Task,
  today = new Date().toISOString().slice(0, 10),
) => !!t.dueDate && t.status !== "完了" && t.dueDate < today;
export const signalText = (t: Task) =>
  `【業務進捗】\n区分：${t.category}\n用務：${t.type}\n係内番号：${t.internalNo}\n担当：${t.assignee}\n状態：${isOverdue(t) ? "期限超過" : t.status}\n残作業：${t.remaining || "なし"}\n期限：${t.dueDate || "未設定"}\n係長確認：${t.chiefCheck ? "あり" : "なし"}`;
export type ShareOutcome = "shared" | "cancelled" | "copied";
export type ShareDeps = {
  share?: (data: { text: string }) => Promise<void>;
  canShare?: (data: { text: string }) => boolean;
  copy: (text: string) => Promise<void>;
};
const isAbort = (e: unknown) =>
  typeof e === "object" && e !== null && (e as { name?: string }).name === "AbortError";
export const shareSignalText = async (
  text: string,
  deps: ShareDeps,
): Promise<ShareOutcome> => {
  const data = { text };
  if (deps.share && (!deps.canShare || deps.canShare(data))) {
    try {
      await deps.share(data);
      return "shared";
    } catch (e) {
      if (isAbort(e)) return "cancelled";
    }
  }
  await deps.copy(text);
  return "copied";
};
export const browserShareDeps = (): ShareDeps => ({
  share:
    typeof navigator.share === "function"
      ? (d) => navigator.share(d)
      : undefined,
  canShare:
    typeof navigator.canShare === "function"
      ? (d) => navigator.canShare(d)
      : undefined,
  copy: (t) => navigator.clipboard.writeText(t),
});
export const sampleTasks = (): Task[] => [
  {
    id: crypto.randomUUID(),
    internalNo: "K-001",
    category: "鑑識用務",
    type: "証拠品の鑑識",
    assignee: "A係員",
    status: "着手中",
    priority: "至急",
    dueDate: new Date().toISOString().slice(0, 10),
    done: "受領確認まで",
    remaining: "結果記録、係長確認",
    chiefCheck: "結果記録の確認",
    memo: "個人情報は記載しない",
    checklist: { 証拠品の受領確認: true },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: crypto.randomUUID(),
    internalNo: "R-014",
    category: "記録用務",
    type: "原票入力",
    assignee: "B係員",
    status: "確認待ち",
    priority: "月〆対象",
    dueDate: "2099-12-31",
    done: "入力済み",
    remaining: "確認待ち",
    chiefCheck: "",
    memo: "",
    checklist: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];
