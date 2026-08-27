// 報告書・別紙・令状請求書記載事項の文面生成。
//
// 章番号と別紙番号は、求める処分に応じて自動採番する。
// 処分の選択を変えると節が増減するため、番号を手で振り直す作業を無くすことが目的。

import {
  formatBirthWithAge,
  formatCrimePeriod,
  formatWarekiDate,
} from "./wareki";
import type { Person, Report, SearchPlace, Suspect } from "./domain";
import { measurePhrase, suspectsPhrase } from "./domain";

const FW_SPACE = "　";

/** 「本籍」→「本　　籍」のように4文字幅へ揃える。捜査書類の人定欄の体裁。 */
const padLabel = (label: string): string => {
  if (label.length === 2) return `${label[0]}${FW_SPACE}${FW_SPACE}${label[1]}`;
  if (label.length === 3) return `${label}${FW_SPACE}`;
  return label;
};

const kakko = (n: number) => `（${n}）`;
/** ア、イ、ウ…の枝番。 */
const KANA_BRANCH = "アイウエオカキクケコサシスセソタチツテト".split("");

const indent = (text: string, pad: string): string =>
  text
    .split("\n")
    .map((line) => (line.trim() ? pad + line : ""))
    .join("\n");

const filled = (s: string) => (s ?? "").trim().length > 0;

// ── 人定欄 ────────────────────────────────────────────────────

const personLines = (
  entries: [string, string][],
): string =>
  entries
    .filter(([, v]) => filled(v))
    .map(([k, v]) => `${padLabel(k)}${FW_SPACE}${v.trim()}`)
    .join("\n");

// 被疑者の人定欄は定型であり、判明しない項目も「不詳」と明示する。
// 空欄のまま提出すると人定の疎明が欠けたものと扱われるため、欄自体は落とさない。
const suspectBlock = (s: Suspect, refDate: string): string => {
  const shokugyo = s.soshiki.trim()
    ? `${s.shokugyo.trim() || "不詳"}（${s.soshiki.trim()}）`
    : s.shokugyo.trim() || "不詳";
  return personLines([
    ["本籍", s.honseki.trim() || "不詳"],
    ["住居", s.jukyo.trim() || "不詳"],
    ["附票住所", s.futyo],
    ["職業", shokugyo],
    ["氏名", s.kana.trim() ? `${s.name}（${s.kana.trim()}）` : s.name],
    ["生年月日", formatBirthWithAge(s.birthDate, refDate) || "不詳"],
    ["前科前歴", s.zenka],
  ]);
};

const personBlock = (p: Person, refDate: string): string => {
  if (p.hidden) {
    const reason = p.hiddenReason.trim() || "秘匿とする";
    return personLines([
      ["住居", reason],
      ["職業", "同上"],
      ["氏名", p.kana.trim() ? `${p.name}（${p.kana.trim()}）` : p.name],
      ["生年月日", formatBirthWithAge(p.birthDate, refDate)],
    ]);
  }
  return personLines([
    ["本籍", p.honseki],
    ["住居", p.jukyo],
    ["職業", p.shokugyo],
    ["氏名", p.kana.trim() ? `${p.name}（${p.kana.trim()}）` : p.name],
    ["生年月日", formatBirthWithAge(p.birthDate, refDate)],
  ]);
};

/** 同一役割の人物を（1）（2）…で並べる。1名なら枝番を付けない。 */
const groupBlock = (list: Person[], refDate: string): string => {
  if (list.length === 1) return personBlock(list[0], refDate);
  return list
    .map((p, i) => {
      const body = personBlock(p, refDate);
      const head = `${kakko(i + 1)}${body.split("\n")[0]}`;
      const rest = body.split("\n").slice(1);
      return [head, ...rest.map((l) => `${FW_SPACE}${FW_SPACE}${FW_SPACE}${l}`)].join("\n");
    })
    .join("\n");
};

// ── 別紙 ──────────────────────────────────────────────────────

export type Attachment = { key: string; no: number; title: string; body: string };

const placeLine = (p: SearchPlace): string => {
  const addr = p.address.trim();
  const label = p.label.trim();
  if (addr && label) return `${addr}\n${label}`;
  return addr || label;
};

export const composeAttachments = (r: Report): Attachment[] => {
  const out: Omit<Attachment, "no">[] = [];

  out.push({
    key: "hijitsu",
    title: "被疑事実の要旨",
    body: r.hijitsu.trim(),
  });

  const m = r.measures;

  const searchPlaces = r.places.filter((p) => p.forSearch);
  const inspectPlaces = r.places.filter((p) => p.forInspection);
  if ((m.search && searchPlaces.length > 0) || (m.inspection && inspectPlaces.length > 0)) {
    const block = (heading: string, list: SearchPlace[]) => [
      heading,
      ...list.map(
        (p, i) => `${FW_SPACE}${i + 1} ${placeLine(p).replace(/\n/g, `\n${FW_SPACE}${FW_SPACE}`)}`,
      ),
    ];
    const both = m.search && m.inspection && inspectPlaces.length > 0;
    const lines: string[] = [];
    if (m.search && searchPlaces.length > 0)
      lines.push(...block(both ? "第1 捜索差押えをすべき場所" : "捜索差押えをすべき場所", searchPlaces));
    if (m.inspection && inspectPlaces.length > 0) {
      if (lines.length) lines.push("");
      lines.push(...block(both ? "第2 検証をすべき場所" : "検証をすべき場所", inspectPlaces));
    }
    out.push({
      key: "places",
      title:
        m.search && m.inspection
          ? "捜索差押え・検証をすべき場所"
          : m.search
            ? "捜索差押えをすべき場所"
            : "検証をすべき場所",
      body: lines.join("\n").trim(),
    });
  }

  if (m.search) {
    r.seizures.forEach((g) => {
      out.push({
        key: `seizure-${g.id}`,
        title: `差し押さえるべき物（${g.placeLabel.trim() || "関係先"}）`,
        body: g.items
          .filter(filled)
          .map((it, i) => `${i + 1} ${it.trim()}`)
          .join("\n"),
      });
    });
  }

  if (m.remoteAccess) {
    out.push({
      key: "remoteScope",
      title:
        "差し押さえるべき電子計算機に電気通信回線で接続している記録媒体であって、その電磁的記録を複写すべきものの範囲",
      body: r.remoteScope.trim(),
    });
  }

  if (m.nightExecution) {
    const night = r.places.filter((p) => p.nightExecution);
    out.push({
      key: "night",
      title: "日出前又は日没後に執行する必要がある事由",
      body: night
        .map(
          (p, i) =>
            `${i + 1} ${p.label.trim() || p.address.trim()}\n${FW_SPACE}${FW_SPACE}${p.nightReason.trim()}`,
        )
        .join("\n"),
    });
  }

  return out.map((a, i) => ({ ...a, no: i + 1 }));
};

const refOf = (atts: Attachment[], key: string): string => {
  const a = atts.find((x) => x.key === key);
  return a ? `別紙${a.no}` : "別紙";
};

// ── 本文 ──────────────────────────────────────────────────────

type Section = { title: string; body: string };

export const composeReport = (r: Report): string => {
  const atts = composeAttachments(r);
  const refDate = r.crimeFrom.date || r.docDate;
  const m = r.measures;
  const sections: Section[] = [];
  const add = (title: string, body: string) => {
    if (filled(body)) sections.push({ title, body: body.trimEnd() });
  };

  // 被疑者
  const named = r.suspects.filter((s) => filled(s.name) || filled(s.honseki));
  if (named.length > 0) {
    const body =
      named.length === 1
        ? suspectBlock(named[0], refDate)
        : named
            .map((s, i) => {
              const b = suspectBlock(s, refDate).split("\n");
              return [
                `${kakko(i + 1)}${b[0]}`,
                ...b.slice(1).map((l) => `${FW_SPACE}${FW_SPACE}${FW_SPACE}${l}`),
              ].join("\n");
            })
            .join("\n");
    add("被疑者", body);
  }

  // 関係者（役割ごと）
  (["被害者", "被疑者関係者", "被害関係者", "参考人"] as const).forEach((role) => {
    const list = r.people.filter((p) => p.role === role && filled(p.name));
    if (list.length > 0) add(role, groupBlock(list, refDate));
  });

  // 犯罪日時及び場所
  const period = formatCrimePeriod(r.crimeFrom, r.crimeTo, r.crimeApprox);
  if (filled(period) || filled(r.crimePlace)) {
    const lines: string[] = [];
    if (filled(period)) lines.push(`${kakko(1)}犯罪日時`, `${FW_SPACE}${FW_SPACE}${period}`);
    if (filled(r.crimePlace))
      lines.push(
        `${kakko(lines.length ? 2 : 1)}犯罪場所`,
        indent(r.crimePlace.trim(), `${FW_SPACE}${FW_SPACE}`),
      );
    add("犯罪日時及び場所", lines.join("\n"));
  }

  add("犯罪発覚の端緒", r.tansho.trim());
  add("事案の概要", r.summary.trim());

  // 捜査の経過
  const prog = r.progress.filter((p) => filled(p.heading) || filled(p.body));
  if (prog.length > 0)
    add(
      "捜査の経過",
      prog
        .map(
          (p, i) =>
            `${kakko(i + 1)}${p.heading.trim()}\n${indent(p.body.trim(), `${FW_SPACE}${FW_SPACE}`)}`,
        )
        .join("\n"),
    );

  add("共犯性の擬律", r.kyohan.trim());
  add("適用罪名について", r.tekiyou.trim());

  // 被疑事実の特定
  const finds = r.findings.filter((x) => filled(x.label) && filled(x.value));
  if (finds.length > 0)
    add(
      "被疑事実の特定",
      finds
        .map((x, i) => {
          const lines = [`${kakko(i + 1)}${x.label.trim()}`];
          if (filled(x.basis))
            lines.push(indent(`${x.basis.trim()}から、`, `${FW_SPACE}${FW_SPACE}`));
          lines.push(indent(x.value.trim(), `${FW_SPACE}${FW_SPACE}`));
          if (filled(x.basis)) lines.push(`${FW_SPACE}${FW_SPACE}と特定した。`);
          return lines.join("\n");
        })
        .join("\n"),
    );

  add("被疑事実の要旨", `${refOf(atts, "hijitsu")}記載のとおり`);

  const zaimei = [r.crimeName.trim(), r.penalCode.trim()].filter(Boolean).join("、");
  add("罪名、罰条", zaimei);

  // 疎明資料
  const ev = r.evidences.filter((e) => filled(e.name));
  if (ev.length > 0)
    add(
      "疎明資料",
      ev.map((e, i) => `${kakko(i + 1)}${e.name.trim()}`).join("\n"),
    );

  // 強制捜査の必要性
  const need: string[] = [];
  let n = 0;
  const addNeed = (title: string, body: string) => {
    if (!filled(body)) return;
    n += 1;
    need.push(`${kakko(n)}${title}\n${indent(body.trim(), `${FW_SPACE}${FW_SPACE}`)}`);
  };

  addNeed("強制捜査の理由", r.kengiText);

  if (m.arrest) {
    const per = named
      .map((s, i) => {
        const parts = [s.escapeText.trim(), s.concealText.trim()].filter(Boolean);
        if (parts.length === 0) return "";
        const head = named.length > 1 ? `${KANA_BRANCH[i] ?? String(i + 1)} 被疑者${s.name}\n` : "";
        const pad = named.length > 1 ? `${FW_SPACE}${FW_SPACE}` : "";
        return head + indent(parts.join("\n"), pad);
      })
      .filter(Boolean)
      .join("\n");
    addNeed("逮捕の必要性", per);
  }

  if (m.search) addNeed("捜索差押えの必要性", r.searchText);
  if (m.remoteAccess)
    addNeed("刑事訴訟法第218条第2項の規定による差押えの必要性", r.remoteText);
  if (m.inspection) addNeed("検証の必要性", r.inspectionText);
  if (m.urine) addNeed("強制採尿の必要性", r.urineText);
  if (m.nightExecution) {
    const night = r.places.filter((p) => p.nightExecution && filled(p.nightReason));
    addNeed(
      "夜間執行の必要性",
      night
        .map((p) =>
          night.length > 1
            ? `${p.label.trim() || p.address.trim()}については、${p.nightReason.trim()}`
            : p.nightReason.trim(),
        )
        .join("\n"),
    );
  }
  if (m.extendedTerm) addNeed("7日を超える有効期間を必要とする事由", r.termText);

  add("強制捜査の必要性", need.join("\n"));

  // 場所・目的物の別紙引用。節の見出しは別紙の表題に合わせる。
  const placesAtt = atts.find((a) => a.key === "places");
  if (placesAtt) add(placesAtt.title, `${refOf(atts, "places")}記載のとおり`);
  if (m.search && r.seizures.length > 0)
    add(
      "差し押さえるべき物",
      r.seizures
        .map(
          (g) =>
            `${refOf(atts, `seizure-${g.id}`)}（${g.placeLabel.trim() || "関係先"}）記載のとおり`,
        )
        .join("\n"),
    );
  if (m.remoteAccess)
    add(
      "刑事訴訟法第218条第2項の規定により複写すべき記録媒体の範囲",
      `${refOf(atts, "remoteScope")}記載のとおり`,
    );
  if (m.nightExecution)
    add(
      "日出前又は日没後に執行する必要がある事由",
      `${refOf(atts, "night")}記載のとおり`,
    );

  // 引致場所
  if (m.arrest) {
    const withInchi = named.filter((s) => filled(s.inchi));
    if (withInchi.length > 0) {
      const head =
        named.length > 1
          ? "本件は、逮捕を必要とする被疑者が複数存在するところ、逮捕後、被疑者らの引致場所が競合することによる通謀等の弊害を防止するため、本件逮捕状請求に係る「引致すべき官公署又はその他の場所」については、\n"
          : "";
      const list = withInchi
        .map((s) => `${FW_SPACE}${FW_SPACE}被疑者${s.name}${FW_SPACE}${s.inchi.trim()}`)
        .join("\n");
      const tail = named.length > 1 ? "\nとしてそれぞれ請求したい。" : "";
      add("引致場所について", `${head}${list}${tail}`);
    }
  }

  // ── 組み立て ──
  const head: string[] = [];
  if (filled(r.classification)) head.push(`（${r.classification.trim()}）`, "");
  head.push(formatWarekiDate(r.docDate), "");
  if (filled(r.addresseeOffice)) head.push(r.addresseeOffice.trim());
  if (filled(r.addresseeName))
    head.push(`${r.addresseeTitle.trim()}${FW_SPACE}${r.addresseeName.trim()}${FW_SPACE}殿`);
  head.push("");
  if (filled(r.authorOffice)) head.push(r.authorOffice.trim());
  if (filled(r.authorName))
    head.push(`${r.authorTitle.trim()}${FW_SPACE}${r.authorName.trim()}${FW_SPACE}印`);
  head.push("", r.title.trim() || "捜査報告書", "");

  const phrase = measurePhrase(m);
  const crime = r.crimeName.trim() || "本件";
  head.push(
    `${suspectsPhrase(r.suspects)}に対する${crime}被疑事件につき、強制捜査${phrase ? `（${phrase}）` : ""}の必要性が認められるので、関係書類を添えて報告する。`,
  );
  head.push("", "記", "");

  const body = sections
    .map((s, i) => `${i + 1} ${s.title}\n${indent(s.body, FW_SPACE)}`)
    .join("\n\n");

  const foot = filled(r.agency) ? `\n\n${r.agency.trim()}` : "";
  return `${head.join("\n")}\n${body}${foot}\n`;
};

// ── 逮捕状請求書に添える簡略報告書 ────────────────────────────
// 詳細版とは別に、請求書へ直接添付する短い書式が用いられる。

export const composeArrestBrief = (r: Report): string => {
  const atts = composeAttachments(r);
  const refDate = r.crimeFrom.date || r.docDate;
  const named = r.suspects.filter((s) => filled(s.name));
  const sections: Section[] = [];
  const add = (title: string, body: string) => {
    if (filled(body)) sections.push({ title, body: body.trimEnd() });
  };

  if (named.length > 0)
    add(
      "被疑者",
      named.length === 1
        ? suspectBlock(named[0], refDate)
        : named
            .map((s, i) => {
              const b = suspectBlock(s, refDate).split("\n");
              return [
                `${kakko(i + 1)}${b[0]}`,
                ...b.slice(1).map((l) => `${FW_SPACE}${FW_SPACE}${FW_SPACE}${l}`),
              ].join("\n");
            })
            .join("\n"),
    );

  const victims = r.people.filter((p) => p.role === "被害者" && filled(p.name));
  if (victims.length > 0) add("被害者", groupBlock(victims, refDate));

  add("被疑事実の要旨", `${refOf(atts, "hijitsu")}記載のとおり`);
  add("捜査の端緒", r.tansho.trim());

  const ev = r.evidences.filter((e) => filled(e.name));
  if (ev.length > 0)
    add(
      "被疑者が罪を犯したことを疑うに足りる相当な理由の疎明資料等",
      ev.map((e, i) => `${kakko(i + 1)}${e.name.trim()}`).join("\n"),
    );

  const per = named
    .map((s, i) => {
      const parts = [s.escapeText.trim(), s.concealText.trim()].filter(Boolean);
      if (parts.length === 0) return "";
      const head = named.length > 1 ? `${kakko(i + 1)}被疑者${s.name}\n` : "";
      const pad = named.length > 1 ? `${FW_SPACE}${FW_SPACE}` : "";
      return head + indent(parts.join("\n"), pad);
    })
    .filter(Boolean)
    .join("\n");
  add("逮捕の必要性", per);

  add("罪名、罰条", [r.crimeName.trim(), r.penalCode.trim()].filter(Boolean).join("、"));

  const head: string[] = [];
  if (filled(r.classification)) head.push(`（${r.classification.trim()}）`, "");
  head.push(formatWarekiDate(r.docDate), "");
  if (filled(r.addresseeOffice)) head.push(r.addresseeOffice.trim());
  if (filled(r.addresseeName))
    head.push(`${r.addresseeTitle.trim()}${FW_SPACE}${r.addresseeName.trim()}${FW_SPACE}殿`);
  head.push("");
  if (filled(r.authorOffice)) head.push(r.authorOffice.trim());
  if (filled(r.authorName))
    head.push(`${r.authorTitle.trim()}${FW_SPACE}${r.authorName.trim()}${FW_SPACE}印`);
  head.push("", "捜査報告書", "");
  head.push(
    `${suspectsPhrase(r.suspects)}に対する${r.crimeName.trim() || "本件"}被疑事件について、裁判官からの逮捕状の発付を得て、捜査する必要性があるので、下記のとおり報告する。`,
  );
  head.push("", "記", "");

  const body = sections
    .map((s, i) => `${i + 1} ${s.title}\n${indent(s.body, FW_SPACE)}`)
    .join("\n\n");
  return `${head.join("\n")}\n${body}\n`;
};

// ── 捜索差押許可状請求書（様式第24号）の記載事項 ──────────────

export const composeWarrantSheet = (r: Report): string => {
  const atts = composeAttachments(r);
  const refDate = r.crimeFrom.date || r.docDate;
  const named = r.suspects.filter((s) => filled(s.name));
  const lines: string[] = [];

  lines.push("捜索差押許可状請求書（記載事項）", "");
  lines.push(formatWarekiDate(r.docDate), "");
  if (filled(r.authorOffice)) lines.push(r.authorOffice.trim());
  if (filled(r.authorName))
    lines.push(`${r.authorTitle.trim()}${FW_SPACE}${r.authorName.trim()}${FW_SPACE}印`);
  lines.push("");
  lines.push(
    `下記被疑者に対する${r.crimeName.trim() || "本件"}被疑事件につき、捜索差押許可状の発付を請求する。`,
    "",
    "記",
    "",
  );

  lines.push("1 被疑者の氏名");
  named.forEach((s) => {
    lines.push(
      `${FW_SPACE}${s.name}${FW_SPACE}${formatBirthWithAge(s.birthDate, refDate)}`.trimEnd(),
    );
  });
  if (named.length === 0) lines.push(`${FW_SPACE}不詳`);
  lines.push("");

  lines.push("2 差し押さえるべき物");
  if (r.seizures.length > 0)
    r.seizures.forEach((g) =>
      lines.push(
        `${FW_SPACE}${refOf(atts, `seizure-${g.id}`)}（${g.placeLabel.trim() || "関係先"}）記載のとおり`,
      ),
    );
  else lines.push(`${FW_SPACE}（未記載）`);
  lines.push("");

  lines.push("3 捜索し又は検証すべき場所、身体若しくは物");
  lines.push(`${FW_SPACE}${refOf(atts, "places")}記載のとおり`);
  lines.push("");

  lines.push("4 7日を超える有効期間を必要とするときは、その期間及び事由");
  lines.push(
    r.measures.extendedTerm && filled(r.termText)
      ? indent(r.termText.trim(), FW_SPACE)
      : `${FW_SPACE}（該当なし）`,
  );
  lines.push("");

  lines.push(
    "5 刑事訴訟法第218条第2項の規定による差押えをする必要があるときは、差し押さえるべき電子計算機に電気通信回線で接続している記録媒体であって、その電磁的記録を複写すべきものの範囲",
  );
  lines.push(
    r.measures.remoteAccess
      ? `${FW_SPACE}${refOf(atts, "remoteScope")}記載のとおり`
      : `${FW_SPACE}（該当なし）`,
  );
  lines.push("");

  lines.push("6 日出前又は日没後に行う必要があるときは、その旨及び事由");
  lines.push(
    r.measures.nightExecution
      ? `${FW_SPACE}${refOf(atts, "night")}記載のとおり`
      : `${FW_SPACE}（該当なし）`,
  );
  lines.push("");

  lines.push("7 犯罪事実の要旨");
  lines.push(`${FW_SPACE}${refOf(atts, "hijitsu")}記載のとおり`);

  return `${lines.join("\n")}\n`;
};

/** 別紙を1本のテキストにまとめる。 */
export const composeAttachmentText = (r: Report): string =>
  composeAttachments(r)
    .map((a) => `別紙${a.no}\n\n${a.title}\n\n${a.body || "（未記載）"}`)
    .join("\n\n\n");

/** 報告書・別紙を通した一括出力。 */
export const composeAll = (r: Report): string =>
  `${composeReport(r)}\n\n${composeAttachmentText(r)}\n`;
