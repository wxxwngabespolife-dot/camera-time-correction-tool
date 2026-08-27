// 疎明審査エンジン。
//
// 令状請求は、決裁（係長・課長・次長）と検察官経由の裁判官審査を通る。
// 返される理由の多くは事案の当否ではなく「書けているはずのことが書けていない」ことによる。
// ここでは、その定型的な指摘を条文根拠付きで機械的に洗い出す。
//
// このエンジンは疎明の十分性を判定するものではない。記載の欠落を検出するに留まり、
// 指摘が無いことは令状が発付されることを意味しない。最終判断は常に捜査主任官と決裁権者が行う。

import { ageAt, formatWarekiDate } from "./wareki";
import type { Report, Suspect } from "./domain";
import { allowsEmergencyArrest, crimeByKey, isMinorOffence } from "./crimes";
import { prescriptionStatus } from "./prescription";
import { missingElements } from "./facts";

export type Severity = "必須" | "要確認" | "参考";

export type Finding = {
  id: string;
  severity: Severity;
  section: string; // 該当箇所（画面の見出しと対応）
  message: string; // 何が足りないか
  basis: string; // 条文・実務上の根拠
  hint: string; // どう直すか
};

const trim = (s: string) => (s ?? "").trim();
const empty = (s: string) => trim(s).length === 0;

/** 「一切の」「全ての」等の包括表現。差押目的物の特定性で問題になる。 */
const OVERBROAD = /(一切|すべて|全て|全部|関係する物件全般|その他一切)/;

const suspectName = (s: Suspect, i: number) => s.name.trim() || `被疑者${i + 1}`;

export const review = (r: Report): Finding[] => {
  const f: Finding[] = [];
  const push = (
    id: string,
    severity: Severity,
    section: string,
    message: string,
    basis: string,
    hint: string,
  ) => f.push({ id, severity, section, message, basis, hint });

  const m = r.measures;
  const anyMeasure = Object.values(m).some(Boolean);

  // ── 書式・宛先 ──────────────────────────────────────────────
  if (empty(r.addresseeOffice) || empty(r.addresseeName))
    push(
      "head-addressee",
      "要確認",
      "書式",
      "宛先（所属長及び司法警察員の氏名）が記載されていません。",
      "犯罪捜査規範第13条（報告の様式）",
      "「○○警察署長 司法警察員警視 ○○○○ 殿」の形式で記載します。",
    );
  if (empty(r.authorName))
    push(
      "head-author",
      "要確認",
      "書式",
      "作成者（官職氏名）が記載されていません。",
      "犯罪捜査規範第13条",
      "作成名義人の官職と氏名を記載し、押印欄を確保します。",
    );

  // ── 罪名・罰条 ──────────────────────────────────────────────
  if (empty(r.crimeName))
    push(
      "crime-name",
      "必須",
      "事件の表示",
      "罪名が記載されていません。",
      "刑訴法第200条第1項（逮捕状の記載事項）",
      "「恐喝」「暴行」等、被疑事件名を記載します。",
    );
  if (empty(r.penalCode))
    push(
      "crime-code",
      "必須",
      "事件の表示",
      "罰条が記載されていません。",
      "刑訴法第200条第1項、刑訴規則第142条第1項第5号",
      "「刑法第249条第1項」のように条項まで記載します。共犯なら第60条も併記します。",
    );

  // ── 罪名データベースに基づく判定 ────────────────────────────
  const crime = crimeByKey(r.crimeKey);
  if (crime) {
    // 公訴時効。起算日は犯罪行為が終つた時（刑訴法第253条第1項）＝犯罪日時の終期。
    const startDate = r.crimeTo.date || r.crimeFrom.date;
    const victim = r.people.find((p) => p.role === "被害者" && p.birthDate);
    const st = startDate
      ? prescriptionStatus(crime, startDate, r.docDate, { victimBirthDate: victim?.birthDate })
      : null;

    if (st && st.expiryDate) {
      const label = `${formatWarekiDate(st.expiryDate)}（${st.prescription.basis}）`;
      if (st.expired)
        push(
          "prescription-expired",
          "必須",
          "公訴時効",
          `公訴時効が完成している可能性があります。満了日 ${label}。`,
          "刑訴法第250条、第253条第1項",
          "停止事由（刑訴法第254条、第255条）の有無を確認してください。犯人が国外にいた期間等があれば進行が停止しています。起算点の認定も併せて確認を要します。",
        );
      else if (st.remainingDays !== null && st.remainingDays <= 180)
        push(
          "prescription-near",
          "要確認",
          "公訴時効",
          `公訴時効の満了まで残り${st.remainingDays}日です。満了日 ${label}。`,
          "刑訴法第250条、第253条第1項",
          "送致・公訴提起までの日程を逆算してください。共犯がいるときは最終の行為が終つた時から起算します（同条第2項）。",
        );
    }

    // 緊急逮捕の可否（刑訴法第210条第1項）。
    if (m.arrest && !allowsEmergencyArrest(crime.severity))
      push(
        "no-emergency-arrest",
        "参考",
        "求める処分",
        `${crime.name}（${crime.penaltyText}）は緊急逮捕ができない罪です。`,
        "刑訴法第210条第1項（死刑又は無期若しくは長期3年以上の拘禁刑に当たる罪）",
        "通常逮捕又は現行犯逮捕によることになります。本報告書は通常逮捕の請求を前提に作成してください。",
      );

    // 逮捕状発付の制限（刑訴法第199条第1項但書）。
    if (m.arrest && isMinorOffence(crime.severity)) {
      const anyGround = r.suspects.some(
        (s) => s.escapeFactors.includes("住居不定") || empty(s.jukyo),
      );
      push(
        "minor-offence-arrest",
        "要確認",
        "逮捕の必要性",
        `${crime.name}（${crime.penaltyText}）は、住居不定又は正当な理由なく出頭に応じないおそれがある場合に限り逮捕状を発することができる罪です。`,
        "刑訴法第199条第1項但書",
        anyGround
          ? "住居不定である旨を逮捕の必要性の記載に明示してください。"
          : "住居が不定であること、又は出頭要請に応じないおそれがあることを具体的に疎明してください。いずれも示せない場合、逮捕状は発付されません。",
      );
    }

    // 親告罪。
    if (crime.shinkoku && !r.kokuso)
      push(
        "shinkoku",
        "必須",
        "事件の表示",
        `${crime.name}は親告罪ですが、告訴の受理が記録されていません。`,
        crime.shinkoku,
        "告訴を受理した上で、疎明資料に告訴状又は告訴調書を加えてください。告訴期間（刑訴法第235条）にも留意します。",
      );

    // 構成要件要素の欠落。
    const missing = missingElements(crime, r.factSlots);
    if (missing.length > 0)
      push(
        "fact-elements",
        "必須",
        "被疑事実の要旨",
        `構成要件要素が${missing.length}件未入力です（${missing.map((x) => x.label).join("、")}）。`,
        `${crime.article}の構成要件、刑訴規則第142条第1項第2号`,
        "「被疑事実」画面で各要素を入力してください。要素が欠けた被疑事実は構成要件該当性を示せません。",
      );

    // 罪名データベースと自由入力の食い違い。
    if (!empty(r.penalCode) && !empty(crime.article) && !r.penalCode.includes(crime.article.slice(0, 5)))
      push(
        "penal-code-mismatch",
        "参考",
        "事件の表示",
        `罰条の入力（${r.penalCode}）が、選択した罪名の罰条（${crime.article}）と異なります。`,
        "刑訴規則第142条第1項第5号",
        "共犯や未遂で条文を加えている場合は問題ありません。意図した記載か確認してください。",
      );

    if (r.attempt && !empty(r.penalCode) && !r.penalCode.includes("43"))
      push(
        "attempt-article",
        "要確認",
        "事件の表示",
        "未遂として構成していますが、罰条に未遂の処罰規定が示されていません。",
        "刑法第43条、第44条（未遂罪は各本条で定める場合に限り罰する）",
        "各則の未遂処罰規定（例: 刑法第250条）を罰条に併記してください。未遂処罰規定のない罪は未遂を処罰できません。",
      );
  }

  // ── 被疑者の人定 ────────────────────────────────────────────
  const named = r.suspects.filter((s) => trim(s.name));
  if (named.length === 0)
    push(
      "suspect-none",
      "必須",
      "被疑者",
      "被疑者が1名も特定されていません。",
      "刑訴規則第142条第1項第1号（被疑者の氏名）",
      "氏名が判明しないときは人相・体格等により特定できる事項を記載します。",
    );

  r.suspects.forEach((s, i) => {
    const who = suspectName(s, i);
    if (!trim(s.name)) return;

    if (empty(s.birthDate))
      push(
        `suspect-${s.id}-birth`,
        "要確認",
        "被疑者",
        `${who}の生年月日が未入力です。`,
        "刑訴規則第142条第1項第1号",
        "生年月日から犯行時年齢を自動計算します。不詳の場合は推定年齢を記載します。",
      );

    if (empty(s.jukyo) && empty(s.futyo))
      push(
        `suspect-${s.id}-addr`,
        "必須",
        "被疑者",
        `${who}の住居も附票住所も記載がありません。`,
        "刑訴規則第142条第1項第1号",
        "住居不詳のときは、在籍照会結果に基づく附票住所を併記して人定を補います。",
      );

    // 少年事件は手続が異なる。犯行時年齢で判定する。
    const at = r.crimeFrom.date || r.docDate;
    const age = s.birthDate ? ageAt(s.birthDate, at) : null;
    if (age !== null && age < 20)
      push(
        `suspect-${s.id}-minor`,
        "要確認",
        "被疑者",
        `${who}は犯行時${age}歳であり、少年事件としての処理が必要です。`,
        "少年法第41条、第42条、犯罪捜査規範第203条以下",
        "少年事件の逮捕はやむを得ない場合に限られます。保護者への通知、身柄の分離留置も検討します。",
      );
    if (age !== null && age < 14)
      push(
        `suspect-${s.id}-under14`,
        "必須",
        "被疑者",
        `${who}は犯行時${age}歳であり、刑事責任能力がありません（触法少年）。`,
        "刑法第41条、少年法第3条第1項第2号",
        "逮捕はできません。児童相談所への通告等、触法少年としての手続によります。",
      );

    // ── 逮捕の必要性 ──────────────────────────────────────────
    if (m.arrest) {
      const hasEscape = s.escapeFactors.length > 0 || !empty(s.escapeText);
      const hasConceal = s.concealTargets.length > 0 || !empty(s.concealText);

      if (!hasEscape && !hasConceal)
        push(
          `suspect-${s.id}-need`,
          "必須",
          "逮捕の必要性",
          `${who}について、逃亡のおそれ・罪証隠滅のおそれのいずれも記載されていません。`,
          "刑訴規則第143条の3（明らかに逮捕の必要がないときは請求を却下）",
          "いずれか一方でも足りますが、その基礎となる具体的事実の摘示が必要です。",
        );

      if (s.escapeFactors.length === 0 && !empty(s.escapeText))
        push(
          `suspect-${s.id}-escape-fact`,
          "要確認",
          "逮捕の必要性",
          `${who}の逃亡のおそれについて、基礎となる事実が選択されていません。`,
          "刑訴規則第143条の3",
          "住居不定・単身・定職なし・前科前歴等、評価を支える事実を摘示します。評価だけの記載は疎明として弱くなります。",
        );

      if (!empty(s.escapeText) && s.escapeFactors.includes("同種前科前歴あり") && empty(s.zenka))
        push(
          `suspect-${s.id}-zenka`,
          "要確認",
          "逮捕の必要性",
          `${who}は前科前歴を逃亡のおそれの根拠としていますが、前科前歴欄が空欄です。`,
          "刑訴規則第143条の3",
          "「詐欺、恐喝等10回」のように罪種と回数を記載し、前科調書との整合を確認します。",
        );

      if (s.concealTargets.length === 0 && !empty(s.concealText))
        push(
          `suspect-${s.id}-conceal-target`,
          "要確認",
          "逮捕の必要性",
          `${who}の罪証隠滅のおそれについて、隠滅の対象が特定されていません。`,
          "刑訴規則第143条の3",
          "誰に対する働きかけか（人的隠滅）、どの証拠の隠匿・破棄か（物的隠滅）を特定します。",
        );

      if (hasEscape && empty(s.escapeText))
        push(
          `suspect-${s.id}-escape-text`,
          "参考",
          "逮捕の必要性",
          `${who}の逃亡のおそれについて、文章化されていません。`,
          "刑訴規則第143条の3",
          "選択した事実から文例を挿入し、事案に即して修正します。",
        );
      if (hasConceal && empty(s.concealText))
        push(
          `suspect-${s.id}-conceal-text`,
          "参考",
          "逮捕の必要性",
          `${who}の罪証隠滅のおそれについて、文章化されていません。`,
          "刑訴規則第143条の3",
          "選択した対象から文例を挿入し、事案に即して修正します。",
        );
    }
  });

  // 複数被疑者の同時逮捕では、引致場所の競合が通謀の機会を生む。
  if (m.arrest && named.length >= 2) {
    const withInchi = named.filter((s) => trim(s.inchi));
    if (withInchi.length < named.length)
      push(
        "inchi-missing",
        "要確認",
        "引致場所",
        "被疑者が複数いますが、引致場所が未記載の被疑者がいます。",
        "刑訴法第202条、刑訴規則第142条第1項第4号",
        "共犯者間の通謀を防ぐため、被疑者ごとに引致場所を分けて請求します。",
      );
    const dup = new Set<string>();
    const seen = new Set<string>();
    withInchi.forEach((s) => {
      const key = trim(s.inchi);
      if (seen.has(key)) dup.add(key);
      seen.add(key);
    });
    if (dup.size > 0)
      push(
        "inchi-dup",
        "要確認",
        "引致場所",
        `引致場所が重複しています（${[...dup].join("、")}）。`,
        "刑訴規則第142条第1項第4号",
        "同時逮捕する共犯者の引致場所が競合すると通謀の機会を与えます。署を分けることを検討します。",
      );
  }

  // ── 犯罪日時・場所 ──────────────────────────────────────────
  if (empty(r.crimeFrom.date))
    push(
      "crime-date",
      "必須",
      "犯罪日時",
      "犯罪日時が記載されていません。",
      "刑訴規則第142条第1項第2号（被疑事実の要旨）",
      "特定できないときは幅を持たせた期間として記載し、特定根拠を「事実の特定」に書きます。",
    );
  const fromKey = `${r.crimeFrom.date}T${r.crimeFrom.time || "00:00"}`;
  const toKey = `${r.crimeTo.date || r.crimeFrom.date}T${r.crimeTo.time || "00:00"}`;
  if (r.crimeFrom.date && (r.crimeTo.date || r.crimeTo.time) && toKey < fromKey)
    push(
      "crime-period",
      "必須",
      "犯罪日時",
      "犯罪日時の終期が始期より前になっています。",
      "刑訴規則第142条第1項第2号",
      "始期と終期を確認します。日を跨ぐ場合は終期の日付も入力します。",
    );
  if (empty(r.crimePlace))
    push(
      "crime-place",
      "必須",
      "犯罪場所",
      "犯罪場所が記載されていません。",
      "刑訴規則第142条第1項第2号",
      "所在地と名称を裏付け捜査結果に基づいて特定します。",
    );

  // ── 事案・捜査経過・疎明資料 ────────────────────────────────
  if (empty(r.summary))
    push(
      "summary",
      "必須",
      "事案の概要",
      "事案の概要が記載されていません。",
      "犯罪捜査規範第13条",
      "誰が、いつ、どこで、誰に対し、何をしたのかを一文で示します。",
    );
  if (empty(r.tansho))
    push(
      "tansho",
      "要確認",
      "端緒",
      "犯罪発覚の端緒が記載されていません。",
      "犯罪捜査規範第59条",
      "被害届の受理、110番通報、職務質問等、認知の経緯を記載します。",
    );
  if (r.progress.length === 0)
    push(
      "progress",
      "必須",
      "捜査の経過",
      "捜査の経過が1件も記載されていません。",
      "刑訴法第199条第1項（嫌疑の相当性）",
      "認知、被害者・参考人の供述要旨、客観証拠の解析結果、裏付け捜査結果を項目立てして記載します。",
    );
  const emptyProgress = r.progress.filter((p) => empty(p.heading) || empty(p.body));
  if (emptyProgress.length > 0)
    push(
      "progress-empty",
      "参考",
      "捜査の経過",
      `捜査の経過に空欄の項目が${emptyProgress.length}件あります。`,
      "犯罪捜査規範第13条",
      "見出しと本文の双方を埋めるか、不要な項目を削除します。",
    );

  if (r.evidences.length === 0)
    push(
      "evidence",
      "必須",
      "疎明資料",
      "疎明資料が1件も挙げられていません。",
      "刑訴規則第143条（逮捕の理由及び必要性を認めるべき資料の提供）",
      "被害届、供述調書、解析結果報告書、前科調書等を列挙します。",
    );

  if (empty(r.kengiText) && anyMeasure)
    push(
      "kengi",
      "必須",
      "強制捜査の理由",
      "嫌疑の相当性（強制捜査の理由）が記載されていません。",
      "刑訴法第199条第1項「罪を犯したことを疑うに足りる相当な理由」",
      "どの資料により嫌疑が相当と言えるのかを示します。",
    );

  if (named.length >= 2 && empty(r.kyohan))
    push(
      "kyohan",
      "要確認",
      "共犯性",
      "被疑者が複数いますが、共犯性の擬律が記載されていません。",
      "刑法第60条、刑訴規則第142条第1項第2号",
      "各被疑者の関与態様と意思の連絡を示し、共同正犯性を基礎づけます。",
    );

  if (empty(r.hijitsu))
    push(
      "hijitsu",
      "必須",
      "被疑事実の要旨",
      "被疑事実の要旨（別紙）が記載されていません。",
      "刑訴規則第142条第1項第2号",
      "日時・場所・行為・結果・故意を、構成要件に対応させて一文で記載します。",
    );

  // ── 捜索差押え ──────────────────────────────────────────────
  if (m.search) {
    if (r.places.filter((p) => p.forSearch).length === 0)
      push(
        "search-place",
        "必須",
        "捜索差押え",
        "捜索差押えをすべき場所が1件も指定されていません。",
        "刑訴法第219条第1項（捜索すべき場所の記載）",
        "所在地と、その場所の呼称（○○方居室等）を特定して記載します。",
      );
    if (r.seizures.length === 0 || r.seizures.every((g) => g.items.length === 0))
      push(
        "search-item",
        "必須",
        "捜索差押え",
        "差し押さえるべき物が1件も記載されていません。",
        "刑訴法第219条第1項（差し押さえるべき物の記載）",
        "物の類型ごとに書き分けます。カタログから挿入できます。",
      );
    if (empty(r.searchText))
      push(
        "search-need",
        "必須",
        "捜索差押え",
        "捜索差押えの必要性（存在の蓋然性）が記載されていません。",
        "刑訴法第218条第1項",
        "その場所に目的物が存在する蓋然性を、捜査結果に基づいて具体的に示します。",
      );

    const broad = r.seizures.flatMap((g) =>
      g.items.filter((i) => OVERBROAD.test(i)).map((i) => ({ group: g.placeLabel, item: i })),
    );
    if (broad.length > 0)
      push(
        "search-overbroad",
        "要確認",
        "捜索差押え",
        `差し押さえるべき物に包括的な表現があります（例:「${broad[0].item}」）。`,
        "刑訴法第219条第1項、憲法第35条（令状の特定性）",
        "「本件に関する」と限定した上で、物の類型を具体的に列挙します。",
      );

    // 場所ごとの別紙が用意されているかを突き合わせる。
    const groupLabels = new Set(r.seizures.map((g) => trim(g.placeLabel)).filter(Boolean));
    const uncovered = r.places
      .filter((p) => p.forSearch && trim(p.label) && !groupLabels.has(trim(p.label)))
      .map((p) => p.label);
    if (groupLabels.size > 0 && uncovered.length > 0)
      push(
        "search-uncovered",
        "要確認",
        "捜索差押え",
        `差し押さえるべき物の別紙が対応していない場所があります（${uncovered.join("、")}）。`,
        "刑訴法第219条第1項",
        "場所ごとに別紙を分けるか、共通の別紙を引用する旨を明示します。",
      );
  }

  // ── 検証 ────────────────────────────────────────────────────
  if (m.inspection) {
    if (empty(r.inspectionText))
      push(
        "inspection-need",
        "必須",
        "検証",
        "検証の必要性が記載されていません。",
        "刑訴法第218条第1項",
        "何を明らかにするために、何を実測・撮影するのかを示します。",
      );
    if (!r.places.some((p) => p.forInspection))
      push(
        "inspection-place",
        "必須",
        "検証",
        "検証すべき場所が指定されていません。",
        "刑訴法第219条第1項",
        "場所一覧で「検証すべき場所」にチェックを入れます。",
      );
  }

  // ── リモートアクセス ────────────────────────────────────────
  if (m.remoteAccess) {
    if (empty(r.remoteScope))
      push(
        "remote-scope",
        "必須",
        "リモートアクセス",
        "複写すべき記録媒体の範囲が記載されていません。",
        "刑訴法第219条第2項",
        "範囲の記載は令状の必要的記載事項です。文例から挿入できます。",
      );
    if (empty(r.remoteText))
      push(
        "remote-need",
        "要確認",
        "リモートアクセス",
        "リモートアクセスによる差押えの必要性が記載されていません。",
        "刑訴法第218条第2項",
        "端末外のサーバ領域にのみ証拠が存在する可能性を具体的に示します。",
      );
    const hasDevice = r.seizures.some((g) =>
      g.items.some((i) => /(電子計算機|パーソナルコンピュータ|スマートフォン|携帯電話機)/.test(i)),
    );
    if (!hasDevice)
      push(
        "remote-device",
        "必須",
        "リモートアクセス",
        "差し押さえるべき物に、接続元となる電子計算機が含まれていません。",
        "刑訴法第218条第2項（差し押さえるべき電子計算機に接続している記録媒体）",
        "リモートアクセスは差押対象の電子計算機を前提とします。端末自体を目的物に加えます。",
      );
    if (!m.search)
      push(
        "remote-without-search",
        "必須",
        "リモートアクセス",
        "リモートアクセスによる差押えを求めていますが、捜索差押えが選択されていません。",
        "刑訴法第218条第2項",
        "捜索差押許可状の請求と併せて行う処分です。",
      );
  }

  // ── 夜間執行 ────────────────────────────────────────────────
  if (m.nightExecution) {
    const night = r.places.filter((p) => p.nightExecution);
    if (night.length === 0)
      push(
        "night-place",
        "必須",
        "夜間執行",
        "夜間執行を求める場所が指定されていません。",
        "刑訴法第116条第1項、第222条第3項",
        "場所一覧で対象の場所にチェックを入れます。",
      );
    const noReason = night.filter((p) => empty(p.nightReason));
    if (noReason.length > 0)
      push(
        "night-reason",
        "必須",
        "夜間執行",
        `夜間執行を求める場所に理由の記載がありません（${noReason.map((p) => p.label || p.address || "場所未設定").join("、")}）。`,
        "刑訴法第116条第1項（令状に夜間執行を許す旨の記載が必要）",
        "着手時刻が日出前・日没後に及ぶ具体的なおそれを場所ごとに示します。",
      );
    const dwellingNight = night.filter((p) => p.dwelling && empty(p.nightReason));
    if (dwellingNight.length > 0)
      push(
        "night-dwelling",
        "要確認",
        "夜間執行",
        "起臥寝食の用に供される場所について、私生活の平穏との関係が説明されていません。",
        "刑訴法第116条第1項",
        "住居に対する夜間執行は特に慎重に審査されます。必要性と相当性の双方を記載します。",
      );
  } else if (r.places.some((p) => p.nightExecution)) {
    push(
      "night-unchecked",
      "要確認",
      "夜間執行",
      "夜間執行にチェックした場所がありますが、求める処分に「夜間執行」が含まれていません。",
      "刑訴法第116条第1項",
      "求める処分で「夜間執行」を選択します。令状への記載がなければ夜間の執行はできません。",
    );
  }

  // ── 有効期間 ────────────────────────────────────────────────
  if (m.extendedTerm && empty(r.termText))
    push(
      "term-reason",
      "必須",
      "有効期間",
      "7日を超える有効期間を求める事由が記載されていません。",
      "刑訴規則第300条（7日を超える有効期間を必要とするときはその事由）",
      "対象が多数にわたる、同時着手のため行動確認を要する等の事情を記載します。",
    );

  // ── 強制採尿 ────────────────────────────────────────────────
  if (m.urine) {
    if (empty(r.urineText))
      push(
        "urine-need",
        "必須",
        "強制採尿",
        "強制採尿の必要性が記載されていません。",
        "最決昭和55年10月23日、刑訴法第218条第1項",
        "任意提出を拒否された経緯、証拠の散逸性、医師による相当な方法によることを記載します。",
      );
    const hasUrine = r.seizures.some((g) => g.items.some((i) => /尿/.test(i)));
    if (!hasUrine)
      push(
        "urine-item",
        "要確認",
        "強制採尿",
        "差し押さえるべき物に「被疑者の尿」が含まれていません。",
        "刑訴法第218条第1項（条件付捜索差押許可状）",
        "差し押さえるべき物を「被疑者の尿」、捜索すべき身体を「被疑者の身体」として請求します。",
      );
  }

  // ── 文例の差込み残り ────────────────────────────────────────
  // 文例をそのまま貼り付けて {{ }} を残したまま起案すると、決裁で必ず差し戻される。
  const placeholderFields: [string, string, string][] = [
    ["強制捜査の理由", "kengiText", r.kengiText],
    ["捜索差押え", "searchText", r.searchText],
    ["リモートアクセス", "remoteText", r.remoteText],
    ["リモートアクセス", "remoteScope", r.remoteScope],
    ["検証", "inspectionText", r.inspectionText],
    ["強制採尿", "urineText", r.urineText],
    ["有効期間", "termText", r.termText],
    ...r.suspects.flatMap((s): [string, string, string][] => [
      ["逮捕の必要性", `escape-${s.id}`, s.escapeText],
      ["逮捕の必要性", `conceal-${s.id}`, s.concealText],
    ]),
    ...r.places.map((p): [string, string, string] => ["夜間執行", `night-${p.id}`, p.nightReason]),
  ];
  const leftovers = placeholderFields.filter(([, , text]) => /\{\{.+?\}\}/.test(text ?? ""));
  if (leftovers.length > 0)
    push(
      "placeholder",
      "必須",
      leftovers[0][0],
      `文例の差込み箇所（{{ }}）が置き換えられないまま${leftovers.length}か所残っています。`,
      "犯罪捜査規範第13条",
      "該当欄を開き、事案の事実に置き換えてください。差込み箇所が残った書類は決裁で差し戻されます。",
    );

  // ── 処分が未選択 ────────────────────────────────────────────
  if (!anyMeasure)
    push(
      "measure-none",
      "必須",
      "求める処分",
      "求める強制処分が1つも選択されていません。",
      "刑訴法第199条、第218条",
      "逮捕・捜索差押え・検証等、請求する処分を選択すると必要な項目が構成されます。",
    );

  return f;
};

export type ReviewSummary = {
  findings: Finding[];
  counts: Record<Severity, number>;
  /** 必須項目の充足率（0-100）。必須指摘が無ければ100。 */
  score: number;
};

/** 充足率は必須・要確認の指摘数から算出する。参考指摘は減点しない。 */
export const summarize = (findings: Finding[]): ReviewSummary => {
  const counts: Record<Severity, number> = { 必須: 0, 要確認: 0, 参考: 0 };
  findings.forEach((x) => (counts[x.severity] += 1));
  const penalty = counts.必須 * 12 + counts.要確認 * 4;
  return { findings, counts, score: Math.max(0, 100 - penalty) };
};
