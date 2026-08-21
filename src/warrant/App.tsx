import { useEffect, useMemo, useRef, useState } from "react";
import {
  blankEvidence,
  blankFinding,
  blankPerson,
  blankPlace,
  blankProgress,
  blankReport,
  blankSeizure,
  blankSuspect,
  concealTargets,
  escapeFactors,
  measureBasis,
  measureLabels,
  personRoles,
  phrases,
  placeKinds,
  seizureCatalog,
  type MeasureKey,
  type Person,
  type PersonRole,
  type Report,
  type SearchPlace,
  type Suspect,
} from "./domain";
import {
  composeArrestBrief,
  composeAll,
  composeAttachmentText,
  composeReport,
  composeWarrantSheet,
} from "./compose";
import { review, summarize, type Finding, type Severity } from "./review";
import {
  allowsEmergencyArrest,
  crimeByKey,
  crimes,
  isMinorOffence,
  PENALTY_REFERENCE_DATE,
  severityLabel,
} from "./crimes";
import { prescriptionStatus } from "./prescription";
import { composeFact } from "./facts";
import { formatCrimePeriod, formatWarekiDate, todayIso } from "./wareki";
import {
  CheckGroup,
  DangerButton,
  DateField,
  Field,
  LongText,
  Repeater,
  Section,
  SmallButton,
  Text,
  TimeField,
  Toggle,
} from "./ui";

import {
  browserStore,
  isSharedFileStorage,
  loadDraft,
  loadPersist,
  saveDraft,
  setPersist as writePersist,
  storageAvailable,
  wipe as wipeStore,
} from "./storage";
import { currentBuildLabel } from "./buildInfo";
import {
  buildChecks,
  overall,
  reportText,
  type Check,
  type CheckLevel,
  type Env,
} from "./diagnostics";
import {
  hostingRequest,
  installGuide,
  installState,
  manifestHref,
  offlineReadiness,
  probeManifest,
  readInstallEnv,
  type InstallState,
  type ManifestState,
} from "./platform";
import {
  cacheFingerprint,
  registrable,
  startServiceWorker,
  worksOffline,
  type SwHandle,
  type SwStatus,
} from "./sw-client";

// 保存領域はモジュール読み込み時に一度だけ取得する。
const store = browserStore();

const screens = [
  "事件・処分",
  "被疑事実",
  "被疑者",
  "関係者",
  "捜査の経過",
  "強制捜査の必要性",
  "場所・目的物",
  "疎明審査",
  "出力",
  "保存・消去",
  "アプリにする",
  "動作確認",
] as const;
type Screen = (typeof screens)[number];

export default function App() {
  const [r, setR] = useState<Report>(() => loadDraft(store, blankReport(todayIso())));
  const [screen, setScreen] = useState<Screen>("事件・処分");
  const [persist, setPersist] = useState(() => loadPersist(store));
  const [toast, setToast] = useState("");
  const [swStatus, setSwStatus] = useState<SwStatus>("対応していない");
  const [manifest, setManifest] = useState<ManifestState>("確認していない");
  const sw = useRef<SwHandle | null>(null);

  const findings = useMemo(() => review(r), [r]);
  const summary = useMemo(() => summarize(findings), [findings]);

  useEffect(() => {
    saveDraft(store, persist, r);
  }, [r, persist]);

  // 圏外でも起動できるようにする準備。配信されているときだけ働き、
  // 単一ファイルとして開かれているときは何もしない。
  useEffect(() => {
    sw.current = startServiceWorker(setSwStatus);
  }, []);

  // 宣言だけあって置かれていない、という設置ミスを拾う。
  // 単一ファイル版では宣言が無いので、取りに行かない。
  useEffect(() => {
    let alive = true;
    probeManifest(manifestHref()).then((m) => {
      if (alive) setManifest(m);
    });
    return () => {
      alive = false;
    };
  }, []);

  const notify = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(""), 2200);
  };

  const set = <K extends keyof Report>(k: K, v: Report[K]) => setR((p) => ({ ...p, [k]: v }));

  const props = { r, set, setR, notify };

  return (
    <div className="min-h-screen">
      <header className="bg-slate-900 text-white px-4 py-3 sticky top-0 z-20 no-print">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="text-lg font-bold">強制捜査必要性 報告書作成支援</h1>
          <p className="text-xs text-slate-300">
            外部通信なし・端末内処理のみ／{persist ? "この端末に保存中" : "保存しない設定（画面を閉じると消えます）"}
            <span className="ml-2 text-slate-400">{currentBuildLabel()}</span>
          </p>
          <span className="ml-auto text-xs">
            <ScoreBadge score={summary.score} required={summary.counts.必須} />
          </span>
        </div>
      </header>

      {/* 新しい版が控えたときだけ出す。押されるまで入れ替えないので、
          入力の途中で画面が作り直されることはない。 */}
      {swStatus === "更新あり" && (
        <div className="no-print bg-amber-100 border-b border-amber-300 px-4 py-2">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
            <span className="font-semibold text-amber-900">新しい版が届いています。</span>
            <span className="text-amber-800 text-xs">
              入れ替えると画面が読み直されます。入力中の内容は「保存する」にしていない限り消えます。
            </span>
            <button
              className="btn bg-amber-700 text-white text-xs ml-auto min-h-[44px]"
              onClick={() => sw.current?.apply()}
            >
              いま入れ替える
            </button>
          </div>
        </div>
      )}

      <nav className="no-print px-3 pt-3 max-w-6xl mx-auto grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-1.5">
        {screens.map((s) => (
          <button
            key={s}
            onClick={() => setScreen(s)}
            // 指で押す前提。高さは iOS のタップ領域の目安（44px）を下回らないようにする。
            className={`min-h-[44px] rounded-lg px-2 py-2 text-xs font-semibold border transition ${
              screen === s
                ? "bg-blue-800 text-white border-blue-800"
                : "bg-white text-slate-700 border-slate-200 hover:border-slate-400"
            }`}
          >
            {s}
            {s === "疎明審査" && summary.counts.必須 > 0 && (
              <span className="ml-1 rounded-full bg-red-600 text-white px-1.5">
                {summary.counts.必須}
              </span>
            )}
          </button>
        ))}
      </nav>

      <main className="p-3 max-w-6xl mx-auto space-y-4">
        {screen === "事件・処分" && <CaseScreen {...props} />}
        {screen === "被疑事実" && <FactScreen {...props} />}
        {screen === "被疑者" && <SuspectsScreen {...props} />}
        {screen === "関係者" && <PeopleScreen {...props} />}
        {screen === "捜査の経過" && <ProgressScreen {...props} />}
        {screen === "強制捜査の必要性" && <NeedScreen {...props} />}
        {screen === "場所・目的物" && <PlacesScreen {...props} />}
        {screen === "疎明審査" && <ReviewScreen findings={findings} summary={summary} />}
        {screen === "出力" && <OutputScreen r={r} notify={notify} />}
        {screen === "アプリにする" && (
          <InstallScreen swStatus={swStatus} manifest={manifest} notify={notify} />
        )}
        {screen === "動作確認" && (
          <DiagnosticsScreen swStatus={swStatus} manifest={manifest} notify={notify} />
        )}
        {screen === "保存・消去" && (
          <StorageScreen
            r={r}
            setR={setR}
            persist={persist}
            setPersist={setPersist}
            notify={notify}
          />
        )}
      </main>

      {toast && (
        <div className="no-print fixed bottom-4 left-4 right-4 sm:left-auto sm:w-96 bg-slate-900 text-white p-3 rounded-xl shadow-xl text-sm">
          {toast}
        </div>
      )}
    </div>
  );
}

type ScreenProps = {
  r: Report;
  set: <K extends keyof Report>(k: K, v: Report[K]) => void;
  setR: (updater: (prev: Report) => Report) => void;
  notify: (m: string) => void;
};

function ScoreBadge({ score, required }: { score: number; required: number }) {
  const tone =
    required > 0 ? "bg-red-600" : score >= 96 ? "bg-emerald-600" : "bg-amber-500";
  return (
    <span className={`rounded-full px-2.5 py-1 font-bold text-white ${tone}`}>
      記載充足 {score}％{required > 0 && ` / 必須${required}件`}
    </span>
  );
}

// ── 事件・処分 ────────────────────────────────────────────────

function CaseScreen({ r, set, setR }: ScreenProps) {
  const period = formatCrimePeriod(r.crimeFrom, r.crimeTo, r.crimeApprox);
  return (
    <>
      <p className="safe-note rounded-xl border border-amber-300 bg-amber-50 p-3">
        本ツールは入力内容を端末内でのみ処理し、外部へ送信しません。捜査情報を扱うため、共用端末では
        「保存しない」設定のまま使用し、作業終了後は「保存・消去」から消去してください。
        生成される文面は起案の下書きであり、事実関係と法的評価は必ず起案者と決裁権者が確認してください。
      </p>

      <Section title="書式（宛先・作成者）" basis="犯罪捜査規範第13条">
        <DateField label="作成年月日" value={r.docDate} onChange={(v) => set("docDate", v)} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Text
            label="宛先（所属長）"
            value={r.addresseeOffice}
            onChange={(v) => set("addresseeOffice", v)}
            placeholder="○○警察署長"
          />
          <Text
            label="宛先の官職"
            value={r.addresseeTitle}
            onChange={(v) => set("addresseeTitle", v)}
            placeholder="司法警察員警視"
          />
          <Text
            label="宛先の氏名"
            value={r.addresseeName}
            onChange={(v) => set("addresseeName", v)}
          />
          <Text
            label="作成者の所属"
            value={r.authorOffice}
            onChange={(v) => set("authorOffice", v)}
            placeholder="○○警察署"
          />
          <Text
            label="作成者の官職"
            value={r.authorTitle}
            onChange={(v) => set("authorTitle", v)}
            placeholder="司法警察員警部補"
          />
          <Text label="作成者の氏名" value={r.authorName} onChange={(v) => set("authorName", v)} />
          <Text
            label="標題"
            value={r.title}
            onChange={(v) => set("title", v)}
            hint="通常は「捜査報告書」"
          />
          <Text
            label="取扱区分"
            value={r.classification}
            onChange={(v) => set("classification", v)}
            hint="各ページ冒頭に括弧書きで表示"
          />
          <Text
            label="ページ下部の所属表記"
            value={r.agency}
            onChange={(v) => set("agency", v)}
            placeholder="○○県警察"
          />
        </div>
      </Section>

      <Section
        title="事件の表示"
        basis="刑訴法第200条第1項、刑訴規則第142条第1項第5号"
        note={`罪名を選ぶと罰条が入り、公訴時効・緊急逮捕の可否・構成要件要素の審査が有効になります。法定刑は${PENALTY_REFERENCE_DATE}の収録です。必ず六法で確認してください。`}
      >
        <Field label="罪名を選ぶ" hint="一覧にないときは「手入力」を選び、下の欄に直接記載します。">
          <select
            className="input"
            value={r.crimeKey}
            onChange={(e) => {
              const key = e.target.value;
              const c = crimeByKey(key);
              setR((p) => ({
                ...p,
                crimeKey: key,
                // 自動入力は初期値。既に手を入れている欄は上書きしない。
                crimeName: c && (!p.crimeName || crimeByKey(p.crimeKey)?.name === p.crimeName)
                  ? c.name
                  : p.crimeName,
                penalCode:
                  c && (!p.penalCode || crimeByKey(p.crimeKey)?.article === p.penalCode)
                    ? c.article
                    : p.penalCode,
                factSlots: key === p.crimeKey ? p.factSlots : {},
              }));
            }}
          >
            <option value="">手入力（罪名データベースを使わない）</option>
            {crimes.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}（{c.article}）
              </option>
            ))}
          </select>
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Text
            label="罪名"
            value={r.crimeName}
            onChange={(v) => set("crimeName", v)}
            placeholder="恐喝"
          />
          <Text
            label="罰条"
            value={r.penalCode}
            onChange={(v) => set("penalCode", v)}
            placeholder="刑法第249条第1項、同法第60条"
            hint="共犯なら刑法第60条、未遂なら未遂処罰規定を併記"
          />
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Toggle
            label="未遂として構成する"
            hint="被疑事実の結語が「その目的を遂げなかった」に変わります。"
            checked={r.attempt}
            onChange={(v) => set("attempt", v)}
          />
          <Toggle
            label="告訴を受理済み"
            hint="親告罪で審査対象になります。"
            checked={r.kokuso}
            onChange={(v) => set("kokuso", v)}
          />
        </div>

        <CrimeInfoPanel r={r} />
      </Section>

      <Section
        title="求める強制処分"
        note="選択した処分に応じて、記載すべき節と別紙、審査項目が切り替わります。"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {(Object.keys(measureLabels) as MeasureKey[]).map((k) => (
            <label
              key={k}
              className={`flex gap-2 items-start rounded-xl border p-3 cursor-pointer transition ${
                r.measures[k] ? "border-blue-700 bg-blue-50" : "border-slate-200 bg-white"
              }`}
            >
              <input
                type="checkbox"
                className="mt-1"
                checked={r.measures[k]}
                onChange={(e) => set("measures", { ...r.measures, [k]: e.target.checked })}
              />
              <span>
                <span className="text-sm font-semibold">{measureLabels[k]}</span>
                <span className="block text-xs text-slate-500">{measureBasis[k]}</span>
              </span>
            </label>
          ))}
        </div>
      </Section>

      <Section title="犯罪日時及び場所" basis="刑訴規則第142条第1項第2号">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <DateField
            label="犯罪日時（始期）の日付"
            value={r.crimeFrom.date}
            onChange={(v) => set("crimeFrom", { ...r.crimeFrom, date: v })}
          />
          <TimeField
            label="始期の時刻"
            value={r.crimeFrom.time}
            onChange={(v) => set("crimeFrom", { ...r.crimeFrom, time: v })}
          />
          <DateField
            label="終期の日付"
            value={r.crimeTo.date}
            onChange={(v) => set("crimeTo", { ...r.crimeTo, date: v })}
            hint="同日なら空欄で可"
          />
          <TimeField
            label="終期の時刻"
            value={r.crimeTo.time}
            onChange={(v) => set("crimeTo", { ...r.crimeTo, time: v })}
          />
        </div>
        <Toggle
          label="「頃」を付す"
          hint="時刻を秒単位まで特定できないときは付します。"
          checked={r.crimeApprox}
          onChange={(v) => set("crimeApprox", v)}
        />
        <div className="rounded-lg bg-slate-100 p-3 text-sm">
          書類上の表記: <b>{period || "—"}</b>
        </div>
        <LongText
          label="犯罪場所"
          rows={2}
          value={r.crimePlace}
          onChange={(v) => set("crimePlace", v)}
          hint="所在地と名称を裏付け捜査結果に基づいて特定します。"
          placeholder={"○○県○○市○○町二丁目42番地\n株式会社○○　○○店"}
        />
      </Section>
    </>
  );
}

/** 選択した罪名の法定刑・公訴時効・逮捕上の制約をまとめて示す。 */
function CrimeInfoPanel({ r }: { r: Report }) {
  const crime = crimeByKey(r.crimeKey);
  if (!crime) return null;

  const startDate = r.crimeTo.date || r.crimeFrom.date;
  const victim = r.people.find((p) => p.role === "被害者" && p.birthDate);
  const st = startDate
    ? prescriptionStatus(crime, startDate, r.docDate, { victimBirthDate: victim?.birthDate })
    : null;

  const tone = !st
    ? "border-slate-200 bg-slate-50"
    : st.expiryDate === null
      ? "border-slate-300 bg-slate-50"
      : st.expired
        ? "border-red-400 bg-red-50"
        : (st.remainingDays ?? 0) <= 180
          ? "border-amber-400 bg-amber-50"
          : "border-emerald-300 bg-emerald-50";

  return (
    <div className={`rounded-xl border p-3 space-y-2 ${tone}`}>
      <p className="text-sm">
        <b>法定刑</b>　{crime.penaltyText}
        <span className="text-slate-500">（{severityLabel(crime.severity)}）</span>
      </p>

      <p className="text-sm">
        <b>公訴時効</b>
        {!st ? (
          <span className="text-slate-600">犯罪日時を入力すると算出します。</span>
        ) : st.expiryDate === null ? (
          <>公訴時効の適用なし（{st.prescription.basis}）</>
        ) : (
          <>
            {st.prescription.years}年 ／ 満了 <b>{formatWarekiDate(st.expiryDate)}</b>{" "}
            {st.expired ? (
              <span className="font-bold text-red-700">
                （{Math.abs(st.remainingDays ?? 0)}日超過）
              </span>
            ) : (
              <span className={(st.remainingDays ?? 0) <= 180 ? "font-bold text-amber-800" : ""}>
                （残り{st.remainingDays}日）
              </span>
            )}
          </>
        )}
      </p>
      {st?.expiryDate && (
        <p className="text-xs text-slate-600">
          {st.prescription.basis}
          {st.prescription.extensions.map((e) => `／＋${e.years}年 ${e.reason}`).join("")}
        </p>
      )}
      {st?.expiryDate && (
        <p className="text-xs text-slate-600">
          起算日は犯罪行為が終つた日（{formatWarekiDate(st.startDate)}、刑訴法第253条第1項）とし、
          初日を算入しています（同法第55条第1項但書）。停止事由（同法第254条、第255条）は考慮していません。
        </p>
      )}

      <div className="flex flex-wrap gap-1.5 pt-1">
        <span
          className={`badge ${allowsEmergencyArrest(crime.severity) ? "bg-slate-200" : "bg-amber-200"}`}
        >
          緊急逮捕 {allowsEmergencyArrest(crime.severity) ? "可" : "不可"}
        </span>
        {isMinorOffence(crime.severity) && (
          <span className="badge bg-amber-200">刑訴法第199条第1項但書の対象</span>
        )}
        {crime.shinkoku && <span className="badge bg-amber-200">親告罪</span>}
        {crime.fatal && <span className="badge bg-slate-200">人を死亡させた罪</span>}
      </div>

      {crime.note && <p className="text-xs text-slate-700">{crime.note}</p>}
    </div>
  );
}

// ── 被疑事実 ──────────────────────────────────────────────────

function FactScreen({ r, set, setR, notify }: ScreenProps) {
  const crime = crimeByKey(r.crimeKey);

  if (!crime)
    return (
      <Section
        title="被疑事実の要旨"
        basis="刑訴規則第142条第1項第2号"
        note="「事件・処分」画面で罪名を選ぶと、構成要件要素に沿った組み立てができます。手入力のままでも下の欄に直接記載できます。"
      >
        <LongText
          label="被疑事実の要旨（別紙1になります）"
          rows={6}
          value={r.hijitsu}
          onChange={(v) => set("hijitsu", v)}
          hint="日時・場所・行為・結果・故意を構成要件に対応させて記載します。"
        />
      </Section>
    );

  const composed = composeFact(crime, r, r.factSlots, { attempt: r.attempt });

  return (
    <>
      <Section
        title={`被疑事実の要旨 － ${crime.name}`}
        basis={`${crime.article}の構成要件、刑訴規則第142条第1項第2号`}
        note="構成要件要素を埋めると定型文に差し込まれます。日時・場所・被害者・共謀は他の画面の入力から自動で入ります。"
      >
        <div className="space-y-3">
          {crime.elements.map((e) => (
            <Text
              key={e.slot}
              label={`${e.label}${e.required ? "" : "（任意）"}`}
              hint={e.hint}
              value={r.factSlots[e.slot] ?? ""}
              onChange={(v) => setR((p) => ({ ...p, factSlots: { ...p.factSlots, [e.slot]: v } }))}
            />
          ))}
        </div>

        {composed.missing.length > 0 && (
          <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">
            未入力の構成要件要素が{composed.missing.length}件あります（
            {composed.missing.map((m) => m.label).join("、")}）。
          </p>
        )}
      </Section>

      <Section
        title="組み立て結果"
        note="そのまま提出せず、事案の具体的事実に合わせて加除してください。罪数と共犯の処理は起案者が判断します。"
      >
        <pre className="doc rounded-lg bg-slate-100 p-3 text-sm">{composed.text}</pre>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn bg-blue-800 text-white text-sm"
            onClick={() => {
              set("hijitsu", composed.text);
              notify("被疑事実の要旨に反映しました。内容を確認してください。");
            }}
          >
            被疑事実の要旨に反映
          </button>
          <button
            className="btn bg-white border text-sm"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(composed.text);
                notify("コピーしました。");
              } catch {
                notify("コピーできませんでした。テキストを選択してコピーしてください。");
              }
            }}
          >
            コピー
          </button>
        </div>
      </Section>

      <Section
        title="被疑事実の要旨（別紙1に出力される内容）"
        note="上の「反映」で書き換えられます。反映後の手直しはこの欄で行ってください。"
      >
        <LongText
          label="被疑事実の要旨"
          rows={6}
          value={r.hijitsu}
          onChange={(v) => set("hijitsu", v)}
        />
      </Section>
    </>
  );
}

// ── 被疑者 ────────────────────────────────────────────────────

function SuspectsScreen({ r, set }: ScreenProps) {
  const patch = (id: string, p: Partial<Suspect>) =>
    set(
      "suspects",
      r.suspects.map((s) => (s.id === id ? { ...s, ...p } : s)),
    );
  const remove = (id: string) =>
    set(
      "suspects",
      r.suspects.filter((s) => s.id !== id),
    );

  return (
    <Section
      title="被疑者"
      basis="刑訴規則第142条第1項第1号、第143条の3"
      note="逮捕の必要性は「評価」ではなく「事実」で疎明します。基礎となる事実を選択してから文章化してください。"
    >
      <Repeater
        title={`被疑者 ${r.suspects.length}名`}
        items={r.suspects}
        addLabel="被疑者を追加"
        onAdd={() => set("suspects", [...r.suspects, blankSuspect()])}
      >
        {(id, i) => {
          const s = r.suspects.find((x) => x.id === id)!;
          return (
            <>
              <div className="flex items-center justify-between">
                <b className="text-sm">被疑者 {i + 1}</b>
                {r.suspects.length > 1 && (
                  <SmallButton tone="danger" onClick={() => remove(id)}>
                    削除
                  </SmallButton>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Text label="氏名" value={s.name} onChange={(v) => patch(id, { name: v })} />
                <Text
                  label="ふりがな"
                  value={s.kana}
                  onChange={(v) => patch(id, { kana: v })}
                />
                <Text label="本籍" value={s.honseki} onChange={(v) => patch(id, { honseki: v })} />
                <Text
                  label="住居"
                  value={s.jukyo}
                  onChange={(v) => patch(id, { jukyo: v })}
                  hint="判明しないときは空欄。出力に「不詳」と入ります。"
                />
                <Text
                  label="附票住所"
                  value={s.futyo}
                  onChange={(v) => patch(id, { futyo: v })}
                  hint="住居不詳のとき、在籍照会結果で人定を補います。"
                />
                <Text
                  label="職業"
                  value={s.shokugyo}
                  onChange={(v) => patch(id, { shokugyo: v })}
                />
                <Text
                  label="所属組織・地位"
                  value={s.soshiki}
                  onChange={(v) => patch(id, { soshiki: v })}
                  hint="職業欄に括弧書きで併記されます。"
                />
                <DateField
                  label="生年月日"
                  value={s.birthDate}
                  onChange={(v) => patch(id, { birthDate: v })}
                  hint="犯行日時点の年齢を自動計算します。"
                />
                <Text
                  label="前科前歴"
                  value={s.zenka}
                  onChange={(v) => patch(id, { zenka: v })}
                  placeholder="詐欺、恐喝等10回"
                />
                <Text
                  label="引致場所"
                  value={s.inchi}
                  onChange={(v) => patch(id, { inchi: v })}
                  hint="共犯者と競合させないこと。"
                  placeholder="○○警察署又は逮捕地を管轄する警察署"
                />
              </div>

              {r.measures.arrest && (
                <div className="space-y-3 rounded-xl border border-blue-200 bg-white p-3">
                  <p className="text-sm font-bold text-blue-900">
                    逮捕の必要性（刑訴規則第143条の3）
                  </p>
                  <CheckGroup
                    label="逃亡のおそれを基礎づける事実"
                    hint="該当する事実を選んでから、下の欄で文章化します。"
                    options={escapeFactors}
                    value={s.escapeFactors}
                    onChange={(v) => patch(id, { escapeFactors: v })}
                  />
                  <LongText
                    label="逃亡のおそれ（記載文）"
                    value={s.escapeText}
                    onChange={(v) => patch(id, { escapeText: v })}
                    phrases={phrases.escape}
                    vars={{ 前科前歴: s.zenka, 所属組織: s.soshiki }}
                    rows={3}
                  />
                  <CheckGroup
                    label="罪証隠滅のおそれの対象"
                    hint="人的隠滅（働きかけの相手）と物的隠滅（対象証拠）を特定します。"
                    options={concealTargets}
                    value={s.concealTargets}
                    onChange={(v) => patch(id, { concealTargets: v })}
                  />
                  <LongText
                    label="罪証隠滅のおそれ（記載文）"
                    value={s.concealText}
                    onChange={(v) => patch(id, { concealText: v })}
                    phrases={phrases.conceal}
                    vars={{ 所属組織: s.soshiki }}
                    rows={3}
                  />
                  <Toggle
                    label="本件を否認又は黙秘している"
                    checked={s.denial}
                    onChange={(v) => patch(id, { denial: v })}
                  />
                </div>
              )}
            </>
          );
        }}
      </Repeater>
    </Section>
  );
}

// ── 関係者 ────────────────────────────────────────────────────

function PeopleScreen({ r, set }: ScreenProps) {
  const patch = (id: string, p: Partial<Person>) =>
    set(
      "people",
      r.people.map((x) => (x.id === id ? { ...x, ...p } : x)),
    );
  return (
    <Section
      title="被害者・関係者"
      basis="刑訴法第201条の2（個人特定事項の秘匿措置）"
      note="秘匿措置を採る場合、住居等を伏せて出力します。"
    >
      <Repeater
        title={`関係者 ${r.people.length}名`}
        items={r.people}
        addLabel="関係者を追加"
        empty="被害者・参考人等を追加してください。"
        onAdd={() => set("people", [...r.people, blankPerson()])}
      >
        {(id, i) => {
          const p = r.people.find((x) => x.id === id)!;
          return (
            <>
              <div className="flex items-center justify-between">
                <b className="text-sm">関係者 {i + 1}</b>
                <SmallButton
                  tone="danger"
                  onClick={() =>
                    set(
                      "people",
                      r.people.filter((x) => x.id !== id),
                    )
                  }
                >
                  削除
                </SmallButton>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="区分">
                  <select
                    className="input"
                    value={p.role}
                    onChange={(e) => patch(id, { role: e.target.value as PersonRole })}
                  >
                    {personRoles.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </Field>
                <Text label="氏名" value={p.name} onChange={(v) => patch(id, { name: v })} />
                <Text label="ふりがな" value={p.kana} onChange={(v) => patch(id, { kana: v })} />
                <DateField
                  label="生年月日"
                  value={p.birthDate}
                  onChange={(v) => patch(id, { birthDate: v })}
                />
                <Text label="本籍" value={p.honseki} onChange={(v) => patch(id, { honseki: v })} />
                <Text label="住居" value={p.jukyo} onChange={(v) => patch(id, { jukyo: v })} />
                <Text
                  label="職業"
                  value={p.shokugyo}
                  onChange={(v) => patch(id, { shokugyo: v })}
                />
              </div>
              <Toggle
                label="個人特定事項を秘匿する"
                hint="住居・本籍・職業を伏せ、秘匿の理由のみを出力します。"
                checked={p.hidden}
                onChange={(v) => patch(id, { hidden: v })}
              />
              {p.hidden && (
                <Text
                  label="秘匿の理由（出力される文言）"
                  value={p.hiddenReason}
                  onChange={(v) => patch(id, { hiddenReason: v })}
                  placeholder="暴力団事件につき秘匿とする"
                />
              )}
            </>
          );
        }}
      </Repeater>
    </Section>
  );
}

// ── 捜査の経過 ────────────────────────────────────────────────

function ProgressScreen({ r, set }: ScreenProps) {
  return (
    <>
      <Section title="端緒・事案の概要" basis="犯罪捜査規範第59条">
        <LongText
          label="犯罪発覚の端緒"
          rows={2}
          value={r.tansho}
          onChange={(v) => set("tansho", v)}
          placeholder="令和○年○月○日、被害者からの被害申告を受理したことによる。"
        />
        <LongText
          label="事案の概要"
          rows={4}
          value={r.summary}
          onChange={(v) => set("summary", v)}
          hint="誰が、いつ、どこで、誰に対し、何をしたのかを一文で示します。"
        />
      </Section>

      <Section
        title="捜査の経過"
        basis="刑訴法第199条第1項（嫌疑の相当性）"
        note="認知、供述要旨、客観証拠の解析結果、裏付け捜査結果を項目立てします。"
      >
        <Repeater
          title={`項目 ${r.progress.length}件`}
          items={r.progress}
          addLabel="項目を追加"
          empty="嫌疑の相当性を支える捜査結果を記載してください。"
          onAdd={() => set("progress", [...r.progress, blankProgress()])}
        >
          {(id, i) => {
            const p = r.progress.find((x) => x.id === id)!;
            const move = (d: number) => {
              const next = [...r.progress];
              const j = i + d;
              if (j < 0 || j >= next.length) return;
              [next[i], next[j]] = [next[j], next[i]];
              set("progress", next);
            };
            return (
              <>
                <div className="flex items-center justify-between gap-2">
                  <b className="text-sm">（{i + 1}）</b>
                  <div className="flex gap-1.5">
                    <SmallButton onClick={() => move(-1)}>↑</SmallButton>
                    <SmallButton onClick={() => move(1)}>↓</SmallButton>
                    <SmallButton
                      tone="danger"
                      onClick={() =>
                        set(
                          "progress",
                          r.progress.filter((x) => x.id !== id),
                        )
                      }
                    >
                      削除
                    </SmallButton>
                  </div>
                </div>
                <Text
                  label="見出し"
                  value={p.heading}
                  onChange={(v) =>
                    set(
                      "progress",
                      r.progress.map((x) => (x.id === id ? { ...x, heading: v } : x)),
                    )
                  }
                  placeholder="被害者の供述要旨"
                />
                <LongText
                  label="本文"
                  rows={5}
                  value={p.body}
                  onChange={(v) =>
                    set(
                      "progress",
                      r.progress.map((x) => (x.id === id ? { ...x, body: v } : x)),
                    )
                  }
                />
              </>
            );
          }}
        </Repeater>
      </Section>

      <Section
        title="被疑事実の特定"
        basis="刑訴規則第142条第1項第2号"
        note="何を、何によって特定したのかを対で記載します。"
      >
        <Repeater
          title={`特定事項 ${r.findings.length}件`}
          items={r.findings}
          addLabel="特定事項を追加"
          empty="犯罪日時・場所・被害額等の特定根拠を記載します。"
          onAdd={() => set("findings", [...r.findings, blankFinding()])}
        >
          {(id, i) => {
            const x = r.findings.find((y) => y.id === id)!;
            const upd = (p: Partial<typeof x>) =>
              set(
                "findings",
                r.findings.map((y) => (y.id === id ? { ...y, ...p } : y)),
              );
            return (
              <>
                <div className="flex items-center justify-between">
                  <b className="text-sm">（{i + 1}）</b>
                  <SmallButton
                    tone="danger"
                    onClick={() =>
                      set(
                        "findings",
                        r.findings.filter((y) => y.id !== id),
                      )
                    }
                  >
                    削除
                  </SmallButton>
                </div>
                <Text
                  label="特定する事項"
                  value={x.label}
                  onChange={(v) => upd({ label: v })}
                  placeholder="犯罪日時の特定"
                />
                <Text
                  label="特定の根拠"
                  value={x.basis}
                  onChange={(v) => upd({ basis: v })}
                  placeholder="防犯カメラ映像の解析結果"
                />
                <LongText
                  label="特定した内容"
                  rows={2}
                  value={x.value}
                  onChange={(v) => upd({ value: v })}
                />
              </>
            );
          }}
        </Repeater>
      </Section>

      <Section title="擬律・被疑事実の要旨" basis="刑法第60条、刑訴規則第142条第1項第2号">
        <LongText
          label="共犯性の擬律"
          rows={4}
          value={r.kyohan}
          onChange={(v) => set("kyohan", v)}
          hint="被疑者が複数の場合、各人の関与態様と意思の連絡を示します。"
        />
        <LongText
          label="適用罪名について"
          rows={4}
          value={r.tekiyou}
          onChange={(v) => set("tekiyou", v)}
          hint="罪数処理や既遂・未遂の擬律に説明を要する場合に記載します。"
        />
        <p className="safe-note">
          被疑事実の要旨は「被疑事実」画面で組み立てます。
        </p>
      </Section>
    </>
  );
}

// ── 強制捜査の必要性 ──────────────────────────────────────────

function NeedScreen({ r, set }: ScreenProps) {
  const m = r.measures;
  return (
    <>
      <Section title="疎明資料" basis="刑訴規則第143条">
        <Repeater
          title={`疎明資料 ${r.evidences.length}件`}
          items={r.evidences}
          addLabel="資料を追加"
          empty="被害届、供述調書、解析結果報告書、前科調書等を列挙します。"
          onAdd={() => set("evidences", [...r.evidences, blankEvidence()])}
        >
          {(id) => {
            const e = r.evidences.find((x) => x.id === id)!;
            return (
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <Text
                    label="資料名"
                    value={e.name}
                    onChange={(v) =>
                      set(
                        "evidences",
                        r.evidences.map((x) => (x.id === id ? { ...x, name: v } : x)),
                      )
                    }
                  />
                </div>
                <SmallButton
                  tone="danger"
                  onClick={() =>
                    set(
                      "evidences",
                      r.evidences.filter((x) => x.id !== id),
                    )
                  }
                >
                  削除
                </SmallButton>
              </div>
            );
          }}
        </Repeater>
      </Section>

      <Section title="強制捜査の理由（嫌疑の相当性）" basis="刑訴法第199条第1項">
        <LongText
          label="記載文"
          rows={4}
          value={r.kengiText}
          onChange={(v) => set("kengiText", v)}
          phrases={phrases.kengi}
        />
      </Section>

      {m.arrest && (
        <Section
          title="逮捕の必要性"
          basis="刑訴規則第143条の3"
          note="被疑者ごとの記載は「被疑者」画面で入力します。ここでは全体の結語を確認します。"
        >
          <ul className="text-sm space-y-1">
            {r.suspects.map((s, i) => {
              const ok = s.escapeText.trim() || s.concealText.trim();
              return (
                <li key={s.id} className="flex gap-2">
                  <span className={ok ? "text-emerald-700" : "text-red-700"}>{ok ? "✓" : "×"}</span>
                  <span>
                    被疑者{s.name || i + 1}:{" "}
                    {ok ? "記載済み" : "逃亡・罪証隠滅のいずれも未記載"}
                  </span>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {m.search && (
        <Section title="捜索差押えの必要性" basis="刑訴法第218条第1項">
          <LongText
            label="存在の蓋然性"
            rows={5}
            value={r.searchText}
            onChange={(v) => set("searchText", v)}
            phrases={phrases.search}
            vars={{
              場所: r.places
                .filter((p) => p.forSearch && p.label.trim())
                .map((p) => p.label.trim())
                .join("、"),
              目的物: r.seizures.flatMap((g) => g.items).slice(0, 3).join("、"),
            }}
            hint="その場所に目的物が存在する蓋然性を、捜査結果に基づいて具体的に示します。"
          />
        </Section>
      )}

      {m.remoteAccess && (
        <Section
          title="刑事訴訟法第218条第2項による差押え"
          basis="刑訴法第218条第2項、第219条第2項"
          note="複写すべき範囲の記載は令状の必要的記載事項です。"
        >
          <LongText
            label="必要性"
            rows={6}
            value={r.remoteText}
            onChange={(v) => set("remoteText", v)}
            phrases={phrases.remote}
          />
          <LongText
            label="複写すべき記録媒体の範囲（別紙になります）"
            rows={5}
            value={r.remoteScope}
            onChange={(v) => set("remoteScope", v)}
            phrases={phrases.remoteScope}
          />
        </Section>
      )}

      {m.inspection && (
        <Section title="検証の必要性" basis="刑訴法第218条第1項">
          <LongText
            label="記載文"
            rows={4}
            value={r.inspectionText}
            onChange={(v) => set("inspectionText", v)}
            phrases={phrases.inspection}
            vars={{
              場所: r.places
                .filter((p) => p.forInspection && p.label.trim())
                .map((p) => p.label.trim())
                .join("、"),
            }}
          />
        </Section>
      )}

      {m.urine && (
        <Section title="強制採尿の必要性" basis="最決昭和55年10月23日、刑訴法第218条第1項">
          <LongText
            label="記載文"
            rows={5}
            value={r.urineText}
            onChange={(v) => set("urineText", v)}
            phrases={phrases.urine}
            hint="任意提出を拒否された経緯、証拠の散逸性、医師による相当な方法によることを記載します。"
          />
        </Section>
      )}

      {m.extendedTerm && (
        <Section title="7日を超える有効期間の事由" basis="刑訴規則第300条">
          <LongText
            label="記載文"
            rows={3}
            value={r.termText}
            onChange={(v) => set("termText", v)}
            phrases={phrases.term}
          />
        </Section>
      )}

      {m.nightExecution && (
        <Section
          title="夜間執行"
          basis="刑訴法第116条第1項、第222条第3項"
          note="場所ごとの理由は「場所・目的物」画面で入力します。令状に記載がなければ夜間の執行はできません。"
        >
          <ul className="text-sm space-y-1">
            {r.places.filter((p) => p.nightExecution).length === 0 && (
              <li className="text-red-700">夜間執行を求める場所が指定されていません。</li>
            )}
            {r.places
              .filter((p) => p.nightExecution)
              .map((p) => (
                <li key={p.id} className="flex gap-2">
                  <span className={p.nightReason.trim() ? "text-emerald-700" : "text-red-700"}>
                    {p.nightReason.trim() ? "✓" : "×"}
                  </span>
                  <span>
                    {p.label || p.address || "場所未設定"}:{" "}
                    {p.nightReason.trim() ? "理由記載済み" : "理由未記載"}
                  </span>
                </li>
              ))}
          </ul>
        </Section>
      )}
    </>
  );
}

// ── 場所・目的物 ──────────────────────────────────────────────

function PlacesScreen({ r, set }: ScreenProps) {
  // 罪名を選んでいれば、その罪種のカタログを初期表示する。
  const [cat, setCat] = useState<string>(
    () => crimeByKey(r.crimeKey)?.seizureCategory ?? "共通",
  );
  const patch = (id: string, p: Partial<SearchPlace>) =>
    set(
      "places",
      r.places.map((x) => (x.id === id ? { ...x, ...p } : x)),
    );

  return (
    <>
      <Section
        title="捜索差押え・検証をすべき場所"
        basis="刑訴法第219条第1項"
        note="1つの場所を捜索差押えと検証の双方に立てることもできます。"
      >
        <Repeater
          title={`場所 ${r.places.length}件`}
          items={r.places}
          addLabel="場所を追加"
          empty="場所を追加してください。"
          onAdd={() => set("places", [...r.places, blankPlace()])}
        >
          {(id, i) => {
            const p = r.places.find((x) => x.id === id)!;
            return (
              <>
                <div className="flex items-center justify-between">
                  <b className="text-sm">場所 {i + 1}</b>
                  <SmallButton
                    tone="danger"
                    onClick={() =>
                      set(
                        "places",
                        r.places.filter((x) => x.id !== id),
                      )
                    }
                  >
                    削除
                  </SmallButton>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="種別">
                    <select
                      className="input"
                      value={p.kind}
                      onChange={(e) =>
                        patch(id, { kind: e.target.value as SearchPlace["kind"] })
                      }
                    >
                      {placeKinds.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </Field>
                  <Text
                    label="呼称"
                    value={p.label}
                    onChange={(v) => patch(id, { label: v })}
                    hint="別紙の突合せに使います。"
                    placeholder="被疑者○○方居室"
                  />
                </div>
                <LongText
                  label="所在地"
                  rows={2}
                  value={p.address}
                  onChange={(v) => patch(id, { address: v })}
                />
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  <Toggle
                    label="捜索差押えをすべき場所"
                    checked={p.forSearch}
                    onChange={(v) => patch(id, { forSearch: v })}
                  />
                  <Toggle
                    label="検証をすべき場所"
                    checked={p.forInspection}
                    onChange={(v) => patch(id, { forInspection: v })}
                  />
                  <Toggle
                    label="起臥寝食の用に供される場所"
                    checked={p.dwelling}
                    onChange={(v) => patch(id, { dwelling: v })}
                  />
                  <Toggle
                    label="夜間執行を求める"
                    checked={p.nightExecution}
                    onChange={(v) => patch(id, { nightExecution: v })}
                  />
                </div>
                {p.nightExecution && (
                  <LongText
                    label="夜間執行を必要とする事由"
                    rows={3}
                    value={p.nightReason}
                    onChange={(v) => patch(id, { nightReason: v })}
                    phrases={phrases.night}
                    vars={{ 店舗名: p.label }}
                  />
                )}
              </>
            );
          }}
        </Repeater>
      </Section>

      <Section
        title="差し押さえるべき物"
        basis="刑訴法第219条第1項、憲法第35条"
        note="包括的な記載は特定性を欠きます。物の類型ごとに書き分けてください。"
      >
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
          <p className="text-sm font-semibold">カタログから追加</p>
          <div className="flex flex-wrap gap-2 items-center">
            <select
              className="input max-w-xs"
              value={cat}
              onChange={(e) => setCat(e.target.value)}
            >
              {Object.keys(seizureCatalog).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {seizureCatalog[cat].map((item) => (
              <SmallButton
                key={item}
                onClick={() => {
                  const groups = r.seizures.length > 0 ? r.seizures : [blankSeizure()];
                  const first = groups[0];
                  if (first.items.includes(item)) return;
                  set(
                    "seizures",
                    groups.map((g) =>
                      g.id === first.id ? { ...g, items: [...g.items, item] } : g,
                    ),
                  );
                }}
              >
                ＋ {item}
              </SmallButton>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            最初の別紙に追加されます。関係先ごとに分ける場合は別紙を追加してから編集してください。
          </p>
        </div>

        <Repeater
          title={`別紙 ${r.seizures.length}件`}
          items={r.seizures}
          addLabel="別紙を追加"
          empty="関係先ごとに別紙を作成します。"
          onAdd={() => set("seizures", [...r.seizures, blankSeizure()])}
        >
          {(id) => {
            const g = r.seizures.find((x) => x.id === id)!;
            const upd = (items: string[]) =>
              set(
                "seizures",
                r.seizures.map((x) => (x.id === id ? { ...x, items } : x)),
              );
            return (
              <>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Field label="対象とする関係先">
                      <select
                        className="input"
                        value={g.placeLabel}
                        onChange={(e) =>
                          set(
                            "seizures",
                            r.seizures.map((x) =>
                              x.id === id ? { ...x, placeLabel: e.target.value } : x,
                            ),
                          )
                        }
                      >
                        <option value="">（未選択）</option>
                        {r.places
                          .filter((p) => p.label.trim())
                          .map((p) => (
                            <option key={p.id}>{p.label}</option>
                          ))}
                      </select>
                    </Field>
                  </div>
                  <SmallButton
                    tone="danger"
                    onClick={() =>
                      set(
                        "seizures",
                        r.seizures.filter((x) => x.id !== id),
                      )
                    }
                  >
                    削除
                  </SmallButton>
                </div>
                <div className="space-y-1.5">
                  {g.items.map((item, idx) => (
                    <div key={idx} className="flex gap-2 items-center">
                      <span className="text-xs text-slate-500 w-5 text-right">{idx + 1}</span>
                      <input
                        className="input flex-1"
                        value={item}
                        onChange={(e) =>
                          upd(g.items.map((x, j) => (j === idx ? e.target.value : x)))
                        }
                      />
                      <SmallButton
                        tone="danger"
                        onClick={() => upd(g.items.filter((_, j) => j !== idx))}
                      >
                        削除
                      </SmallButton>
                    </div>
                  ))}
                  <SmallButton onClick={() => upd([...g.items, ""])}>＋ 行を追加</SmallButton>
                </div>
              </>
            );
          }}
        </Repeater>
      </Section>
    </>
  );
}

// ── 疎明審査 ──────────────────────────────────────────────────

const severityStyle: Record<Severity, string> = {
  必須: "border-red-300 bg-red-50",
  要確認: "border-amber-300 bg-amber-50",
  参考: "border-slate-200 bg-white",
};
const severityBadge: Record<Severity, string> = {
  必須: "bg-red-600 text-white",
  要確認: "bg-amber-500 text-white",
  参考: "bg-slate-300 text-slate-800",
};

function ReviewScreen({
  findings,
  summary,
}: {
  findings: Finding[];
  summary: ReturnType<typeof summarize>;
}) {
  const order: Severity[] = ["必須", "要確認", "参考"];
  const sorted = [...findings].sort(
    (a, b) => order.indexOf(a.severity) - order.indexOf(b.severity),
  );
  return (
    <>
      <Section
        title="疎明審査"
        note="決裁及び令状審査で問われる定型的な記載漏れを検出します。指摘が無いことは令状の発付を保証するものではありません。事実関係と法的評価は必ず起案者と決裁権者が確認してください。"
      >
        <div className="grid grid-cols-3 gap-3">
          {order.map((s) => (
            <div key={s} className="card text-center">
              <p className="text-xs text-slate-500">{s}</p>
              <b className="text-3xl">{summary.counts[s]}</b>
            </div>
          ))}
        </div>
        <div>
          <div className="flex justify-between text-sm mb-1">
            <span className="font-semibold">記載充足度</span>
            <span>{summary.score}％</span>
          </div>
          <div className="h-3 rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full transition-all ${
                summary.counts.必須 > 0
                  ? "bg-red-500"
                  : summary.score >= 96
                    ? "bg-emerald-500"
                    : "bg-amber-500"
              }`}
              style={{ width: `${summary.score}%` }}
            />
          </div>
        </div>
      </Section>

      {sorted.length === 0 ? (
        <div className="card border-emerald-300 bg-emerald-50">
          <p className="font-bold text-emerald-800">指摘事項はありません。</p>
          <p className="text-sm text-emerald-900 mt-1">
            記載漏れは検出されませんでした。事実の当否、疎明資料との整合、擬律判断は別途確認してください。
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {sorted.map((f) => (
            <article key={f.id} className={`rounded-xl border p-3 ${severityStyle[f.severity]}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-bold ${severityBadge[f.severity]}`}
                >
                  {f.severity}
                </span>
                <span className="text-xs font-semibold text-slate-600">{f.section}</span>
              </div>
              <p className="mt-1.5 font-semibold text-sm">{f.message}</p>
              <p className="text-xs text-slate-600 mt-1">根拠: {f.basis}</p>
              <p className="text-xs text-slate-700 mt-1">対応: {f.hint}</p>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

// ── 出力 ──────────────────────────────────────────────────────

const outputs = [
  "報告書（本文）",
  "別紙",
  "本文＋別紙",
  "逮捕状請求書添付用（簡略）",
  "捜索差押許可状請求書 記載事項",
] as const;

function OutputScreen({ r, notify }: { r: Report; notify: (m: string) => void }) {
  const [kind, setKind] = useState<(typeof outputs)[number]>("報告書（本文）");
  const standalone = useMemo(() => readInstallEnv().standalone, []);
  const text = useMemo(() => {
    switch (kind) {
      case "報告書（本文）":
        return composeReport(r);
      case "別紙":
        return composeAttachmentText(r);
      case "本文＋別紙":
        return composeAll(r);
      case "逮捕状請求書添付用（簡略）":
        return composeArrestBrief(r);
      case "捜索差押許可状請求書 記載事項":
        return composeWarrantSheet(r);
    }
  }, [r, kind]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      notify("コピーしました。貼り付け先の書式を確認してください。");
    } catch {
      notify("コピーできませんでした。テキストを選択して手動でコピーしてください。");
    }
  };

  return (
    <>
      <div className="no-print space-y-3">
        <Section
          title="出力"
          note="生成された文面は起案の下書きです。決裁前に事実関係・法的評価・書式を必ず確認してください。"
        >
          <div className="flex flex-wrap gap-1.5">
            {outputs.map((o) => (
              <button
                key={o}
                onClick={() => setKind(o)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold border ${
                  kind === o
                    ? "bg-blue-800 text-white border-blue-800"
                    : "bg-white text-slate-700 border-slate-300"
                }`}
              >
                {o}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button className="btn bg-green-700 text-white text-sm" onClick={copy}>
              クリップボードにコピー
            </button>
            <button className="btn bg-slate-700 text-white text-sm" onClick={() => window.print()}>
              印刷 / PDF保存
            </button>
          </div>
          {standalone && (
            // 全画面表示ではSafariの共有ボタンが無く、iOSの版によっては
            // 印刷の指示そのものが握りつぶされる。押しても何も起きない、を防ぐ。
            <p className="safe-note">
              アプリとして起動しています。iPhoneでは、この状態だと印刷の画面が出ないことがあります。
              出ないときは、上の「コピー」で本文を写すか、Safariで同じアドレスを開いて印刷してください。
            </p>
          )}
        </Section>
      </div>

      <div className="print-area">
        <pre className="doc">{text}</pre>
      </div>
    </>
  );
}

// ── 保存・消去 ────────────────────────────────────────────────

function StorageScreen({
  r,
  setR,
  persist,
  setPersist,
  notify,
}: {
  r: Report;
  setR: (r: Report) => void;
  persist: boolean;
  setPersist: (v: boolean) => void;
  notify: (m: string) => void;
}) {
  const [json, setJson] = useState("");
  const available = storageAvailable(store);
  const sharedStorage = isSharedFileStorage();

  const changePersist = (v: boolean) => {
    setPersist(v);
    writePersist(store, v);
    notify(v ? "この端末に保存します。" : "保存を停止し、保存済みの下書きを削除しました。");
  };

  const wipe = () => {
    if (
      !confirm(
        "入力内容と保存済みの下書きをすべて消去し、保存を停止します。よろしいですか。",
      )
    )
      return;
    // 保存設定を残したまま画面だけ白紙にすると、自動保存が空の下書きを書き戻す。
    // 消去は保存設定ごと落とす。
    setPersist(false);
    wipeStore(store);
    setR(blankReport(todayIso()));
    setJson("");
    notify("消去し、保存を停止しました。");
  };

  return (
    <>
      <Section
        title="保存の設定"
        note="既定では保存しません。共用端末では「保存しない」のまま使用してください。"
      >
        {!available && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
            このブラウザでは保存領域が使えません。入力は続けられますが、画面を閉じると消えます。
          </p>
        )}
        {sharedStorage && (
          <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm space-y-1">
            <p className="font-bold text-red-800">
              このファイルは端末上のファイルとして開かれています。保存すると、同じ端末の同じブラウザを使う人に下書きが読まれます。
            </p>
            <p className="text-red-900">
              ブラウザは、この開き方のときファイルごとに保存領域を分けません。別の場所に置いたコピーを開いた人にも、保存した内容が見えます。
              <b>複数人で使う端末では「保存しない」のまま使用してください。</b>
            </p>
          </div>
        )}
        <Toggle
          label="この端末（ブラウザ）に下書きを保存する"
          hint="保存先はブラウザのlocalStorageのみで、外部へは送信しません。共用端末での保存は避けてください。"
          checked={persist}
          onChange={changePersist}
        />
        <p className="text-sm text-slate-600">
          現在の状態: <b>{persist ? "保存する" : "保存しない（画面を閉じると消えます）"}</b>
        </p>
      </Section>

      <Section
        title="消去"
        note="作業終了後、必ず消去してください。消去すると保存設定も「保存しない」に戻ります。ブラウザのサイトデータ削除からも消去できます。"
      >
        <DangerButton onClick={wipe}>入力内容と保存済み下書きを消去</DangerButton>
      </Section>

      <Section
        title="下書きの持ち出し・取り込み"
        note="JSONにも事件情報が含まれます。取扱いは捜査書類に準じてください。"
      >
        <div className="flex flex-wrap gap-2">
          <button
            className="btn bg-blue-800 text-white text-sm"
            onClick={() => setJson(JSON.stringify(r, null, 2))}
          >
            現在の内容をJSONで表示
          </button>
          <button
            className="btn bg-green-700 text-white text-sm"
            onClick={() => {
              try {
                const parsed = JSON.parse(json) as Report;
                if (parsed?.version !== 1) throw new Error("version");
                setR({ ...blankReport(todayIso()), ...parsed });
                notify("取り込みました。");
              } catch {
                notify("JSONを読み取れませんでした。内容を確認してください。");
              }
            }}
          >
            JSONを取り込む
          </button>
        </div>
        <textarea
          className="input h-64 font-mono text-xs"
          value={json}
          onChange={(e) => setJson(e.target.value)}
          placeholder="ここにJSONを貼り付けて「JSONを取り込む」を押します。"
        />
      </Section>
    </>
  );
}

// ── アプリにする ──────────────────────────────────────────────
// iPhoneのホーム画面にアイコンを置いて、ブラウザではなくアプリとして起動させる。
// 事件情報は扱わない画面。

const stateTone: Record<InstallState, string> = {
  アプリとして起動中: "border-emerald-400 bg-emerald-50",
  ホーム画面に追加できる: "border-blue-400 bg-blue-50",
  Safariで開き直す: "border-amber-400 bg-amber-50",
  配信が必要: "border-amber-400 bg-amber-50",
  配信版ではない: "border-amber-400 bg-amber-50",
  iPhone以外: "border-slate-300 bg-white",
};

/** ブラウザで開いたままと、アプリにした場合の違い。 */
const installDiff: Array<{ item: string; browser: string; app: string }> = [
  { item: "開き方", browser: "毎回ブラウザを開いてアドレスを出す", app: "ホーム画面のアイコンを1回押す" },
  { item: "画面", browser: "アドレス欄とタブの分だけ狭い", app: "全画面。入力欄が広く使える" },
  { item: "圏外", browser: "配信元へ接続できないと開けない", app: "一度開いていれば圏外でも起動する" },
  { item: "入力内容", browser: "端末内で処理。外へ出さない", app: "同じ。アプリにしても送信先は増えない" },
  { item: "保存の分離", browser: "配信元ごとに分かれる", app: "同じ（ブラウザと同じ保存領域を使う）" },
  { item: "印刷", browser: "Safariの共有ボタンから印刷できる", app: "共有ボタンが無い。Safariで開き直す必要がある" },
];

function InstallScreen({
  swStatus,
  manifest,
  notify,
}: {
  swStatus: SwStatus;
  manifest: ManifestState;
  notify: (m: string) => void;
}) {
  const env = useMemo(readInstallEnv, []);
  const state = installState(env);
  const guide = installGuide(state);
  const offline = offlineReadiness({
    protocol: env.protocol,
    active: worksOffline(swStatus),
    registrable: registrable(swStatus),
  });

  // 配布物の指紋。手元のコピーが係内で揃っているかの照合に使う。
  const [fingerprint, setFingerprint] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    cacheFingerprint().then((f) => {
      if (alive) setFingerprint(f);
    });
    return () => {
      alive = false;
    };
  }, [swStatus]);

  const request = hostingRequest({
    buildLabel: currentBuildLabel(),
    fingerprint: fingerprint ?? undefined,
  });
  const url = typeof location === "undefined" ? "" : location.href;

  const copy = async (text: string, ok: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(ok);
    } catch {
      notify("コピーできませんでした。文字を選択して手動でコピーしてください。");
    }
  };

  return (
    <>
      <Section
        title="アプリにする"
        note="ホーム画面にアイコンを置いて、ブラウザではなくアプリとして開けるようにします。この画面では事件情報を扱いません。"
      >
        {/* 宣言はあるのに置かれていない、という設置ミス。手順どおり進めても
            ただの近道ができるだけになるので、手順より前に出す。 */}
        {manifest === "取得できない" && (
          <div className="rounded-xl border border-red-400 bg-red-50 p-3">
            <p className="font-bold text-red-900">サーバの設定が足りません</p>
            <p className="mt-1 text-sm text-red-800">
              アプリの情報を書いたファイル（マニフェスト）を、サーバから取得できませんでした。
              このまま下の手順で追加しても、<b>全画面にならず、ただの近道ができるだけ</b>です。
              下の依頼文を設置担当へ渡して、置き直しを依頼してください。
            </p>
          </div>
        )}

        <div className={`rounded-xl border p-3 ${stateTone[state]}`}>
          <p className="font-bold">{guide.heading}</p>
          <ol className="mt-2 space-y-2">
            {guide.steps.map((s, i) => (
              <li key={i} className="flex gap-2 text-sm">
                <span className="shrink-0 rounded-full bg-slate-900 text-white w-6 h-6 grid place-items-center text-xs font-bold">
                  {i + 1}
                </span>
                <span className="leading-relaxed">{s}</span>
              </li>
            ))}
          </ol>
          {guide.note && <p className="mt-2 text-xs text-slate-700">{guide.note}</p>}
        </div>

        <div className="rounded-xl border border-slate-200 p-3 text-sm">
          <p>
            <span className="font-semibold">圏外での起動：</span>
            {offline}
          </p>
          {fingerprint && (
            <p className="mt-1 text-xs text-slate-600">
              配布物の指紋：<code className="font-mono">{fingerprint}</code>
              <span className="ml-1">（係内で同じ文字列なら、同じ中身のコピーです）</span>
            </p>
          )}
        </div>
      </Section>

      {(state === "ホーム画面に追加できる" || state === "Safariで開き直す") && (
        <Section
          title="このアドレスを開きます"
          note="Safari以外で開いている場合は、下のアドレスをコピーしてSafariに貼り付けてください。"
        >
          <p className="break-all rounded-lg bg-slate-100 p-3 font-mono text-xs">{url}</p>
          <button
            className="btn bg-green-700 text-white text-sm min-h-[44px]"
            onClick={() => copy(url, "アドレスをコピーしました。")}
          >
            アドレスをコピー
          </button>
        </Section>
      )}

      <Section title="アプリにすると何が変わるか">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-200 p-2 text-left w-24"> </th>
                <th className="border border-slate-200 p-2 text-left">ブラウザで開く</th>
                <th className="border border-slate-200 p-2 text-left">アプリにする</th>
              </tr>
            </thead>
            <tbody>
              {installDiff.map((d) => (
                <tr key={d.item}>
                  <th className="border border-slate-200 p-2 text-left align-top font-semibold bg-slate-50">
                    {d.item}
                  </th>
                  <td className="border border-slate-200 p-2 align-top">{d.browser}</td>
                  <td className="border border-slate-200 p-2 align-top">{d.app}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="safe-note">
          アプリにしても、入力した内容の扱いは変わりません。端末内で処理し、外部へ送信しません。
          共用の端末では、これまでどおり「保存しない」のまま使ってください。
        </p>
      </Section>

      <Section
        title="置き場所がまだ無いとき"
        note="ホーム画面のアイコンは「どこを開くか」を覚える仕組みです。開く先（アドレス）が要ります。"
      >
        <div className="space-y-3 text-sm">
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="font-semibold">1. 署内のウェブサーバに置く（この画面が想定している道）</p>
            <p className="mt-1 text-slate-700">
              6つのファイルを置くだけで、サーバ側の処理もデータベースも要りません。
              https:// で配信できれば、圏外でも起動するようになります。
              下の依頼文をそのまま情報管理担当へ渡せます。
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="font-semibold">2. ファイルのまま使う</p>
            <p className="mt-1 text-slate-700">
              単一ファイル版（HTML 1つ）を端末に置いて開く方法です。
              ホーム画面のアイコンは作れませんが、置き場所の用意が要らず、電波が無くても開けます。
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="font-semibold">3. 正式なアプリとして配る</p>
            <p className="mt-1 text-slate-700">
              App Store か、組織が契約した配布の仕組み（Apple Business Manager と MDM）を通す道です。
              Mac・Xcode・Apple の開発者登録・組織としての契約が必要で、個人では完結しません。
              この道を採る場合に必要な材料は、配布元（リポジトリの ios フォルダ）にあります。
            </p>
          </div>
        </div>
      </Section>

      <Section
        title="設置を依頼する"
        note="下の内容をコピーして、情報管理担当へ渡してください。事件情報は含まれません。"
      >
        <pre className="doc rounded-lg bg-slate-100 p-3 text-xs">{request}</pre>
        <button
          className="btn bg-green-700 text-white text-sm min-h-[44px]"
          onClick={() => copy(request, "コピーしました。")}
        >
          クリップボードにコピー
        </button>
      </Section>

      <Section title="確認できていないこと">
        <ul className="list-disc pl-5 text-sm space-y-1 text-slate-700">
          <li>
            iPhoneの実機での「ホーム画面に追加」は確認していません。確認できているのは、
            追加の条件（Safariであること・配信元があること）を満たしているかどうかまでです。
          </li>
          <li>
            アプリとして起動した状態で印刷が使えるかは、iOSの版によって異なります。
            使えない場合は、Safariで同じアドレスを開いて印刷してください。
          </li>
          <li>
            私物の端末で捜査情報を扱ってよいかは、所属の定めによります。
            この画面はその可否を判断しません。
          </li>
        </ul>
      </Section>
    </>
  );
}

// ── 動作確認 ──────────────────────────────────────────────────
// 配布先の端末はこちらから触れない。「動かない」と言われたときに、
// 端末自身に状態を答えさせる。事件情報は一切扱わない画面。

const levelStyle: Record<CheckLevel, string> = {
  良: "border-emerald-300 bg-emerald-50",
  注意: "border-amber-300 bg-amber-50",
  不可: "border-red-300 bg-red-50",
  情報: "border-slate-200 bg-white",
};
const levelBadge: Record<CheckLevel, string> = {
  良: "bg-emerald-600 text-white",
  注意: "bg-amber-500 text-white",
  不可: "bg-red-600 text-white",
  情報: "bg-slate-300 text-slate-800",
};

/** 実行環境を測る。測定できない項目は「使えない」側に倒す。 */
const measureEnv = (swStatus: SwStatus, manifest: ManifestState): Env => ({
  userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
  protocol: typeof location === "undefined" ? "" : location.protocol,
  storage: storageAvailable(store),
  sharedStorage: isSharedFileStorage(),
  clipboard:
    typeof navigator !== "undefined" && !!navigator.clipboard && !!navigator.clipboard.writeText,
  print: typeof window !== "undefined" && typeof window.print === "function",
  standalone: readInstallEnv().standalone,
  serviceWorker: swStatus,
  manifest,
  buildLabel: currentBuildLabel(),
});

function DiagnosticsScreen({
  swStatus,
  manifest,
  notify,
}: {
  swStatus: SwStatus;
  manifest: ManifestState;
  notify: (m: string) => void;
}) {
  const env = useMemo(() => measureEnv(swStatus, manifest), [swStatus, manifest]);
  const checks = useMemo(() => buildChecks(env), [env]);
  const total = overall(checks);
  const text = useMemo(() => reportText(env, checks), [env, checks]);

  return (
    <>
      <Section
        title="動作確認"
        note="この端末でツールが正しく動くかを確認します。事件情報は一切扱いません。結果はそのまま担当者へ伝えられます。"
      >
        <div
          className={`rounded-xl border p-3 ${
            total === "不可"
              ? "border-red-400 bg-red-50"
              : total === "注意"
                ? "border-amber-400 bg-amber-50"
                : "border-emerald-400 bg-emerald-50"
          }`}
        >
          <p className="font-bold">
            総合判定：
            {total === "良"
              ? "この端末で使えます。"
              : total === "注意"
                ? "使えますが、制限があります。"
                : "この端末では使えません。"}
          </p>
        </div>

        <div className="space-y-2">
          {checks.map((c: Check) => (
            <div key={c.label} className={`rounded-xl border p-3 ${levelStyle[c.level]}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${levelBadge[c.level]}`}>
                  {c.level}
                </span>
                <span className="text-sm font-semibold">{c.label}</span>
                <span className="text-sm">{c.value}</span>
              </div>
              {c.advice && <p className="mt-1.5 text-xs text-slate-700">{c.advice}</p>}
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="担当者へ伝える"
        note="下の内容をコピーして、係長や情報管理担当へ渡してください。事件情報は含まれません。"
      >
        <pre className="doc rounded-lg bg-slate-100 p-3 text-xs">{text}</pre>
        <button
          className="btn bg-green-700 text-white text-sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              notify("コピーしました。");
            } catch {
              notify("コピーできませんでした。上の文字を選択してコピーしてください。");
            }
          }}
        >
          クリップボードにコピー
        </button>
      </Section>
    </>
  );
}
