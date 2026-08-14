import { useState } from "react";
import {
  browserShareDeps,
  categories,
  checklistMap,
  hasSensitiveText,
  isOverdue,
  priorities,
  sampleTasks,
  shareSignalText,
  signalText,
  statuses,
  taskTypes,
  userEnteredText,
  type Category,
  type Task,
  warningMessage,
} from "./domain";
const KEY = "forensics-board-tasks-v1";
function blank(): Task {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    internalNo: "",
    category: "鑑識用務",
    type: "証拠品の鑑識",
    assignee: "",
    status: "未着手",
    priority: "通常",
    dueDate: "",
    done: "",
    remaining: "",
    chiefCheck: "",
    memo: "",
    checklist: {},
    createdAt: now,
    updatedAt: now,
  };
}
function load(): Task[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}
function saveAll(t: Task[]) {
  localStorage.setItem(KEY, JSON.stringify(t));
}
const screens = [
  "ダッシュボード",
  "鑑識用務一覧",
  "記録用務一覧",
  "新規タスク作成",
  "Signal共有文生成",
  "月〆チェック",
  "設定",
  "JSONエクスポート・インポート",
] as const;
export default function App() {
  const [tasks, setTasks] = useState<Task[]>(load);
  const [screen, setScreen] =
    useState<(typeof screens)[number]>("ダッシュボード");
  const [editing, setEditing] = useState<Task | null>(null);
  const [toast, setToast] = useState("");
  const persist = (next: Task[]) => {
    setTasks(next);
    saveAll(next);
  };
  const upsert = (t: Task) => {
    if (hasSensitiveText(userEnteredText(t)) && !confirm(warningMessage))
      return;
    persist(
      tasks.some((x) => x.id === t.id)
        ? tasks.map((x) =>
            x.id === t.id ? { ...t, updatedAt: new Date().toISOString() } : x,
          )
        : [{ ...t, updatedAt: new Date().toISOString() }, ...tasks],
    );
    setEditing(null);
    setScreen(t.category === "鑑識用務" ? "鑑識用務一覧" : "記録用務一覧");
  };
  const remove = (id: string) => {
    if (confirm("削除しますか。")) persist(tasks.filter((t) => t.id !== id));
  };
  const view =
    screen === "ダッシュボード" ? (
      <Dashboard tasks={tasks} />
    ) : screen.includes("一覧") ? (
      <List
        tasks={tasks}
        category={screen === "鑑識用務一覧" ? "鑑識用務" : "記録用務"}
        edit={(t) => {
          setEditing(t);
          setScreen("新規タスク作成");
        }}
        remove={remove}
      />
    ) : screen === "新規タスク作成" ? (
      <Editor initial={editing || blank()} save={upsert} />
    ) : screen === "Signal共有文生成" ? (
      <Signal
        tasks={tasks}
        toast={(m) => {
          setToast(m);
          setTimeout(() => setToast(""), 1800);
        }}
      />
    ) : screen === "月〆チェック" ? (
      <MonthEnd tasks={tasks} />
    ) : screen === "設定" ? (
      <Settings tasks={tasks} persist={persist} />
    ) : (
      <JsonIo tasks={tasks} persist={persist} />
    );
  return (
    <div>
      <header className="bg-blue-950 text-white p-4 sticky top-0 z-10">
        <h1 className="text-xl font-bold">鑑識係 業務進捗ボード</h1>
        <p className="text-xs text-blue-100">
          外部通信なし・localStorage保存・自動送信なし（送信は共有先で確認）
        </p>
      </header>
      <nav className="p-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
        {screens.map((s) => (
          <button
            key={s}
            onClick={() => {
              setScreen(s);
              setEditing(null);
            }}
            className={`btn text-sm ${screen === s ? "bg-blue-800 text-white" : "bg-white"}`}
          >
            {s}
          </button>
        ))}
      </nav>
      <main className="p-3 max-w-6xl mx-auto">{view}</main>
      {toast && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:w-80 bg-slate-900 text-white p-3 rounded-xl shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
function Dashboard({ tasks }: { tasks: Task[] }) {
  const today = new Date().toISOString().slice(0, 10);
  const cards = [
    ["本日の期限", tasks.filter((t) => t.dueDate === today).length],
    ["期限超過", tasks.filter((t) => isOverdue(t)).length],
    ["係長確認待ち", tasks.filter((t) => t.chiefCheck).length],
    [
      "月〆対象",
      tasks.filter((t) => t.priority === "月〆対象" || t.type === "月〆")
        .length,
    ],
  ];
  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {cards.map(([k, v]) => (
          <div className="card" key={k}>
            <p className="text-sm text-slate-500">{k}</p>
            <b className="text-3xl">{v}</b>
          </div>
        ))}
      </div>
      <Counts
        title="担当者別未処理件数"
        data={count(
          tasks.filter((t) => t.status !== "完了"),
          "assignee",
        )}
      />
      <Counts title="用務区分別件数" data={count(tasks, "category")} />
      <Counts title="状態別件数" data={count(tasks, "status")} />
    </section>
  );
}
function count<T extends keyof Task>(ts: Task[], k: T) {
  return ts.reduce<Record<string, number>>((a, t) => {
    const key = String(t[k] || "未設定");
    a[key] = (a[key] || 0) + 1;
    return a;
  }, {});
}
function Counts({
  title,
  data,
}: {
  title: string;
  data: Record<string, number>;
}) {
  return (
    <div className="card">
      <h2 className="font-bold mb-2">{title}</h2>
      <div className="flex flex-wrap gap-2">
        {Object.entries(data).map(([k, v]) => (
          <span className="badge bg-slate-100" key={k}>
            {k}: {v}
          </span>
        ))}
      </div>
    </div>
  );
}
function List({
  tasks,
  category,
  edit,
  remove,
}: {
  tasks: Task[];
  category: Category;
  edit: (t: Task) => void;
  remove: (id: string) => void;
}) {
  const [status, setStatus] = useState("");
  const [assignee, setAssignee] = useState("");
  const rows = tasks
    .filter(
      (t) =>
        t.category === category &&
        (!status || t.status === status) &&
        (!assignee || t.assignee.includes(assignee)),
    )
    .sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
  return (
    <section>
      <Filters
        status={status}
        setStatus={setStatus}
        assignee={assignee}
        setAssignee={setAssignee}
      />
      <div className="space-y-3">
        {rows.map((t) => (
          <TaskCard key={t.id} t={t} edit={edit} remove={remove} />
        ))}
      </div>
    </section>
  );
}
function Filters(p: {
  status: string;
  setStatus: (s: string) => void;
  assignee: string;
  setAssignee: (s: string) => void;
}) {
  return (
    <div className="card mb-3 grid sm:grid-cols-2 gap-2">
      <select
        className="input"
        value={p.status}
        onChange={(e) => p.setStatus(e.target.value)}
      >
        <option value="">状態すべて</option>
        {statuses.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <input
        className="input"
        placeholder="担当者フィルタ"
        value={p.assignee}
        onChange={(e) => p.setAssignee(e.target.value)}
      />
    </div>
  );
}
function TaskCard({
  t,
  edit,
  remove,
}: {
  t: Task;
  edit: (t: Task) => void;
  remove: (id: string) => void;
}) {
  return (
    <article
      className={`card ${isOverdue(t) ? "border-red-400 bg-red-50" : ""}`}
    >
      <div className="flex justify-between gap-2">
        <b>
          {t.internalNo || "番号未設定"} / {t.type}
        </b>
        <span
          className={`badge ${t.priority === "至急" || isOverdue(t) ? "bg-red-600 text-white" : "bg-blue-100"}`}
        >
          {isOverdue(t) ? "期限超過" : t.status}
        </span>
      </div>
      <p className="text-sm">
        担当:{t.assignee || "未設定"} 期限:{t.dueDate || "未設定"} 残:
        {t.remaining || "なし"}
      </p>
      <div className="mt-2 flex gap-2">
        <button className="btn bg-blue-800 text-white" onClick={() => edit(t)}>
          詳細・編集
        </button>
        <button className="btn bg-white border" onClick={() => remove(t.id)}>
          削除
        </button>
      </div>
    </article>
  );
}
function Editor({ initial, save }: { initial: Task; save: (t: Task) => void }) {
  const [t, setT] = useState(initial);
  const updateField = <K extends keyof Task>(k: K, v: Task[K]) => {
    setT({
      ...t,
      [k]: v,
      ...(k === "category"
        ? { type: taskTypes[v as Category][0], checklist: {} }
        : {}),
      ...(k === "type" ? { checklist: {} } : {}),
    });
  };
  return (
    <form
      className="card space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save(t);
      }}
    >
      <p className="safe-note">
        氏名・住所・電話番号・事件関係者情報は入力しないでください。
      </p>
      <input
        className="input"
        placeholder="係内番号"
        value={t.internalNo}
        onChange={(e) => updateField("internalNo", e.target.value)}
      />
      <div className="grid sm:grid-cols-2 gap-2">
        <select
          className="input"
          value={t.category}
          onChange={(e) => updateField("category", e.target.value as Category)}
        >
          {categories.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          className="input"
          value={t.type}
          onChange={(e) => updateField("type", e.target.value)}
        >
          {taskTypes[t.category].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      <div className="grid sm:grid-cols-3 gap-2">
        <input
          className="input"
          placeholder="担当者"
          value={t.assignee}
          onChange={(e) => updateField("assignee", e.target.value)}
        />
        <select
          className="input"
          value={t.status}
          onChange={(e) =>
            updateField("status", e.target.value as Task["status"])
          }
        >
          {statuses.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          className="input"
          value={t.priority}
          onChange={(e) =>
            updateField("priority", e.target.value as Task["priority"])
          }
        >
          {priorities.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      <input
        className="input"
        type="date"
        value={t.dueDate}
        onChange={(e) => updateField("dueDate", e.target.value)}
      />
      {(["done", "remaining", "chiefCheck", "memo"] as const).map((k) => (
        <textarea
          className="input"
          key={k}
          placeholder={
            {
              done: "実施済み",
              remaining: "残作業",
              chiefCheck: "係長確認が必要な点",
              memo: "備考",
            }[k]
          }
          value={t[k]}
          onChange={(e) => updateField(k, e.target.value)}
        />
      ))}
      <Checklist t={t} setT={setT} />
      <button className="btn bg-blue-900 text-white w-full">保存</button>
    </form>
  );
}
function Checklist({ t, setT }: { t: Task; setT: (t: Task) => void }) {
  return (
    <div>
      <h3 className="font-bold">チェックリスト</h3>
      {(checklistMap[t.type] || []).map((i) => (
        <label key={i} className="flex gap-2 py-1">
          <input
            type="checkbox"
            checked={!!t.checklist[i]}
            onChange={(e) =>
              setT({
                ...t,
                checklist: { ...t.checklist, [i]: e.target.checked },
              })
            }
          />
          {i}
        </label>
      ))}
    </div>
  );
}
function Signal({
  tasks,
  toast,
}: {
  tasks: Task[];
  toast: (m: string) => void;
}) {
  const [id, setId] = useState(tasks[0]?.id || "");
  const t = tasks.find((x) => x.id === id);
  const text = t ? signalText(t) : "";
  const confirmed = () =>
    !t ||
    !hasSensitiveText(
      [t.internalNo, t.assignee, t.remaining, t.chiefCheck].join("\n"),
    ) ||
    confirm(warningMessage);
  const copy = async () => {
    if (!confirmed()) return;
    await navigator.clipboard.writeText(text);
    toast("コピーしました");
  };
  const share = async () => {
    if (!confirmed()) return;
    const outcome = await shareSignalText(text, browserShareDeps());
    toast(
      outcome === "shared"
        ? "共有先アプリに渡しました。送信操作は共有先で確認してください。"
        : outcome === "cancelled"
          ? "共有を中止しました。"
          : "共有シート非対応のためコピーしました。",
    );
  };
  return (
    <div className="card space-y-3">
      <select
        className="input"
        value={id}
        onChange={(e) => setId(e.target.value)}
      >
        {tasks.map((t) => (
          <option key={t.id} value={t.id}>
            {t.internalNo} {t.type}
          </option>
        ))}
      </select>
      <pre className="bg-slate-100 p-3 rounded whitespace-pre-wrap">{text}</pre>
      <div className="flex gap-2">
        <button
          className="btn bg-green-700 text-white"
          onClick={share}
          disabled={!t}
        >
          Signalへ共有
        </button>
        <button className="btn bg-white" onClick={copy} disabled={!t}>
          コピー
        </button>
      </div>
      <p className="text-xs text-slate-600">
        共有シートでSignalを選ぶと本文が渡されます。送信ボタンはSignal側で利用者が押します。本アプリが自動送信することはありません。
      </p>
    </div>
  );
}
function MonthEnd({ tasks }: { tasks: Task[] }) {
  return (
    <div className="space-y-3">
      <Counts
        title="月〆対象一覧"
        data={{
          対象: tasks.filter(
            (t) => t.priority === "月〆対象" || t.type === "月〆",
          ).length,
          期限超過: tasks.filter((t) => isOverdue(t)).length,
        }}
      />
      {tasks
        .filter(
          (t) => t.priority === "月〆対象" || t.type === "月〆" || isOverdue(t),
        )
        .map((t) => (
          <TaskCard key={t.id} t={t} edit={() => {}} remove={() => {}} />
        ))}
    </div>
  );
}
function Settings({
  tasks,
  persist,
}: {
  tasks: Task[];
  persist: (t: Task[]) => void;
}) {
  return (
    <div className="card space-y-3">
      <p>保存件数: {tasks.length}</p>
      <button
        className="btn bg-blue-800 text-white"
        onClick={() => persist(sampleTasks())}
      >
        サンプルデータ投入
      </button>
      <button
        className="btn bg-red-700 text-white"
        onClick={() => confirm("全削除しますか") && persist([])}
      >
        localStorage全削除
      </button>
    </div>
  );
}
function JsonIo({
  tasks,
  persist,
}: {
  tasks: Task[];
  persist: (t: Task[]) => void;
}) {
  const [txt, setTxt] = useState("");
  return (
    <div className="card space-y-3">
      <button
        className="btn bg-blue-800 text-white"
        onClick={() => setTxt(JSON.stringify(tasks, null, 2))}
      >
        JSONエクスポート
      </button>
      <textarea
        className="input h-64"
        value={txt}
        onChange={(e) => setTxt(e.target.value)}
      />
      <button
        className="btn bg-green-700 text-white"
        onClick={() => persist(JSON.parse(txt))}
      >
        JSONインポート
      </button>
    </div>
  );
}
