// 罪名・罰条・法定刑のデータベースと、罪名ごとの構成要件要素・犯罪事実の定型文。
//
// ここに収録した法定刑は、公訴時効期間、緊急逮捕の可否（刑訴法第210条）、
// 逮捕状発付の制限（刑訴法第199条第1項但書）の判定に用いる。
//
// 【重要】本データベースは起案を早めるための便宜的な収録であり、法令の正文ではない。
// 罰条と法定刑は必ず六法で確認すること。画面上も自動入力は編集可能な初期値として扱い、
// 上書きを妨げない。刑法の拘禁刑一本化（令和7年6月1日施行）後の表記で収録している。

export const PENALTY_REFERENCE_DATE = "令和8年4月1日現在";

/** 公訴時効・緊急逮捕の判定に使う法定刑の重さ。選択刑があるときは最も重いものを採る。 */
export type Severity =
  | { kind: "死刑" }
  | { kind: "無期" }
  | { kind: "有期"; maxYears: number } // 長期
  | { kind: "罰金"; maxManYen: number }
  | { kind: "拘留科料" };

/** 犯罪事実に書き込む構成要件要素。slot が定型文の差込み名に対応する。 */
export type Element = {
  slot: string;
  label: string;
  hint: string;
  /** 空欄なら疎明審査で必須指摘とする。 */
  required: boolean;
};

export type Crime = {
  key: string;
  name: string;
  article: string;
  penaltyText: string;
  severity: Severity;
  /** 人を死亡させた罪か。公訴時効の条項（刑訴法第250条第1項／第2項）が分かれる。 */
  fatal: boolean;
  /** 親告罪。告訴がなければ公訴を提起できない。 */
  shinkoku?: string;
  /** 刑訴法第250条第3項による時効期間の加算年数（性犯罪）。 */
  sexExtensionYears?: number;
  /** 差押目的物カタログの既定カテゴリ。 */
  seizureCategory?: string;
  elements: Element[];
  /** 犯罪事実の定型文。{日時}{場所}{被害者}{共謀}は報告書の入力から自動で埋まる。 */
  factTemplate: string;
  note?: string;
};

const el = (slot: string, label: string, hint: string, required = true): Element => ({
  slot,
  label,
  hint,
  required,
});

// 多くの罪に共通する導入部。共犯があるときだけ「被疑者両名は、共謀の上、」となる。
const HEAD = "被疑者は、{共謀}";

export const crimes: Crime[] = [
  {
    key: "assault",
    name: "暴行",
    article: "刑法第208条",
    penaltyText: "2年以下の拘禁刑若しくは30万円以下の罰金又は拘留若しくは科料",
    severity: { kind: "有期", maxYears: 2 },
    fatal: false,
    seizureCategory: "恐喝・暴力事犯",
    elements: [el("暴行の態様", "暴行の態様", "「その左肩を自己の右肩でぶつける」等、動作を具体的に")],
    factTemplate: `${HEAD}{日時}、{場所}において、{被害者}に対し、{暴行の態様}の暴行を加えたものである。`,
  },
  {
    key: "injury",
    name: "傷害",
    article: "刑法第204条",
    penaltyText: "15年以下の拘禁刑又は50万円以下の罰金",
    severity: { kind: "有期", maxYears: 15 },
    fatal: false,
    seizureCategory: "恐喝・暴力事犯",
    elements: [
      el("暴行の態様", "暴行の態様", "「その顔面を手拳で数回殴打する」等"),
      el("傷害の内容", "傷害の内容", "診断書の傷病名をそのまま。「顔面打撲」等"),
      el("加療期間", "加療期間", "「約2週間」等。診断書と一致させること"),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{被害者}に対し、{暴行の態様}の暴行を加え、よって、同人に加療{加療期間}を要する{傷害の内容}の傷害を負わせたものである。`,
  },
  {
    key: "injuryDeath",
    name: "傷害致死",
    article: "刑法第205条",
    penaltyText: "3年以上の有期拘禁刑",
    severity: { kind: "有期", maxYears: 20 },
    fatal: true,
    seizureCategory: "恐喝・暴力事犯",
    elements: [
      el("暴行の態様", "暴行の態様", "致死との因果関係が読み取れる程度に具体的に"),
      el("死因", "死因", "司法解剖・死体検案の結果に一致させる"),
      el("死亡日時場所", "死亡の日時・場所", "「同日午後○時○分頃、○○病院において」"),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{被害者}に対し、{暴行の態様}の暴行を加え、よって、{死亡日時場所}、同人を{死因}により死亡させたものである。`,
  },
  {
    key: "murder",
    name: "殺人",
    article: "刑法第199条",
    penaltyText: "死刑又は無期若しくは5年以上の拘禁刑",
    severity: { kind: "死刑" },
    fatal: true,
    seizureCategory: "恐喝・暴力事犯",
    elements: [
      el("殺意の内容", "殺意", "「殺害しようと決意し」等、故意の内容"),
      el("実行行為", "実行行為", "凶器と部位を特定する"),
      el("死因", "死因", "司法解剖・死体検案の結果に一致させる"),
      el("死亡日時場所", "死亡の日時・場所", "「同日午後○時○分頃、○○病院において」"),
    ],
    factTemplate: `${HEAD}{被害者}を{殺意の内容}、{日時}、{場所}において、同人に対し、{実行行為}、よって、{死亡日時場所}、同人を{死因}により死亡させて殺害したものである。`,
    note: "人を死亡させた罪であって死刑に当たるため、公訴時効の適用がない（刑訴法第250条第1項柱書）。",
  },
  {
    key: "intimidation",
    name: "脅迫",
    article: "刑法第222条第1項",
    penaltyText: "2年以下の拘禁刑又は30万円以下の罰金",
    severity: { kind: "有期", maxYears: 2 },
    fatal: false,
    seizureCategory: "恐喝・暴力事犯",
    elements: [
      el("脅迫文言", "脅迫の文言", "録音・メッセージがあれば原文のまま引用する"),
      el("害悪の対象", "告知した害悪", "「生命、身体」等。刑法第222条の列挙に対応させる"),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{被害者}に対し、{脅迫文言}などと申し向け、同人の{害悪の対象}に危害を加える旨告知して脅迫したものである。`,
  },
  {
    key: "extortion",
    name: "恐喝",
    article: "刑法第249条第1項",
    penaltyText: "10年以下の拘禁刑",
    severity: { kind: "有期", maxYears: 10 },
    fatal: false,
    seizureCategory: "恐喝・暴力事犯",
    elements: [
      el("脅迫文言", "脅迫の文言", "録音があれば原文のまま引用する"),
      el("財物", "喝取した財物", "「現金40万円」等"),
      el("交付の日時場所", "交付の日時・場所", "脅迫と場所が同じなら「同日同所において」", false),
    ],
    factTemplate: `${HEAD}{被害者}から金員を喝取しようと企て、{日時}、{場所}において、同人に対し、{脅迫文言}などと語気鋭く申し向けて脅迫し、同人をして、その要求に応じなければ自己の身体等にいかなる危害を加えられるかもしれないと畏怖させ、よって、{交付の日時場所}、同人から{財物}の交付を受けてこれを喝取したものである。`,
  },
  {
    key: "coercion",
    name: "強要",
    article: "刑法第223条第1項",
    penaltyText: "3年以下の拘禁刑",
    severity: { kind: "有期", maxYears: 3 },
    fatal: false,
    seizureCategory: "恐喝・暴力事犯",
    elements: [
      el("脅迫暴行の態様", "脅迫又は暴行の態様", "文言又は動作を具体的に"),
      el("義務なき行為", "行わせた行為", "「土下座をさせる」等。義務のない行為であることが分かるように"),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{被害者}に対し、{脅迫暴行の態様}、同人をして、義務のないことである{義務なき行為}を行わせたものである。`,
  },
  {
    key: "theft",
    name: "窃盗",
    article: "刑法第235条",
    penaltyText: "10年以下の拘禁刑又は50万円以下の罰金",
    severity: { kind: "有期", maxYears: 10 },
    fatal: false,
    seizureCategory: "窃盗",
    elements: [
      el("被害品", "窃取した物", "品名・数量。「現金○円在中の財布1個」等"),
      el("被害額", "時価", "「時価約○円相当」。不明なら被害品のみ記載", false),
      el("管理者", "占有者", "「○○管理に係る」。被害者と同じなら空欄で可", false),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{管理者}{被害品}{被害額}を窃取したものである。`,
  },
  {
    key: "robbery",
    name: "強盗",
    article: "刑法第236条第1項",
    penaltyText: "5年以上の有期拘禁刑",
    severity: { kind: "有期", maxYears: 20 },
    fatal: false,
    seizureCategory: "窃盗",
    elements: [
      el("暴行脅迫の態様", "暴行又は脅迫の態様", "反抗を抑圧するに足りる程度であることが読み取れるように"),
      el("被害品", "強取した物", "品名・数量・時価"),
    ],
    factTemplate: `${HEAD}{被害者}から金品を強取しようと企て、{日時}、{場所}において、同人に対し、{暴行脅迫の態様}、その反抗を抑圧した上、同人から{被害品}を強取したものである。`,
  },
  {
    key: "robberyInjury",
    name: "強盗致傷",
    article: "刑法第240条前段",
    penaltyText: "無期又は6年以上の拘禁刑",
    severity: { kind: "無期" },
    fatal: false,
    seizureCategory: "窃盗",
    elements: [
      el("暴行脅迫の態様", "暴行又は脅迫の態様", "反抗抑圧に足りる程度であることが読み取れるように"),
      el("被害品", "強取した物", "品名・数量・時価", false),
      el("傷害の内容", "傷害の内容", "診断書の傷病名"),
      el("加療期間", "加療期間", "「約2週間」等"),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{被害者}に対し、{暴行脅迫の態様}、その反抗を抑圧した上、同人から{被害品}を強取し、その際、前記暴行により、同人に加療{加療期間}を要する{傷害の内容}の傷害を負わせたものである。`,
  },
  {
    key: "postRobbery",
    name: "事後強盗",
    article: "刑法第238条、第236条第1項",
    penaltyText: "5年以上の有期拘禁刑（強盗として論ずる）",
    severity: { kind: "有期", maxYears: 20 },
    fatal: false,
    seizureCategory: "窃盗",
    elements: [
      el("窃盗の内容", "先行する窃盗", "「○○を窃取し」"),
      el("目的", "暴行・脅迫の目的", "財物の取還を拒ぎ、逮捕を免れ、又は罪跡を隠滅するため、のいずれか"),
      el("暴行脅迫の態様", "暴行又は脅迫の態様", "反抗抑圧に足りる程度であることが読み取れるように"),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{窃盗の内容}、その際、{目的}、{被害者}に対し、{暴行脅迫の態様}の暴行を加えたものである。`,
  },
  {
    key: "fraud",
    name: "詐欺",
    article: "刑法第246条第1項",
    penaltyText: "10年以下の拘禁刑",
    severity: { kind: "有期", maxYears: 10 },
    fatal: false,
    seizureCategory: "詐欺・特殊詐欺",
    elements: [
      el("真実", "真実の状態", "「被疑者に返済の意思も能力もなかった」等。欺罔の前提"),
      el("欺罔文言", "欺く文言・行為", "実際に述べた内容を引用する"),
      el("財物", "交付を受けた物", "「現金○円」等"),
      el("交付の日時場所", "交付の日時・場所", "欺罔と異なる場合は必ず記載", false),
    ],
    factTemplate: `${HEAD}{被害者}から金員をだまし取ろうと企て、{日時}、{場所}において、同人に対し、真実は{真実}であるのに、これを秘し、{欺罔文言}などと申し向けて同人を欺き、同人をしてその旨誤信させ、よって、{交付の日時場所}、同人から{財物}の交付を受けてこれをだまし取ったものである。`,
  },
  {
    key: "computerFraud",
    name: "電子計算機使用詐欺",
    article: "刑法第246条の2",
    penaltyText: "10年以下の拘禁刑",
    severity: { kind: "有期", maxYears: 10 },
    fatal: false,
    seizureCategory: "詐欺・特殊詐欺",
    elements: [
      el("電子計算機", "対象の電子計算機", "「○○銀行の設置する電子計算機」等"),
      el("虚偽情報", "与えた虚偽の情報・不正な指令", "入力内容を具体的に"),
      el("財産上の利益", "得た財産上の利益", "「○円相当の預金債権」等"),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{電子計算機}に対し、{虚偽情報}を与えて財産権の得喪、変更に係る不実の電磁的記録を作り、よって、{財産上の利益}を得たものである。`,
  },
  {
    key: "embezzlementBusiness",
    name: "業務上横領",
    article: "刑法第253条",
    penaltyText: "10年以下の拘禁刑",
    severity: { kind: "有期", maxYears: 10 },
    fatal: false,
    seizureCategory: "詐欺・特殊詐欺",
    elements: [
      el("業務の内容", "業務の内容", "占有が業務に基づくことが分かるように"),
      el("占有の内容", "占有していた物", "「集金した現金○円」等"),
      el("横領の態様", "横領行為", "「自己の用途に費消する」等、不法領得の意思の発現"),
    ],
    factTemplate: `被疑者は、{業務の内容}に従事していたものであるが、{共謀}{日時}、{場所}において、業務上預り保管中の{占有の内容}を{横領の態様}して横領したものである。`,
  },
  {
    key: "trespass",
    name: "住居侵入",
    article: "刑法第130条前段",
    penaltyText: "3年以下の拘禁刑又は10万円以下の罰金",
    severity: { kind: "有期", maxYears: 3 },
    fatal: false,
    elements: [
      el("侵入先", "侵入先", "「○○方居宅」等。住居・邸宅・建造物の別が分かるように"),
      el("侵入方法", "侵入の方法", "「無施錠の玄関から」等", false),
    ],
    factTemplate: `${HEAD}{日時}、{場所}の{被害者}方において、正当な理由がないのに、{侵入方法}{侵入先}に侵入したものである。`,
  },
  {
    key: "damage",
    name: "器物損壊",
    article: "刑法第261条",
    penaltyText: "3年以下の拘禁刑又は30万円以下の罰金若しくは科料",
    severity: { kind: "有期", maxYears: 3 },
    fatal: false,
    shinkoku: "刑法第264条により親告罪。告訴がなければ公訴を提起できない。",
    elements: [
      el("損壊した物", "損壊した物", "「普通乗用自動車1台」等"),
      el("損壊の態様", "損壊の態様", "「その左前部を足で蹴る」等"),
      el("被害額", "損害額", "「損害額約○円相当」", false),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{被害者}所有の{損壊した物}を{損壊の態様}して損壊し、{被害額}の損害を与えたものである。`,
  },
  {
    key: "obstruction",
    name: "公務執行妨害",
    article: "刑法第95条第1項",
    penaltyText: "3年以下の拘禁刑又は50万円以下の罰金",
    severity: { kind: "有期", maxYears: 3 },
    fatal: false,
    elements: [
      el("職務の内容", "執行中の職務", "「交通の取締りに関する職務」等"),
      el("所属官職", "被害者の所属・官職", "「○○警察署地域課勤務の巡査部長」"),
      el("暴行の態様", "暴行又は脅迫の態様", "職務執行に向けられたものであることが分かるように"),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{所属官職}である{被害者}が{職務の内容}を執行中、同人に対し、{暴行の態様}の暴行を加え、もって公務員の職務の執行を妨害したものである。`,
  },
  {
    key: "confinement",
    name: "監禁",
    article: "刑法第220条",
    penaltyText: "3月以上7年以下の拘禁刑",
    severity: { kind: "有期", maxYears: 7 },
    fatal: false,
    elements: [
      el("監禁の方法", "監禁の方法", "脱出を著しく困難にした状況を具体的に"),
      el("監禁時間", "監禁した時間", "「約3時間にわたり」等", false),
    ],
    factTemplate: `${HEAD}{日時}から{監禁時間}、{場所}において、{被害者}を{監禁の方法}、同所から脱出することを不可能にして不法に監禁したものである。`,
  },
  {
    key: "confinementDeath",
    name: "監禁致死",
    article: "刑法第221条、第220条",
    penaltyText: "3年以上の有期拘禁刑（傷害の罪と比較して重い刑）",
    severity: { kind: "有期", maxYears: 20 },
    fatal: true,
    elements: [
      el("監禁の方法", "監禁の方法", "脱出を著しく困難にした状況を具体的に"),
      el("死因", "死因", "監禁との因果関係が読み取れるように"),
      el("死亡日時場所", "死亡の日時・場所", "「同日午後○時○分頃、○○病院において」"),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{被害者}を{監禁の方法}、不法に監禁し、よって、{死亡日時場所}、同人を{死因}により死亡させたものである。`,
  },
  {
    key: "arson",
    name: "現住建造物等放火",
    article: "刑法第108条",
    penaltyText: "死刑又は無期若しくは5年以上の拘禁刑",
    severity: { kind: "死刑" },
    fatal: false,
    seizureCategory: "放火",
    elements: [
      el("目的物", "焼損の目的物", "「現に人が住居に使用し、かつ、現に人がいる木造平屋建家屋」"),
      el("点火の方法", "点火の方法", "使用した点火器具・媒介物を特定する"),
      el("焼損の程度", "焼損の程度", "「同家屋約○平方メートルを焼損」"),
      el("現住性", "現住性・現在性", "居住者又は在室者を特定する"),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{現住性}{目的物}に、{点火の方法}して火を放ち、よって、{焼損の程度}させたものである。`,
    note: "人を死亡させた罪ではないため、公訴時効は刑訴法第250条第2項第1号（25年）による。",
  },
  {
    key: "indecency",
    name: "不同意わいせつ",
    article: "刑法第176条第1項",
    penaltyText: "6月以上10年以下の拘禁刑",
    severity: { kind: "有期", maxYears: 10 },
    fatal: false,
    sexExtensionYears: 5,
    seizureCategory: "性犯罪",
    elements: [
      el("同意困難事由", "同意困難事由", "刑法第176条第1項各号のいずれに当たるかを特定する"),
      el("行為", "わいせつな行為", "行為態様を特定する"),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{被害者}に対し、{同意困難事由}により、同人が同意しない意思を形成し、表明し若しくは全うすることが困難な状態にさせ、又はその状態にあることに乗じて、{行為}のわいせつな行為をしたものである。`,
    note: "公訴時効は刑訴法第250条第3項により5年加算される。被害者が18歳未満の間に犯された場合は同条第4項による加算も検討すること。",
  },
  {
    key: "sexualAssault",
    name: "不同意性交等",
    article: "刑法第177条第1項",
    penaltyText: "5年以上の有期拘禁刑",
    severity: { kind: "有期", maxYears: 20 },
    fatal: false,
    sexExtensionYears: 5,
    seizureCategory: "性犯罪",
    elements: [
      el("同意困難事由", "同意困難事由", "刑法第176条第1項各号のいずれに当たるかを特定する"),
      el("行為", "性交等の態様", "性交、肛門性交、口腔性交又は膣若しくは肛門に身体の一部等を挿入する行為の別"),
    ],
    factTemplate: `${HEAD}{日時}、{場所}において、{被害者}に対し、{同意困難事由}により、同人が同意しない意思を形成し、表明し若しくは全うすることが困難な状態にさせ、又はその状態にあることに乗じて、{行為}をしたものである。`,
    note: "公訴時効は刑訴法第250条第3項により5年加算される。被害者が18歳未満の間に犯された場合は同条第4項による加算も検討すること。",
  },
  {
    key: "stimulantUse",
    name: "覚醒剤取締法違反（使用）",
    article: "覚醒剤取締法第41条の3第1項第1号、第19条",
    penaltyText: "10年以下の拘禁刑",
    severity: { kind: "有期", maxYears: 10 },
    fatal: false,
    seizureCategory: "薬物事犯",
    elements: [
      el("薬物", "覚醒剤の種別", "「フェニルメチルアミノプロパン」等"),
      el("使用方法", "使用の方法", "「水に溶かして自己の身体に注射」等"),
      el("使用時期", "使用の時期", "尿の鑑定結果から遡及できる幅で記載する。「○月○日頃から○月○日頃までの間」"),
    ],
    factTemplate: `被疑者は、法定の除外事由がないのに、{使用時期}、{場所}において、覚醒剤である{薬物}を{使用方法}して使用したものである。`,
    note: "使用時期は尿の鑑定結果に基づく幅のある記載になることが多い。犯罪日時の欄も同じ幅で入力すること。",
  },
  {
    key: "stimulantPossession",
    name: "覚醒剤取締法違反（所持）",
    article: "覚醒剤取締法第41条の2第1項、第14条第1項",
    penaltyText: "10年以下の拘禁刑",
    severity: { kind: "有期", maxYears: 10 },
    fatal: false,
    seizureCategory: "薬物事犯",
    elements: [
      el("薬物", "覚醒剤の種別", "「フェニルメチルアミノプロパン」等"),
      el("数量", "数量", "「約0.１グラム」等。鑑定結果と一致させる"),
      el("所持の態様", "所持の態様", "「ズボン右前ポケット内に在中させて」等"),
    ],
    factTemplate: `被疑者は、法定の除外事由がないのに、{日時}、{場所}において、覚醒剤である{薬物}約{数量}を{所持の態様}所持したものである。`,
  },
];

export const crimeByKey = (key: string): Crime | undefined => crimes.find((c) => c.key === key);

/** 緊急逮捕ができる罪か（刑訴法第210条第1項「死刑又は無期若しくは長期3年以上の拘禁刑に当たる罪」）。 */
export const allowsEmergencyArrest = (s: Severity): boolean => {
  switch (s.kind) {
    case "死刑":
    case "無期":
      return true;
    case "有期":
      return s.maxYears >= 3;
    default:
      return false;
  }
};

/**
 * 刑訴法第199条第1項但書の対象か。
 * 30万円以下の罰金、拘留又は科料に当たる罪は、住居不定又は出頭に応じないおそれがある場合に限り
 * 逮捕状を発することができる。拘禁刑の選択刑があるものは対象外。
 */
export const isMinorOffence = (s: Severity): boolean =>
  s.kind === "拘留科料" || (s.kind === "罰金" && s.maxManYen <= 30);

/** 「10年以下の拘禁刑」のような法定刑の要約。画面表示用。 */
export const severityLabel = (s: Severity): string => {
  switch (s.kind) {
    case "死刑":
      return "死刑を含む";
    case "無期":
      return "無期拘禁刑を含む";
    case "有期":
      return `長期${s.maxYears}年の拘禁刑`;
    case "罰金":
      return `${s.maxManYen}万円以下の罰金`;
    case "拘留科料":
      return "拘留又は科料";
  }
};
