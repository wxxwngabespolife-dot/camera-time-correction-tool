import { useId, useState, type ReactNode } from "react";
import type { Phrase } from "./domain";
import { formatWarekiDate } from "./wareki";

export function Section({
  title,
  basis,
  children,
  note,
}: {
  title: string;
  basis?: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="card space-y-3">
      <div>
        <h2 className="font-bold text-lg">{title}</h2>
        {basis && <p className="text-xs text-slate-500 mt-0.5">根拠: {basis}</p>}
        {note && <p className="text-xs text-slate-600 mt-1">{note}</p>}
      </div>
      {children}
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-sm font-semibold text-slate-700">{label}</span>
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      <div className="mt-1">{children}</div>
    </label>
  );
}

export function Text({
  label,
  value,
  onChange,
  hint,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  placeholder?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        className="input"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

/** 日付入力。入力と同時に和暦を表示し、書類上の表記を確認できるようにする。 */
export function DateField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) {
  const wareki = formatWarekiDate(value);
  return (
    <Field label={label} hint={hint}>
      {/* 狭い画面では和暦の表示を下段へ折り返す。日付入力は min-w-0 で縮められるようにする。 */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <input
          className="input min-w-0 flex-1"
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="text-sm text-slate-600 whitespace-nowrap sm:min-w-[8.5rem]">
          {wareki || "—"}
        </span>
      </div>
    </Field>
  );
}

export function TimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Field label={label}>
      <input
        className="input"
        type="time"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

/** 文例中の {{項目}} を入力済みの値で置き換える。値が無いものは残し、後で埋めさせる。 */
export const applyVars = (text: string, vars?: Record<string, string>): string =>
  text.replace(/\{\{(.+?)\}\}/g, (whole, key: string) => {
    const v = vars?.[key.trim()]?.trim();
    return v ? v : whole;
  });

/** 文例を選んで本文へ差し込むテキストエリア。文例は骨格であり、事案に応じた修正を促す。 */
export function LongText({
  label,
  value,
  onChange,
  hint,
  rows = 4,
  phrases,
  placeholder,
  vars,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  rows?: number;
  phrases?: Phrase[];
  placeholder?: string;
  /** 文例の {{項目}} に差し込む値。 */
  vars?: Record<string, string>;
}) {
  const [pick, setPick] = useState("");
  const id = useId();
  const insert = (index: string) => {
    const p = phrases?.[Number(index)];
    if (!p) return;
    const text = applyVars(p.text, vars);
    onChange(value.trim() ? `${value.trim()}\n${text}` : text);
    setPick("");
  };
  const leftover = /\{\{.+?\}\}/.test(value);
  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold text-slate-700">
          {label}
        </label>
        {phrases && phrases.length > 0 && (
          <select
            className="text-xs rounded border border-slate-300 bg-white px-2 py-1 max-w-[16rem]"
            value={pick}
            onChange={(e) => insert(e.target.value)}
            aria-label={`${label}の文例を挿入`}
          >
            <option value="">文例を挿入…</option>
            {phrases.map((p, i) => (
              <option key={p.label} value={i}>
                {p.label}
              </option>
            ))}
          </select>
        )}
      </div>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      <textarea
        id={id}
        className={`input mt-1 ${leftover ? "border-amber-400 bg-amber-50" : ""}`}
        rows={rows}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {leftover && (
        <p className="text-xs font-semibold text-amber-700 mt-1">
          未置換の差込み箇所（{"{{ }}"}）が残っています。事案の事実に置き換えてください。
        </p>
      )}
    </div>
  );
}

export function CheckGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  hint,
}: {
  label: string;
  options: readonly T[];
  value: T[];
  onChange: (v: T[]) => void;
  hint?: string;
}) {
  const toggle = (o: T) =>
    onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o]);
  return (
    <div>
      <p className="text-sm font-semibold text-slate-700">{label}</p>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      <div className="mt-1 flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <button
              type="button"
              key={o}
              onClick={() => toggle(o)}
              aria-pressed={on}
              className={`rounded-full px-3 py-1 text-xs font-semibold border transition ${
                on
                  ? "bg-blue-800 text-white border-blue-800"
                  : "bg-white text-slate-600 border-slate-300 hover:border-slate-400"
              }`}
            >
              {o}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Toggle({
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
    <label className="flex gap-2 items-start cursor-pointer">
      <input
        type="checkbox"
        className="mt-1"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="text-sm font-semibold text-slate-700">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

/** 繰り返し項目の枠。追加・削除・並べ替えを共通化する。 */
export function Repeater({
  title,
  items,
  onAdd,
  addLabel,
  children,
  empty,
}: {
  title: string;
  items: { id: string }[];
  onAdd: () => void;
  addLabel: string;
  children: (id: string, index: number) => ReactNode;
  empty?: string;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-bold">{title}</h3>
        <button type="button" className="btn bg-blue-800 text-white text-sm" onClick={onAdd}>
          {addLabel}
        </button>
      </div>
      {items.length === 0 && empty && <p className="text-sm text-slate-500">{empty}</p>}
      {items.map((it, i) => (
        <div key={it.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3">
          {children(it.id, i)}
        </div>
      ))}
    </div>
  );
}

export function DangerButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" className="btn bg-red-700 text-white" onClick={onClick}>
      {children}
    </button>
  );
}

export function SmallButton({
  children,
  onClick,
  tone = "plain",
}: {
  children: ReactNode;
  onClick: () => void;
  tone?: "plain" | "danger";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-2.5 py-1 text-xs font-semibold border ${
        tone === "danger"
          ? "border-red-300 text-red-700 bg-white hover:bg-red-50"
          : "border-slate-300 text-slate-700 bg-white hover:bg-slate-100"
      }`}
    >
      {children}
    </button>
  );
}
