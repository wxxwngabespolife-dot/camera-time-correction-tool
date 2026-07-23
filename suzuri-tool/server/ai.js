'use strict';

const config = require('./config');
const { checkTextQuality } = require('./rights');

function templateFallback({ fileName, itemLabel, keywords }) {
  const base = (fileName || 'デザイン').replace(/\.[a-zA-Z0-9]+$/, '').replace(/[_-]+/g, ' ').trim();
  const kw = (keywords || []).filter(Boolean);
  const title = kw.length > 0 ? `${base} ${kw[0]} ${itemLabel || ''}`.trim() : `${base} ${itemLabel || ''}`.trim();
  const description = kw.length > 0
    ? `「${base}」をデザインした${itemLabel || 'アイテム'}です。${kw.join('、')}が好きな方におすすめです。`
    : `「${base}」をデザインした${itemLabel || 'アイテム'}です。`;
  return { title: title.slice(0, 60), description: description.slice(0, 300), source: 'template' };
}

async function callAnthropic({ fileName, itemLabel, keywords }) {
  const prompt = `あなたはSUZURIというオリジナルグッズ通販サイトの商品名・説明文を作る担当です。
以下の情報から、日本語として自然で、キーワードを詰め込みすぎない、商品名(20文字以内)と説明文(80文字以内)を1つずつ考えてください。
過度な誇張表現や、有名キャラクター名・ブランド名・実在の人物名は使わないでください。
出力は次のJSON形式のみで返してください(説明や前置きは不要): {"title": "...", "description": "..."}

画像ファイル名: ${fileName || '(不明)'}
商品種類: ${itemLabel || '(不明)'}
参考キーワード: ${(keywords || []).join('、') || '(なし)'}`;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.anthropicApiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.anthropicModel,
      max_tokens: 300,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`AI生成APIエラー(status ${response.status}): ${text.slice(0, 200)}`);
  }

  const data = await response.json();
  const text = (data.content || []).map((block) => block.text || '').join('').trim();
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) {
    throw new Error('AIの応答をJSONとして解釈できませんでした。');
  }
  const parsed = JSON.parse(match[0]);
  return {
    title: String(parsed.title || '').slice(0, 60),
    description: String(parsed.description || '').slice(0, 300),
    source: 'anthropic',
  };
}

async function generateTitleAndDescription({ fileName, itemLabel, keywords }) {
  let result;
  if (config.anthropicApiKey) {
    try {
      result = await callAnthropic({ fileName, itemLabel, keywords });
    } catch (error) {
      result = templateFallback({ fileName, itemLabel, keywords });
      result.aiError = error.message;
    }
  } else {
    result = templateFallback({ fileName, itemLabel, keywords });
  }

  const warnings = [
    ...checkTextQuality(result.title, { label: '商品名' }),
    ...checkTextQuality(result.description, { label: '説明文' }),
  ];

  return { ...result, warnings };
}

module.exports = { generateTitleAndDescription, templateFallback };
