import { useEffect, useMemo, useState } from "react";
import {
  buildReport,
  defaultOptions,
  dueToDate,
  formatMaskCounts,
  renderBriefing,
  renderMarkdown,
  renderText,
  reportKinds,
  sampleTranscript,
  sectionLabels,
  type ReportOptions,
} from "./incident";
import {
  categories,
  taskTypes,
  type Category,
  type Task,
} from "./domain";

const KEY = "forensics-incident-reports-v1";
const DRAFT_KEY = "forensics-incident-draft-v1";
/** 設定画面の一括削除から参照する。文字起こしを端末に残さないため。 */
export const incidentStorageKeys = [KEY, DRAFT_KEY];

type SavedReport = {
  id: string;
  title: string;
  savedAt: string;
  transcript: string;
  options: ReportOptions;
};

function loadSaved(): SavedReport[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

type Draft = { transcript: string; options: ReportOptions };

/** 画面を切り替えても、閉じてしまっても入力が消えないよう下書きを持たせる。 */
function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    return typeof d?.transcript === "string" ? d : null;
  } catch {
    return null;
  }
}

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const tabs = ["報告書", "口頭報告", "Markdown"] as const;
type Tab = (typeof tabs)[number];

export default function IncidentReport({
  toast,
  addTasks,
}: {
  toast: (m: string) => void;
  addTasks: (tasks: Task[]) => void;
}) {
  const [transcript, setTranscript] = useState(
    () => loadDraft()?.transcript ?? "",
  );
  const [opt, setOpt] = useState<ReportOptions>(() => ({
    ...defaultOptions,
    occurredOn: new Date().toISOString().slice(0, 10),
    reportedAt: stamp(),
    ...loadDraft()?.options,
  }));
  const [tab, setTab] = useState<Tab>("報告書");
  const [saved, setSaved] = useState<SavedReport[]>(loadSaved);
  const [taskCategory, setTaskCategory] = useState<Category>("鑑識用務");
  const [taskType, setTaskType] = useState<string>(taskTypes["鑑識用務"][0]);

  useEffect(() => {
    const draft: Draft = { transcript, options: opt };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [transcript, opt]);

  const ready = transcript.trim().length > 0;
  const report = useMemo(
    () => buildReport(transcript, opt),
    [transcript, opt],
  );
  const output = useMemo(() => {
    if (tab === "口頭報告") return renderBriefing(report);
    if (tab === "Markdown") return renderMarkdown(report, opt);
    return renderText(report, opt);
  }, [report, opt, tab]);

  const set = <K extends keyof ReportOptions>(k: K, v: ReportOptions[K]) =>
    setOpt((o) => ({ ...o, [k]: v }));

  const copy = async () => {
    await navigator.clipboard.writeText(output);
    toast(`${tab}をコピーしました`);
  };

  const download = () => {
    const ext = tab === "Markdown" ? "md" : "txt";
    const name = `${opt.internalNo || "報告"}_${report.kind}.${ext}`;
    const url = URL.createObjectURL(
      new Blob([output], { type: "text/plain;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    toast(`${name} を保存しました`);
  };

  const persistSaved = (next: SavedReport[]) => {
    setSaved(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };

  const save = () => {
    const item: SavedReport = {
      id: crypto.randomUUID(),
      title: `${opt.internalNo ? `${opt.internalNo} ` : ""}${report.title}`,
      savedAt: stamp(),
      transcript,
      options: opt,
    };
    persistSaved([item, ...saved]);
    toast("この端末に保存しました");
  };

  const restore = (s: SavedReport) => {
    setTranscript(s.transcript);
    setOpt({ ...defaultOptions, ...s.options });
    toast("保存内容を読み込みました");
  };

  const registerTasks = () => {
    if (!report.pending.length) return;
    const now = new Date().toISOString();
    const tasks: Task[] = report.pending.map((p) => ({
      id: crypto.randomUUID(),
      internalNo: opt.internalNo,
      category: taskCategory,
      type: taskType,
      assignee: p.owner || opt.reporter,
      status: "未着手",
      priority: p.due === "至急" ? "至急" : "通常",
      dueDate: dueToDate(p.due),
      done: "",
      remaining: p.text,
      chiefCheck: "",
      memo: `事案報告（${report.title}）の未処理事項から作成`,
      checklist: {},
      createdAt: now,
      updatedAt: now,
    }));
    addTasks(tasks);
    toast(`未処理事項 ${tasks.length} 件をタスク登録しました`);
  };

  const maskNote = formatMaskCounts(report.stats.maskCounts);

  return (
    <section className="space-y-4">
      <div className="card space-y-3">
        <div>
          <h2 className="font-bold">1. 文字起こしを貼り付ける</h2>
          <p className="safe-note">
            解析はすべてブラウザ内で行い、外部へ送信しません。SRT・WebVTT・「[時刻]
            話者：本文」・CSV・素のテキストに対応します。
          </p>
        </div>
        <textarea
          className="input h-56 font-mono text-sm"
          placeholder="例）[00:00:04] 係員A：本日9時40分頃、地域課から臨場要請の入電がありました。"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <button
            className="btn bg-white border"
            onClick={() => setTranscript(sampleTranscript)}
          >
            サンプル文字起こしを入れる
          </button>
          <button
            className="btn bg-white border"
            onClick={() => setTranscript("")}
            disabled={!ready}
          >
            クリア
          </button>
        </div>
      </div>

      <div className="card space-y-3">
        <h2 className="font-bold">2. 報告の宛先と番号</h2>
        <div className="grid sm:grid-cols-2 gap-2">
          <input
            className="input"
            placeholder="係内番号"
            value={opt.internalNo}
            onChange={(e) => set("internalNo", e.target.value)}
          />
          <input
            className="input"
            placeholder="報告先（例：係長）"
            value={opt.recipient}
            onChange={(e) => set("recipient", e.target.value)}
          />
          <input
            className="input"
            placeholder="報告者"
            value={opt.reporter}
            onChange={(e) => set("reporter", e.target.value)}
          />
          <input
            className="input"
            type="date"
            value={opt.occurredOn}
            onChange={(e) => set("occurredOn", e.target.value)}
          />
          <input
            className="input"
            placeholder="報告日時"
            value={opt.reportedAt}
            onChange={(e) => set("reportedAt", e.target.value)}
          />
          <select
            className="input"
            value={opt.kind}
            onChange={(e) =>
              set("kind", e.target.value as ReportOptions["kind"])
            }
          >
            <option value="自動">報告種別：自動判定</option>
            {reportKinds.map((k) => (
              <option key={k} value={k}>
                報告種別：{k}
              </option>
            ))}
          </select>
        </div>
        <div className="grid sm:grid-cols-2 gap-1">
          <Toggle
            label="個人特定情報を伏せ字にする"
            hint="氏名・電話番号・住所・生年月日等を〔種別〕へ置換します。"
            checked={opt.mask}
            onChange={(v) => set("mask", v)}
          />
          <Toggle
            label="報告書体（常体）へ変換する"
            hint="「〜しました」を「〜した」へ直します。"
            checked={opt.plainForm}
            onChange={(v) => set("plainForm", v)}
          />
          <Toggle
            label="対応経過（時系列）を入れる"
            checked={opt.includeTimeline}
            onChange={(v) => set("includeTimeline", v)}
          />
          <Toggle
            label="根拠の発言番号を付ける"
            hint="各行に〔#番号〕を付し、原文と突き合わせやすくします。"
            checked={opt.includeEvidence}
            onChange={(v) => set("includeEvidence", v)}
          />
          <Toggle
            label="分類できなかった発言も末尾に載せる"
            checked={opt.includeUnused}
            onChange={(v) => set("includeUnused", v)}
          />
        </div>
      </div>

      {!ready ? (
        <div className="card">
          <p className="text-slate-600">
            文字起こしを貼り付けると、ここに報告書が表示されます。
          </p>
        </div>
      ) : (
        <>
          <div className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold">3. 報告書</h2>
              <div className="flex flex-wrap gap-2">
                {tabs.map((t) => (
                  <button
                    key={t}
                    onClick={() => setTab(t)}
                    className={`btn text-sm ${tab === t ? "bg-blue-800 text-white" : "bg-white border"}`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <span className="badge bg-blue-100">{report.kind}</span>
              <span className="badge bg-slate-100">
                発話 {report.stats.utterances}／採用 {report.stats.adopted}
              </span>
              <span
                className={`badge ${opt.mask ? "bg-emerald-100" : "bg-amber-200"}`}
              >
                {opt.mask ? `マスク：${maskNote}` : "マスクなし（原文のまま）"}
              </span>
              {report.buckets.decision.length > 0 && (
                <span className="badge bg-red-600 text-white">
                  要判断 {report.buckets.decision.length}件
                </span>
              )}
              {report.buckets.risk.length > 0 && (
                <span className="badge bg-amber-500 text-white">
                  特異事項 {report.buckets.risk.length}件
                </span>
              )}
            </div>

            <pre className="bg-slate-100 p-3 rounded whitespace-pre-wrap text-sm leading-relaxed">
              {output}
            </pre>

            <div className="flex flex-wrap gap-2">
              <button className="btn bg-green-700 text-white" onClick={copy}>
                コピー
              </button>
              <button className="btn bg-blue-800 text-white" onClick={download}>
                ファイル保存
              </button>
              <button className="btn bg-white border" onClick={save}>
                この端末に保存
              </button>
            </div>
            <p className="safe-note">
              自動生成した下書きです。原文と突き合わせ、事実関係を確認してから提出してください。
            </p>
          </div>

          <div className="card space-y-2">
            <h2 className="font-bold">未処理事項をタスクへ登録</h2>
            {report.pending.length ? (
              <>
                <ul className="text-sm space-y-1">
                  {report.pending.map((p) => (
                    <li key={p.no}>
                      ・（期限：{p.due || "未定"}
                      {dueToDate(p.due) && `＝${dueToDate(p.due)}`}／担当：
                      {p.owner || opt.reporter || "未定"}）{p.text}
                    </li>
                  ))}
                </ul>
                <div className="grid sm:grid-cols-3 gap-2">
                  <select
                    className="input"
                    value={taskCategory}
                    onChange={(e) => {
                      const c = e.target.value as Category;
                      setTaskCategory(c);
                      setTaskType(taskTypes[c][0]);
                    }}
                  >
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  <select
                    className="input"
                    value={taskType}
                    onChange={(e) => setTaskType(e.target.value)}
                  >
                    {taskTypes[taskCategory].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                  <button
                    className="btn bg-blue-900 text-white"
                    onClick={registerTasks}
                  >
                    {report.pending.length}件をタスク登録
                  </button>
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-600">
                未処理事項として抽出された発言はありません。
              </p>
            )}
          </div>

          {report.unused.length > 0 && (
            <details className="card">
              <summary className="font-bold cursor-pointer">
                報告書へ採用しなかった発言（{report.unused.length}件）
              </summary>
              <p className="safe-note mt-2">
                いずれの項目にも当てはまらなかった発言です。落としてよいか確認してください。
              </p>
              <ul className="text-sm mt-2 space-y-1">
                {report.unused.map((u) => (
                  <li key={u.no}>
                    <span className="text-slate-400">#{u.no}</span> {u.text}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <details className="card">
            <summary className="font-bold cursor-pointer">
              分類の内訳を確認する
            </summary>
            <div className="mt-2 flex flex-wrap gap-2">
              {(
                Object.keys(sectionLabels) as (keyof typeof sectionLabels)[]
              ).map((k) => (
                <span className="badge bg-slate-100" key={k}>
                  {sectionLabels[k]}:{" "}
                  {k === "pending"
                    ? report.pending.length
                    : report.buckets[k].length}
                </span>
              ))}
            </div>
          </details>
        </>
      )}

      {saved.length > 0 && (
        <div className="card space-y-2">
          <h2 className="font-bold">保存した報告（この端末のみ）</h2>
          {saved.map((s) => (
            <div
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"
            >
              <span className="text-sm">
                {s.title}
                <span className="text-slate-500"> / {s.savedAt}</span>
              </span>
              <span className="flex gap-2">
                <button
                  className="btn bg-white border text-sm"
                  onClick={() => restore(s)}
                >
                  読み込み
                </button>
                <button
                  className="btn bg-white border text-sm"
                  onClick={() =>
                    confirm("削除しますか。") &&
                    persistSaved(saved.filter((x) => x.id !== s.id))
                  }
                >
                  削除
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex gap-2 py-1 items-start">
      <input
        type="checkbox"
        className="mt-1"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="text-sm">{label}</span>
        {hint && <span className="block safe-note">{hint}</span>}
      </span>
    </label>
  );
}
