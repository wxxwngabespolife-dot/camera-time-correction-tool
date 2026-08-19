// 「強制捜査の必要性」報告書のデータモデルと、実務で用いる語彙・文例。
//
// 報告書は令状請求（逮捕状・捜索差押許可状・検証許可状・鑑定処分許可状）に添える疎明資料であり、
// 裁判官が令状発付の可否を判断できるだけの事実を摘示することが目的である。
// したがってモデルは「評価（おそれがある）」と「その基礎となる事実」を必ず別の欄として持つ。

import type { DateTimeInput } from "./wareki";

// ── 求める強制処分 ──────────────────────────────────────────────

export type MeasureKey =
  | "arrest"
  | "search"
  | "inspection"
  | "remoteAccess"
  | "nightExecution"
  | "extendedTerm"
  | "urine";

export type Measures = Record<MeasureKey, boolean>;

export const measureLabels: Record<MeasureKey, string> = {
  arrest: "逮捕",
  search: "捜索差押え",
  inspection: "検証",
  remoteAccess: "リモートアクセスによる差押え",
  nightExecution: "夜間執行",
  extendedTerm: "有効期間の延長（7日超）",
  urine: "強制採尿",
};

/** 各処分の根拠条文。画面と審査結果の双方で参照する。 */
export const measureBasis: Record<MeasureKey, string> = {
  arrest: "刑訴法第199条、刑訴規則第143条の3",
  search: "刑訴法第218条第1項、第219条第1項",
  inspection: "刑訴法第218条第1項",
  remoteAccess: "刑訴法第218条第2項、第219条第2項",
  nightExecution: "刑訴法第116条、第222条第3項",
  extendedTerm: "刑訴規則第300条",
  urine: "刑訴法第218条第1項、第225条（強制採尿令状）",
};

/** 報告書の柱書に入る処分名。求めた処分だけを並べる。 */
export const measurePhrase = (m: Measures): string => {
  const names: string[] = [];
  if (m.arrest) names.push("逮捕");
  if (m.search) names.push("捜索差押え");
  if (m.inspection) names.push("検証");
  if (m.urine) names.push("強制採尿");
  return names.join("、");
};

// ── 被疑者 ────────────────────────────────────────────────────

/** 逃亡のおそれを基礎づける事実。評価ではなく事実を選ばせる。 */
export const escapeFactors = [
  "住居不定",
  "単身・身軽",
  "定職なし",
  "同種前科前歴あり",
  "重罰が予想される",
  "否認又は黙秘",
  "逃走・所在不明の前歴",
  "国外渡航歴・渡航手段あり",
] as const;
export type EscapeFactor = (typeof escapeFactors)[number];

/** 罪証隠滅の対象。人的隠滅と物的隠滅を書き分けさせる。 */
export const concealTargets = [
  "共犯者との通謀",
  "被害者への働きかけ",
  "参考人への働きかけ",
  "物的証拠の隠匿・破棄",
  "電磁的記録の削除",
  "組織的な隠蔽体制",
  "口裏合わせの前歴",
] as const;
export type ConcealTarget = (typeof concealTargets)[number];

export type Suspect = {
  id: string;
  name: string;
  kana: string;
  honseki: string;
  jukyo: string;
  futyo: string; // 附票住所（住居不詳のときに人定を補う）
  shokugyo: string;
  soshiki: string; // 暴力団等の所属・地位
  birthDate: string;
  zenka: string; // 前科前歴
  denial: boolean; // 否認・黙秘
  escapeFactors: EscapeFactor[];
  escapeText: string;
  concealTargets: ConcealTarget[];
  concealText: string;
  inchi: string; // 引致すべき官公署その他の場所
  note: string;
};

// ── 関係者 ────────────────────────────────────────────────────

export const personRoles = [
  "被害者",
  "被疑者関係者",
  "被害関係者",
  "参考人",
] as const;
export type PersonRole = (typeof personRoles)[number];

export type Person = {
  id: string;
  role: PersonRole;
  name: string;
  kana: string;
  honseki: string;
  jukyo: string;
  shokugyo: string;
  birthDate: string;
  /** 秘匿措置（刑訴法第201条の2等）を採る場合、住居等を伏せて出力する。 */
  hidden: boolean;
  hiddenReason: string;
  note: string;
};

// ── 捜査経過・特定事実・疎明資料 ───────────────────────────────

export type ProgressItem = { id: string; heading: string; body: string };

/** 被疑事実の特定。何を、何によって特定したかを対にする。 */
export type FactFinding = { id: string; label: string; value: string; basis: string };

export type Evidence = { id: string; name: string };

// ── 捜索差押え・検証 ──────────────────────────────────────────

export const placeKinds = [
  "被疑者方居室",
  "被疑者の身体",
  "被疑者使用車両",
  "関係者方",
  "事業所・店舗",
  "暴力団事務所",
  "その他の場所",
] as const;
export type PlaceKind = (typeof placeKinds)[number];

export type SearchPlace = {
  id: string;
  kind: PlaceKind;
  address: string;
  label: string; // 「被疑者○○方居室」等の呼称
  /** 捜索差押えをすべき場所として請求するもの。 */
  forSearch: boolean;
  /** 検証をすべき場所として請求するもの。両方に立てる場所もある。 */
  forInspection: boolean;
  nightExecution: boolean;
  nightReason: string;
  /** 起臥寝食の用に供される場所か。夜間執行の審査で問われる。 */
  dwelling: boolean;
};

export type SeizureGroup = {
  id: string;
  placeLabel: string; // どの関係先の別紙か
  items: string[];
};

// ── 報告書本体 ────────────────────────────────────────────────

export type Report = {
  version: 1;
  // 書式ヘッダ
  docDate: string;
  addresseeOffice: string; // 別府警察署長
  addresseeTitle: string; // 司法警察員警視
  addresseeName: string;
  authorOffice: string;
  authorTitle: string;
  authorName: string;
  agency: string; // 各ページ下部の所属表記
  classification: string; // 「捜査関係専用」等の取扱区分
  title: string; // 標題
  // 事件
  /** 罪名データベースのキー。手入力の場合は空。 */
  crimeKey: string;
  crimeName: string; // 罪名（例: 恐喝）
  penalCode: string; // 罰条
  /** 未遂。被疑事実の結語と罰条（刑法第43条）に影響する。 */
  attempt: boolean;
  /** 告訴の受理。親告罪で審査対象となる。 */
  kokuso: boolean;
  /** 構成要件要素の入力値。キーは crimes.ts の Element.slot。 */
  factSlots: Record<string, string>;
  suspects: Suspect[];
  people: Person[];
  crimeFrom: DateTimeInput;
  crimeTo: DateTimeInput;
  crimeApprox: boolean;
  crimePlace: string;
  tansho: string; // 犯罪発覚の端緒
  summary: string; // 事案の概要
  progress: ProgressItem[];
  findings: FactFinding[];
  kyohan: string; // 共犯性の擬律
  tekiyou: string; // 適用罪名について
  // 強制捜査の必要性
  measures: Measures;
  evidences: Evidence[];
  kengiText: string; // 強制捜査の理由（嫌疑の相当性）
  places: SearchPlace[];
  seizures: SeizureGroup[];
  searchText: string; // 捜索差押えの必要性
  remoteScope: string; // 複写すべき記録媒体の範囲
  remoteText: string;
  inspectionText: string;
  urineText: string;
  termText: string; // 有効期間延長の事由
  hijitsu: string; // 被疑事実の要旨（別紙）
};

// ── 文例ライブラリ ────────────────────────────────────────────
// 実務書式で定着している言い回し。{{ }} は差し替え箇所。
// 文例はあくまで骨格であり、事案の事実に置き換えて使うことを前提とする。

export type Phrase = { label: string; basis: string; text: string };

export const phrases: Record<string, Phrase[]> = {
  kengi: [
    {
      label: "嫌疑の相当性（標準）",
      basis: "刑訴法第199条第1項「罪を犯したことを疑うに足りる相当な理由」",
      text: "本件は、被害届、被害者の供述調書、参考人の供述調書、各種裏付捜査報告書等から、被疑者らによる犯行嫌疑は相当である。",
    },
    {
      label: "嫌疑の相当性（客観証拠中心）",
      basis: "刑訴法第199条第1項",
      text: "本件は、防犯カメラ映像の解析結果、通信履歴の解析結果及び各種裏付捜査結果により、被疑者が本件犯行に及んだ事実が客観的に裏付けられており、被疑者が罪を犯したことを疑うに足りる相当な理由が認められる。",
    },
  ],
  escape: [
    {
      label: "逃亡のおそれ（前科・身軽）",
      basis: "刑訴規則第143条の3",
      text: "被疑者は、{{前科前歴}}の前科前歴を有し、定まった住居を持たず単身身軽な者であって、本件捜査が自己の身辺に及んだことを察知すれば、重罰を恐れて逃亡するおそれが認められる。",
    },
    {
      label: "逃亡のおそれ（組織的背景）",
      basis: "刑訴規則第143条の3",
      text: "被疑者は、{{所属組織}}であり、組織的な庇護の下に所在を隠匿することが容易な立場にあることから、本件捜査の進展を察知すれば重罰を恐れて逃亡するおそれが高度に認められる。",
    },
    {
      label: "逃亡のおそれ（否認）",
      basis: "刑訴規則第143条の3",
      text: "被疑者は、本件について{{否認内容}}と述べて犯意を否認しており、任意の出頭を継続して確保することは期し難く、逃亡するおそれが認められる。",
    },
  ],
  conceal: [
    {
      label: "罪証隠滅（共犯者との通謀）",
      basis: "刑訴規則第143条の3",
      text: "被疑者は、共犯者と通謀の上、供述の口裏合わせを行い、又は関係証拠品を隠匿、破棄するなど、罪証隠滅を図るおそれが高度に認められる。",
    },
    {
      label: "罪証隠滅（被害者・参考人への働きかけ）",
      basis: "刑訴規則第143条の3",
      text: "被疑者は、{{被害者との関係}}であって、組織関係者らと通謀の上、被害者に圧力をかけて被害届の取下げを迫るなど、罪証隠滅を図るおそれが高度に認められる。",
    },
    {
      label: "罪証隠滅（電磁的記録の消去）",
      basis: "刑訴規則第143条の3",
      text: "本件の重要な証拠は、被疑者が使用する携帯電話機内の通信履歴等の電磁的記録であるところ、これらは被疑者の操作により短時間で消去し得るものであることから、罪証隠滅を図るおそれが高度に認められる。",
    },
  ],
  arrestConclusion: [
    {
      label: "逮捕の必要性（結語）",
      basis: "刑訴規則第143条の3",
      text: "よって、任意捜査によっては本件の真相を解明することが困難であり、任意捜査により難く、被疑者の身柄を拘束した上で取調べ等を行う必要がある。",
    },
  ],
  search: [
    {
      label: "捜索差押えの必要性（標準）",
      basis: "刑訴法第218条第1項",
      text: "本件を立証し、その全容を解明するためには、本件犯行を裏付ける犯行当時の被疑者らの衣類や携帯電話機等の本件関係証拠品の押収が不可欠であることから、本件証拠品が存置している蓋然性が高度に認められる被疑者らの関係場所に対する捜索差押えを実施する必要性がある。",
    },
    {
      label: "捜索差押えの必要性（存在の蓋然性を具体的に示す型）",
      basis: "刑訴法第218条第1項",
      text: "被疑者は、{{根拠となる捜査結果}}から、{{場所}}を生活の本拠として使用していると認められるところ、{{目的物}}は日常的に携行又は保管される性質の物であって、同所に存置されている蓋然性が高度に認められることから、同所に対する捜索差押えを実施する必要性がある。",
    },
  ],
  remote: [
    {
      label: "刑訴法第218条第2項による差押えの必要性（標準）",
      basis: "刑訴法第218条第2項、第219条第2項",
      text: "昨今のインターネット環境を鑑みると、スマートフォンやパーソナルコンピュータ等を利用して、離れた場所に設置されたサーバに電磁的記録を保存することは極めて容易な環境であり、パーソナルコンピュータ等からインターネットにより接続可能なメールサーバ、ウェブサーバ、リモートストレージサービスのサーバの記憶領域のみに関連する証拠や情報が記録されている可能性が高い。\n従って、差し押さえるべきパーソナルコンピュータやスマートフォン等の端末からインターネットを通じて接続可能なメールサーバ、ウェブサーバ、リモートストレージサービスのサーバの記憶領域のうち、使用者のアカウントによりアクセス可能な領域に存在するデータをリモートアクセスにより当該パーソナルコンピュータ又は他の記憶媒体に複写した上で差し押さえる必要がある。",
    },
  ],
  remoteScope: [
    {
      label: "複写すべき範囲（標準）",
      basis: "刑訴法第219条第2項",
      text: "差し押さえるべき電子計算機に電気通信回線で接続している記録媒体であって、当該電子計算機で作成若しくは変更をした電磁的記録又は当該電子計算機で変更若しくは消去をすることができることとされている電磁的記録を保管するために使用されていると認めるに足りる状況にあるもののうち、当該電子計算機の使用者のアカウントによりアクセスすることができるメールサーバ、ウェブサーバ及びオンラインストレージサービスのサーバの記憶領域",
    },
  ],
  inspection: [
    {
      label: "検証の必要性（暴力団事務所）",
      basis: "刑訴法第218条第1項",
      text: "検証場所である暴力団事務所については、被疑者と暴力団組織との関連性等を疎明するため、事務所内に掲示された名札や組指針等の掲示物等の写真撮影を実施する必要性を認める。",
    },
    {
      label: "検証の必要性（犯行現場）",
      basis: "刑訴法第218条第1項",
      text: "検証場所である{{場所}}については、{{疎明したい事項}}を明らかにするため、現場の位置関係、構造及び状況を実測し、写真撮影を実施する必要性を認める。",
    },
  ],
  night: [
    {
      label: "夜間執行の必要性（標準）",
      basis: "刑訴法第116条第1項、第222条第3項",
      text: "本件捜索、検証については、その実効を期すため、関係者を立ち会わせた上で捜索を実施する必要があるが、関係者の行動形態が特定できないため、その着手が日の出前、日没後に及ぶ可能性があることから、関係者の起臥寝食の場所等は、私生活の平穏保護の観点から夜間執行の許可を得たい。",
    },
    {
      label: "夜間執行の必要性（店舗・営業所）",
      basis: "刑訴法第116条第1項、第222条第3項",
      text: "{{店舗名}}については、公開時間内に捜索に着手できない可能性があるため、夜間執行の許可を得たい。なお、同所は現実に起臥寝食の用に供されている場合を考慮して、併せて夜間執行の許可を得たい。",
    },
  ],
  urine: [
    {
      label: "強制採尿の必要性（標準）",
      basis: "最決昭和55年10月23日、刑訴法第218条第1項",
      text: "被疑者に対しては、再三にわたり任意の尿の提出を求めたが、被疑者はこれを拒否し続けており、任意提出を得る見込みがない。他方、覚醒剤成分は時間の経過とともに体外に排出されるものであり、被疑事実を立証するためには被疑者の尿の採取が不可欠であって、その必要性、緊急性が認められ、医師をして医学的に相当と認められる方法により行わせる限度において、強制採尿を実施する必要がある。",
    },
  ],
  term: [
    {
      label: "有効期間延長（標準）",
      basis: "刑訴規則第300条",
      text: "本件は、捜索すべき場所が複数にわたり、被疑者らの行動確認を継続した上で同時期に着手する必要があるところ、関係者の行動形態が特定できず7日以内に執行できないおそれがあることから、有効期間を{{日数}}日とされたい。",
    },
  ],
};

// ── 差し押さえるべき物のカタログ ──────────────────────────────
// 罪種ごとの定型。包括的な記載は特定性を欠くため、物の類型ごとに書き分ける。

export const seizureCatalog: Record<string, string[]> = {
  共通: [
    "本件犯行当時被疑者が着用していた衣類、履物及び装身具",
    "被疑者が使用する携帯電話機、スマートフォン及びこれらの付属品",
    "被疑者が使用するパーソナルコンピュータ及び記録媒体",
    "被疑者名義又は被疑者が使用する預貯金通帳、キャッシュカード及び取引明細書",
    "被疑者の身分を証する物",
    "本件に関するメモ、手帳、日記及び書簡",
  ],
  "恐喝・暴力事犯": [
    "本件に関する金銭の授受を記載したメモ、帳簿類",
    "喝取した現金及びその換価物",
    "被害者及び関係者の連絡先を記載した物",
    "犯行に使用した凶器又は威嚇に用いた物",
  ],
  暴力団関係: [
    "暴力団の組織、構成員及び上下関係を明らかにする資料",
    "代紋、組織名等が表示された物品",
    "名刺、名簿及び連絡網",
    "上納金、義理事等に関する帳簿及びメモ",
  ],
  窃盗: [
    "本件被害品及びその換価物",
    "本件犯行に使用した工具類",
    "質入れ、売却に関する伝票、領収書類",
    "犯行に使用した車両の鍵及び車検証",
  ],
  "詐欺・特殊詐欺": [
    "被害者名簿、架電先名簿及びこれに類する資料",
    "だまし文句を記載したマニュアル類",
    "他人名義の携帯電話機及びSIMカード",
    "他人名義の預貯金通帳、キャッシュカード及び印鑑",
    "現金の送付、引出しに関する伝票及び記録",
  ],
  薬物事犯: [
    "覚醒剤、大麻その他の規制薬物及びその粉末が付着した物",
    "注射器、注射針、パイプその他の使用器具",
    "薬物の小分けに使用するチャック付きポリ袋、秤",
    "薬物の取引に関するメモ、帳簿類",
  ],
  性犯罪: [
    "本件犯行当時被疑者が着用していた衣類及び下着",
    "被害状況を撮影した画像、動画及びこれを保存した記録媒体",
    "犯行に使用した寝具類",
  ],
  放火: [
    "本件犯行に使用したライター、マッチその他の点火器具",
    "本件犯行に使用した油類及びその容器",
    "本件犯行当時被疑者が着用していた衣類及び履物",
  ],
};

// ── ファクトリ ────────────────────────────────────────────────

const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

export const blankSuspect = (): Suspect => ({
  id: uid(),
  name: "",
  kana: "",
  honseki: "",
  jukyo: "",
  futyo: "",
  shokugyo: "",
  soshiki: "",
  birthDate: "",
  zenka: "",
  denial: false,
  escapeFactors: [],
  escapeText: "",
  concealTargets: [],
  concealText: "",
  inchi: "",
  note: "",
});

export const blankPerson = (role: PersonRole = "被害者"): Person => ({
  id: uid(),
  role,
  name: "",
  kana: "",
  honseki: "",
  jukyo: "",
  shokugyo: "",
  birthDate: "",
  hidden: false,
  hiddenReason: "",
  note: "",
});

export const blankPlace = (): SearchPlace => ({
  id: uid(),
  kind: "被疑者方居室",
  address: "",
  label: "",
  forSearch: true,
  forInspection: false,
  nightExecution: false,
  nightReason: "",
  dwelling: true,
});

export const blankProgress = (): ProgressItem => ({ id: uid(), heading: "", body: "" });
export const blankFinding = (): FactFinding => ({ id: uid(), label: "", value: "", basis: "" });
export const blankEvidence = (): Evidence => ({ id: uid(), name: "" });
export const blankSeizure = (): SeizureGroup => ({ id: uid(), placeLabel: "", items: [] });

export const blankReport = (today: string): Report => ({
  version: 1,
  docDate: today,
  addresseeOffice: "",
  addresseeTitle: "司法警察員警視",
  addresseeName: "",
  authorOffice: "",
  authorTitle: "司法警察員警部補",
  authorName: "",
  agency: "",
  classification: "捜査関係専用",
  title: "捜査報告書",
  crimeKey: "",
  crimeName: "",
  penalCode: "",
  attempt: false,
  kokuso: false,
  factSlots: {},
  suspects: [blankSuspect()],
  people: [],
  crimeFrom: { date: "", time: "" },
  crimeTo: { date: "", time: "" },
  crimeApprox: true,
  crimePlace: "",
  tansho: "",
  summary: "",
  progress: [],
  findings: [],
  kyohan: "",
  tekiyou: "",
  measures: {
    arrest: true,
    search: false,
    inspection: false,
    remoteAccess: false,
    nightExecution: false,
    extendedTerm: false,
    urine: false,
  },
  evidences: [],
  kengiText: "",
  places: [],
  seizures: [],
  searchText: "",
  remoteScope: "",
  remoteText: "",
  inspectionText: "",
  urineText: "",
  termText: "",
  hijitsu: "",
});

/** 被疑者の呼称。「被疑者穐吉達也外2名」のように柱書で使う。 */
export const suspectsPhrase = (suspects: Suspect[]): string => {
  const named = suspects.filter((s) => s.name.trim());
  if (named.length === 0) return "被疑者";
  if (named.length === 1) return `被疑者${named[0].name}`;
  return `被疑者${named[0].name}外${named.length - 1}名`;
};
