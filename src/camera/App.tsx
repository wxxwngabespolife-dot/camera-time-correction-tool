import { useCallback, useMemo, useRef, useState } from "react";

import {
  DATE_TIME_FIELDS,
  DATE_TIME_FIELD_LABELS,
  EXIF_READ_PROBLEM_MESSAGES,
  type DateTimeField,
} from "./exif";
import {
  applyCorrection,
  evaluateCorrection,
  formatByteSize,
  formatPrimaryDateTime,
  loadPhoto,
  previewCorrectedDateTime,
  primaryDateTime,
  type LoadedPhoto,
} from "./photos";
import {
  computeDeltaSeconds,
  formatOffset,
  offsetToSeconds,
  parseExifDateTime,
  parseInputDateTime,
  ZERO_OFFSET,
  type TimeOffsetInput,
} from "./time";
import { createZip, uniqueZipName } from "./zip";

type Mode = "manual" | "reference";

/** よくあるずれ方をワンタッチで入れるための候補。 */
const PRESETS: { label: string; seconds: number }[] = [
  { label: "-9時間", seconds: -9 * 3600 },
  { label: "-1時間", seconds: -3600 },
  { label: "-1分", seconds: -60 },
  { label: "+1分", seconds: 60 },
  { label: "+1時間", seconds: 3600 },
  { label: "+9時間", seconds: 9 * 3600 },
];

export default function App() {
  const [photos, setPhotos] = useState<LoadedPhoto[]>([]);
  const [mode, setMode] = useState<Mode>("manual");
  const [offset, setOffset] = useState<TimeOffsetInput>(ZERO_OFFSET);
  const [referenceId, setReferenceId] = useState<string | null>(null);
  const [referenceActual, setReferenceActual] = useState("");
  const [fields, setFields] = useState<DateTimeField[]>([...DATE_TIME_FIELDS]);
  const [isReading, setIsReading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const referencePhoto = useMemo(
    () => photos.find((photo) => photo.id === referenceId) ?? null,
    [photos, referenceId],
  );

  /** 基準写真方式で求まる補正量。指定が揃っていなければ null。 */
  const referenceDelta = useMemo(() => {
    if (referencePhoto === null) return null;

    const recordedText = primaryDateTime(referencePhoto.info);
    if (recordedText === null) return null;

    const recorded = parseExifDateTime(recordedText);
    const actual = parseInputDateTime(referenceActual);
    if (recorded === null || actual === null) return null;

    return computeDeltaSeconds(recorded, actual);
  }, [referencePhoto, referenceActual]);

  const deltaSeconds =
    mode === "manual" ? offsetToSeconds(offset) : (referenceDelta ?? 0);

  /** 各写真の判定結果。表示と保存で同じ結果を使う。 */
  const evaluations = useMemo(
    () =>
      photos.map((photo) => ({
        photo,
        status: evaluateCorrection(photo, deltaSeconds, fields),
      })),
    [photos, deltaSeconds, fields],
  );

  const readyItems = evaluations.filter((item) => item.status.kind === "ready");
  const blockedCount = evaluations.filter(
    (item) => item.status.kind === "blocked",
  ).length;

  const addFiles = useCallback(async (fileList: FileList | null) => {
    if (fileList === null || fileList.length === 0) return;

    setIsReading(true);
    setNotice(null);
    try {
      const loaded: LoadedPhoto[] = [];
      for (const file of Array.from(fileList)) {
        const buffer = await file.arrayBuffer();
        loaded.push(
          loadPhoto(
            `${file.name}-${file.lastModified}-${file.size}-${loaded.length}`,
            file.name,
            new Uint8Array(buffer),
          ),
        );
      }
      setPhotos((current) => [...current, ...loaded]);
    } catch {
      setNotice("ファイルの読み込みに失敗しました。");
    } finally {
      setIsReading(false);
    }
  }, []);

  const removePhoto = (id: string) => {
    setPhotos((current) => current.filter((photo) => photo.id !== id));
    setReferenceId((current) => (current === id ? null : current));
  };

  const clearAll = () => {
    setPhotos([]);
    setReferenceId(null);
    setNotice(null);
  };

  const toggleField = (field: DateTimeField) => {
    setFields((current) =>
      current.includes(field)
        ? current.filter((item) => item !== field)
        : [...current, field],
    );
  };

  const downloadBytes = (bytes: Uint8Array, fileName: string) => {
    // Uint8Array をそのまま渡すと型が合わない環境があるため ArrayBuffer に寄せる。
    const blob = new Blob([bytes.slice().buffer], {
      type: "application/octet-stream",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const downloadOne = (photo: LoadedPhoto) => {
    const status = evaluateCorrection(photo, deltaSeconds, fields);
    if (status.kind !== "ready") return;
    downloadBytes(applyCorrection(photo.bytes, status.plan), photo.fileName);
  };

  const downloadZip = () => {
    if (readyItems.length === 0) return;

    try {
      const used = new Set<string>();
      const entries = readyItems.map((item) => ({
        name: uniqueZipName(item.photo.fileName, used),
        bytes:
          item.status.kind === "ready"
            ? applyCorrection(item.photo.bytes, item.status.plan)
            : item.photo.bytes,
      }));
      downloadBytes(createZip(entries), "corrected-photos.zip");
      setNotice(`${entries.length}枚をZIPに保存しました。`);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "ZIPの作成に失敗しました。",
      );
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          写真の撮影日時 一括補正ツール
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          カメラの時計がずれたまま撮影した写真のEXIF撮影日時を、まとめて正しい時刻に直します。
        </p>
        <p className="safe-note mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-900">
          写真はブラウザ内だけで処理します。サーバーへの送信・アップロードは一切ありません。
          元のファイルは変更せず、補正後のファイルを新しく保存します。
        </p>
      </header>

      <Section step={1} title="写真を選ぶ">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            void addFiles(event.dataTransfer.files);
          }}
          className={`rounded-2xl border-2 border-dashed px-4 py-8 text-center transition ${
            isDragging
              ? "border-blue-500 bg-blue-50"
              : "border-slate-300 bg-slate-50"
          }`}
        >
          <p className="text-sm text-slate-700">
            ここにJPEGファイルをドラッグ＆ドロップ
          </p>
          <p className="my-2 text-xs text-slate-500">または</p>
          <button
            type="button"
            className="btn bg-blue-700 text-white"
            onClick={() => fileInputRef.current?.click()}
          >
            ファイルを選ぶ
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,.jpg,.jpeg"
            multiple
            className="hidden"
            onChange={(event) => {
              void addFiles(event.target.files);
              // 同じファイルを選び直せるように値を空にする。
              event.target.value = "";
            }}
          />
          {isReading && (
            <p className="mt-3 text-sm text-blue-800">読み込み中...</p>
          )}
        </div>

        {photos.length > 0 && (
          <div className="mt-3 flex items-center justify-between text-sm text-slate-700">
            <span>
              {photos.length}枚を読み込み済み
              {blockedCount > 0 && `（うち${blockedCount}枚は補正できません）`}
            </span>
            <button
              type="button"
              className="btn border border-slate-300 bg-white text-slate-700"
              onClick={clearAll}
            >
              すべて取り消す
            </button>
          </div>
        )}
      </Section>

      <Section step={2} title="ずれを指定する">
        <div className="mb-4 flex gap-2">
          <ModeButton
            active={mode === "manual"}
            onClick={() => setMode("manual")}
          >
            ずれの量を直接入力
          </ModeButton>
          <ModeButton
            active={mode === "reference"}
            onClick={() => setMode("reference")}
          >
            基準の1枚から自動計算
          </ModeButton>
        </div>

        {mode === "manual" ? (
          <ManualOffsetForm offset={offset} onChange={setOffset} />
        ) : (
          <ReferenceForm
            photos={photos}
            referenceId={referenceId}
            referenceActual={referenceActual}
            onSelectReference={setReferenceId}
            onChangeActual={setReferenceActual}
            delta={referenceDelta}
          />
        )}

        <div className="mt-4 rounded-xl bg-slate-100 px-4 py-3">
          <span className="text-sm text-slate-600">補正量：</span>
          <span className="ml-2 text-lg font-bold text-slate-900">
            {formatOffset(deltaSeconds)}
          </span>
        </div>

        <fieldset className="mt-4">
          <legend className="text-sm font-semibold text-slate-700">
            書き換える項目
          </legend>
          <div className="mt-2 flex flex-wrap gap-4">
            {DATE_TIME_FIELDS.map((field) => (
              <label
                key={field}
                className="flex items-center gap-2 text-sm text-slate-700"
              >
                <input
                  type="checkbox"
                  checked={fields.includes(field)}
                  onChange={() => toggleField(field)}
                />
                {DATE_TIME_FIELD_LABELS[field]}
              </label>
            ))}
          </div>
          {fields.length === 0 && (
            <p className="mt-2 text-sm text-amber-700">
              項目を1つ以上選んでください。
            </p>
          )}
        </fieldset>
      </Section>

      <Section step={3} title="確認して保存する">
        {photos.length === 0 ? (
          <p className="text-sm text-slate-600">
            写真を読み込むと、補正前後の日時がここに表示されます。
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              {/* 狭い画面では表を潰さず、この枠の中だけ横スクロールさせる。 */}
              <table className="w-full min-w-[36rem] text-left text-sm">
                <thead className="border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 pr-3">ファイル名</th>
                    <th className="py-2 pr-3">補正前</th>
                    <th className="py-2 pr-3">補正後</th>
                    <th className="py-2 pr-3">状態</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody>
                  {evaluations.map(({ photo, status }) => (
                    <tr key={photo.id} className="border-b border-slate-100">
                      <td className="whitespace-nowrap py-2 pr-3">
                        <span className="font-medium text-slate-900">
                          {photo.fileName}
                        </span>
                        <span className="ml-2 text-xs text-slate-500">
                          {formatByteSize(photo.byteSize)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3 tabular-nums text-slate-700">
                        {formatPrimaryDateTime(photo.info)}
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3 tabular-nums font-semibold text-slate-900">
                        {status.kind === "ready"
                          ? previewCorrectedDateTime(photo, deltaSeconds)
                          : "—"}
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3">
                        <StatusBadge photo={photo} statusKind={status.kind}>
                          {status.kind === "blocked" ? status.message : null}
                        </StatusBadge>
                      </td>
                      <td className="whitespace-nowrap py-2 text-right">
                        {status.kind === "ready" && (
                          <button
                            type="button"
                            className="mr-2 text-xs font-semibold text-blue-700 underline"
                            onClick={() => downloadOne(photo)}
                          >
                            保存
                          </button>
                        )}
                        <button
                          type="button"
                          className="text-xs text-slate-500 underline"
                          onClick={() => removePhoto(photo.id)}
                        >
                          除外
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="btn bg-blue-700 text-white disabled:bg-slate-300"
                disabled={readyItems.length === 0}
                onClick={downloadZip}
              >
                補正した{readyItems.length}枚をZIPで保存
              </button>
              {readyItems.length === 0 && photos.length > 0 && (
                <span className="text-sm text-slate-600">
                  補正量を指定すると保存できます。
                </span>
              )}
            </div>
          </>
        )}

        {notice && (
          <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-800">
            {notice}
          </p>
        )}
      </Section>

      <footer className="safe-note mt-8 border-t border-slate-200 pt-4">
        補正できるのはEXIF付きJPEGです。RAW・HEIC・動画には対応していません。
        画素データは書き換えないため、保存しても画質は劣化しません。
      </footer>
    </div>
  );
}

function Section(props: {
  step: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card mb-4">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-slate-900">
        <span className="badge bg-blue-700 text-white">{props.step}</span>
        {props.title}
      </h2>
      {props.children}
    </section>
  );
}

function ModeButton(props: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className={`btn border ${
        props.active
          ? "border-blue-700 bg-blue-700 text-white"
          : "border-slate-300 bg-white text-slate-700"
      }`}
    >
      {props.children}
    </button>
  );
}

function ManualOffsetForm(props: {
  offset: TimeOffsetInput;
  onChange: (offset: TimeOffsetInput) => void;
}) {
  const { offset, onChange } = props;

  const applyPreset = (seconds: number) => {
    const sign: 1 | -1 = seconds < 0 ? -1 : 1;
    const magnitude = Math.abs(seconds);
    onChange({
      sign,
      days: Math.floor(magnitude / 86400),
      hours: Math.floor((magnitude % 86400) / 3600),
      minutes: Math.floor((magnitude % 3600) / 60),
      seconds: magnitude % 60,
    });
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className="btn border border-slate-300 bg-white text-sm text-slate-700"
            onClick={() => applyPreset(preset.seconds)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="w-40 text-sm text-slate-700">
          <span className="mb-1 block">向き</span>
          <select
            className="input"
            value={offset.sign}
            onChange={(event) =>
              onChange({
                ...offset,
                sign: Number(event.target.value) === -1 ? -1 : 1,
              })
            }
          >
            <option value={1}>進める（+）</option>
            <option value={-1}>戻す（-）</option>
          </select>
        </label>
        <NumberField
          label="日"
          value={offset.days}
          onChange={(days) => onChange({ ...offset, days })}
        />
        <NumberField
          label="時間"
          value={offset.hours}
          onChange={(hours) => onChange({ ...offset, hours })}
        />
        <NumberField
          label="分"
          value={offset.minutes}
          onChange={(minutes) => onChange({ ...offset, minutes })}
        />
        <NumberField
          label="秒"
          value={offset.seconds}
          onChange={(seconds) => onChange({ ...offset, seconds })}
        />
      </div>
      <p className="safe-note mt-2">
        例：カメラの時計が1時間進んでいた場合は「戻す（-）」で1時間を指定します。
      </p>
    </div>
  );
}

function NumberField(props: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    // 幅はラベル側で決める。.input が w-full を持つため input には効かない。
    <label className="w-20 text-sm text-slate-700">
      <span className="mb-1 block">{props.label}</span>
      <input
        className="input tabular-nums"
        type="number"
        min={0}
        inputMode="numeric"
        value={props.value}
        onChange={(event) => {
          const parsed = Number(event.target.value);
          // 空欄や不正入力は0として扱い、NaNが計算に混ざらないようにする。
          props.onChange(
            Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0,
          );
        }}
      />
    </label>
  );
}

function ReferenceForm(props: {
  photos: LoadedPhoto[];
  referenceId: string | null;
  referenceActual: string;
  onSelectReference: (id: string) => void;
  onChangeActual: (value: string) => void;
  delta: number | null;
}) {
  const selectable = props.photos.filter(
    (photo) => primaryDateTime(photo.info) !== null,
  );

  if (selectable.length === 0) {
    return (
      <p className="text-sm text-slate-600">
        日時を読み取れる写真を読み込むと、基準として選べます。
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700">
        正しい時刻が分かっている写真を1枚選び、その写真の本当の撮影時刻を入力してください。
        ずれの量を自動で計算し、他の写真にも同じだけ適用します。
      </p>

      <label className="block text-sm text-slate-700">
        <span className="mb-1 block">基準にする写真</span>
        <select
          className="input"
          value={props.referenceId ?? ""}
          onChange={(event) => props.onSelectReference(event.target.value)}
        >
          <option value="" disabled>
            選んでください
          </option>
          {selectable.map((photo) => (
            <option key={photo.id} value={photo.id}>
              {photo.fileName}（記録：{formatPrimaryDateTime(photo.info)}）
            </option>
          ))}
        </select>
      </label>

      <label className="block text-sm text-slate-700">
        <span className="mb-1 block">その写真の本当の撮影時刻</span>
        <input
          className="input"
          type="datetime-local"
          step={1}
          value={props.referenceActual}
          onChange={(event) => props.onChangeActual(event.target.value)}
        />
      </label>

      {props.referenceId !== null &&
        props.referenceActual !== "" &&
        props.delta === null && (
          <p className="text-sm text-amber-700">
            日時を正しく入力すると補正量が計算されます。
          </p>
        )}
    </div>
  );
}

function StatusBadge(props: {
  photo: LoadedPhoto;
  statusKind: "ready" | "unchanged" | "blocked";
  children: React.ReactNode;
}) {
  if (props.statusKind === "ready") {
    return <span className="badge bg-emerald-100 text-emerald-800">補正可</span>;
  }
  if (props.statusKind === "unchanged") {
    return <span className="badge bg-slate-100 text-slate-600">変更なし</span>;
  }

  const reason =
    props.photo.problem !== null
      ? EXIF_READ_PROBLEM_MESSAGES[props.photo.problem]
      : props.children;

  return (
    <span className="badge bg-amber-100 text-amber-900" title={String(reason)}>
      {reason}
    </span>
  );
}
