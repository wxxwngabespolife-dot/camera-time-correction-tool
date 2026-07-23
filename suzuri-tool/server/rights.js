'use strict';

/**
 * 権利確認ゲート。
 * このツールは「権利侵害の有無」を判定しない。あくまで利用者本人の
 * チェック内容を記録し、rights_confirmed が true でない限り登録を止める。
 */
function evaluateRights(entry) {
  const reasons = [];

  const subChecks = [
    ['rights_copyright_ok', '著作権'],
    ['rights_trademark_ok', '商標権'],
    ['rights_portrait_ok', '肖像権'],
    ['rights_publicity_ok', 'パブリシティ権'],
  ];

  const missing = subChecks.filter(([key]) => !entry[key]).map(([, label]) => label);
  const rightsConfirmed = Boolean(entry.rights_confirmed) && missing.length === 0;

  if (!entry.rights_confirmed) {
    reasons.push('権利確認(rights_confirmed)が未完了です。');
  }
  if (missing.length > 0) {
    reasons.push(`未確認の項目があります: ${missing.join('・')}`);
  }

  const similarRisk = Boolean(entry.similar_to_existing_ip);
  if (similarRisk) {
    reasons.push(
      '有名キャラクター・ブランド・芸能人・他者の作品に似ている可能性があると申告されています。' +
        'この画像は自動公開を停止し、下書きのみ許可します。'
    );
  }

  return {
    canRegisterDraft: rightsConfirmed,
    canEverAutoPublish: rightsConfirmed && !similarRisk,
    reasons,
  };
}

const REPEAT_WORD_THRESHOLD = 3;
const SYMBOL_STUFFING_THRESHOLD = 5;

/**
 * 不自然な日本語・キーワードの詰め込みを検知する簡易ヒューリスティック。
 * あくまで参考の警告であり、文法や意味の正しさは保証しない。
 */
function checkTextQuality(text, { label = 'テキスト' } = {}) {
  const warnings = [];
  if (!text) return warnings;

  const symbolMatches = text.match(/[|｜/／,、#＃・]/g) || [];
  if (symbolMatches.length > SYMBOL_STUFFING_THRESHOLD) {
    warnings.push(`${label}に区切り記号が多く、キーワードの詰め込みに見える可能性があります。`);
  }

  const words = text
    .split(/[\s、。,.\/|｜・#＃]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);
  const counts = new Map();
  for (const word of words) {
    counts.set(word, (counts.get(word) || 0) + 1);
  }
  for (const [word, count] of counts) {
    if (count >= REPEAT_WORD_THRESHOLD) {
      warnings.push(`${label}内で「${word}」が${count}回繰り返されています。不自然な可能性があります。`);
      break;
    }
  }

  if (label === '説明文' && text.length > 80 && !/[。.!?！?]/.test(text)) {
    warnings.push('説明文が長いのに句読点がありません。不自然な文章に見える可能性があります。');
  }

  return warnings;
}

module.exports = { evaluateRights, checkTextQuality };
