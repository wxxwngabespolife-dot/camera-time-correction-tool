import type { PriceProviderConfig } from "../domain/types";

export type QuoteResult =
  | { code: string; ok: true; price: number }
  | { code: string; ok: false; error: string };

export type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

export function buildUrl(template: string, code: string): string {
  return template.split("{code}").join(encodeURIComponent(code));
}

/**
 * "data.0.close" のようなドット区切りでJSONを掘る。
 * 数値キーは配列添字として扱う。
 */
export function pickPath(json: unknown, path: string): unknown {
  const segments = path.split(".").filter((s) => s.length > 0);
  let current: unknown = json;
  for (const segment of segments) {
    if (Array.isArray(current)) {
      const index = Number(segment);
      if (!Number.isInteger(index)) return undefined;
      current = current[index];
      continue;
    }
    if (typeof current === "object" && current !== null) {
      current = (current as Record<string, unknown>)[segment];
      continue;
    }
    return undefined;
  }
  return current;
}

/** "1,234.5" のような文字列も受ける。APIによって数値と文字列が混ざるため */
export function toPrice(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = Number(value.replace(/,/g, "").trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export async function fetchQuote(
  config: PriceProviderConfig,
  code: string,
  fetchImpl: FetchLike,
): Promise<QuoteResult> {
  if (!code) {
    return { code, ok: false, error: "銘柄コードが未入力です" };
  }
  if (!config.urlTemplate.includes("{code}")) {
    return { code, ok: false, error: "URLに {code} が含まれていません" };
  }

  let response;
  try {
    response = await fetchImpl(buildUrl(config.urlTemplate, code), { headers: config.headers });
  } catch (e) {
    // ブラウザからの直接呼び出しはCORSで落ちることが多く、原因が分かるようにしておく
    const detail = e instanceof Error ? e.message : String(e);
    return {
      code,
      ok: false,
      error: `通信に失敗しました（CORS制限の可能性があります）: ${detail}`,
    };
  }

  if (!response.ok) {
    return { code, ok: false, error: `APIがエラーを返しました (HTTP ${response.status})` };
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return { code, ok: false, error: "レスポンスがJSONではありません" };
  }

  const price = toPrice(pickPath(json, config.pricePath));
  if (price === null) {
    return { code, ok: false, error: `パス「${config.pricePath}」から価格を取り出せませんでした` };
  }
  return { code, ok: true, price };
}

export async function fetchQuotes(
  config: PriceProviderConfig,
  codes: string[],
  fetchImpl: FetchLike,
): Promise<QuoteResult[]> {
  const results: QuoteResult[] = [];
  // 無料APIはレート制限が厳しいものが多いので、並列にせず順番に叩く
  for (const code of codes) {
    results.push(await fetchQuote(config, code, fetchImpl));
  }
  return results;
}

/**
 * 動かすにはユーザー自身のAPIキーと、CORSを許可した配信元が必要。
 * どのサービスを使うかは利用規約を確認したうえで各自が決める前提なので、
 * 中身は空の雛形として置いておく。
 */
export function defaultProviders(): PriceProviderConfig[] {
  return [
    {
      id: "custom",
      label: "カスタム（URLとJSONパスを自分で設定）",
      urlTemplate: "",
      pricePath: "",
      headers: {},
    },
  ];
}
