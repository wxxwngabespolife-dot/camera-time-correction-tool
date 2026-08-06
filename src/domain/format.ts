const yenFormatter = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 0 });

export function yen(value: number): string {
  return `${yenFormatter.format(Math.round(value))}円`;
}

export function signedYen(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${yenFormatter.format(rounded)}円`;
}

export function percent(ratio: number, digits = 1): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function signedPercent(ratio: number, digits = 1): string {
  const sign = ratio > 0 ? "+" : "";
  return `${sign}${(ratio * 100).toFixed(digits)}%`;
}

export function monthOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function today(date: Date): string {
  return `${monthOf(date)}-${String(date.getDate()).padStart(2, "0")}`;
}
