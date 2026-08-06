// 資産クラスの内部キーはASCIIで固定する。
// エクスポートJSONにそのまま載るため、表示ラベルを変えても過去データが読めるようにするため。
export const assetKinds = ["cash", "jpStock", "fund", "dc"] as const;
export type AssetKind = (typeof assetKinds)[number];

export const assetKindLabels: Record<AssetKind, string> = {
  cash: "現金・預金",
  jpStock: "日本株",
  fund: "投資信託",
  dc: "iDeCo・企業型DC",
};

export type PriceSource = "manual" | "auto";

type HoldingBase = {
  id: string;
  name: string;
  institution: string;
  note: string;
  createdAt: string;
  updatedAt: string;
};

export type CashHolding = HoldingBase & {
  kind: "cash";
  amount: number;
};

export type JpStockHolding = HoldingBase & {
  kind: "jpStock";
  code: string;
  shares: number;
  avgCost: number;
  price: number;
  priceSource: PriceSource;
  priceAsOf: string;
};

export type FundHolding = HoldingBase & {
  kind: "fund";
  code: string;
  /** 保有口数 */
  units: number;
  /** 基準価額（1万口あたり）。日本の投信の慣行に合わせる */
  nav: number;
  /** 取得金額。口数×取得時基準価額の積み上げは分配金再投資でずれるため、金額を直接持つ */
  acquisitionCost: number;
  priceSource: PriceSource;
  priceAsOf: string;
};

export type DcHolding = HoldingBase & {
  kind: "dc";
  /** 運営管理機関の画面に出ている評価額 */
  valuation: number;
  /** 拠出金累計 */
  contributed: number;
};

export type Holding = CashHolding | JpStockHolding | FundHolding | DcHolding;

/** 一人分の資産一式。持ち主が唯一の編集者であり、これが衝突を防ぐ単位になる */
export type PortfolioDoc = {
  schemaVersion: 1;
  ownerId: string;
  ownerName: string;
  updatedAt: string;
  holdings: Holding[];
};

export type HistoryEntry = {
  /** YYYY-MM。月次で1件に丸める */
  month: string;
  recordedAt: string;
  total: number;
  byOwner: Record<string, number>;
  byKind: Record<AssetKind, number>;
};

/** 価格を外部から取ってくるときの接続設定。プロバイダを差し替えられるようにするための入れ物 */
export type PriceProviderConfig = {
  id: string;
  label: string;
  /** {code} を銘柄コードに置換して呼ぶ */
  urlTemplate: string;
  /** レスポンスJSONから価格を取り出すドット区切りパス。配列添字も可（例: data.0.close） */
  pricePath: string;
  headers: Record<string, string>;
};

export type AppState = {
  schemaVersion: 1;
  /** この端末の持ち主。ここだけが編集可能 */
  me: PortfolioDoc;
  /** 取り込んだ相手のデータ。ownerId をキーに丸ごと差し替える（部分マージしない） */
  partners: Record<string, PortfolioDoc>;
  history: HistoryEntry[];
  priceProviders: PriceProviderConfig[];
  activeProviderId: string | null;
};
