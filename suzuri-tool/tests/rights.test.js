'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateRights, checkTextQuality } = require('../server/rights');

test('rights_confirmedがfalseなら登録不可', () => {
  const result = evaluateRights({ rights_confirmed: false });
  assert.equal(result.canRegisterDraft, false);
  assert.ok(result.reasons.length > 0);
});

test('4項目すべて確認済みなら下書き登録可、公開も可', () => {
  const entry = {
    rights_confirmed: true,
    rights_copyright_ok: true,
    rights_trademark_ok: true,
    rights_portrait_ok: true,
    rights_publicity_ok: true,
    similar_to_existing_ip: false,
  };
  const result = evaluateRights(entry);
  assert.equal(result.canRegisterDraft, true);
  assert.equal(result.canEverAutoPublish, true);
});

test('類似リスクが申告されている場合は下書きのみ許可(公開は不可)', () => {
  const entry = {
    rights_confirmed: true,
    rights_copyright_ok: true,
    rights_trademark_ok: true,
    rights_portrait_ok: true,
    rights_publicity_ok: true,
    similar_to_existing_ip: true,
  };
  const result = evaluateRights(entry);
  assert.equal(result.canRegisterDraft, true);
  assert.equal(result.canEverAutoPublish, false);
});

test('サブ項目が一部未確認なら登録不可', () => {
  const entry = {
    rights_confirmed: true,
    rights_copyright_ok: true,
    rights_trademark_ok: false,
    rights_portrait_ok: true,
    rights_publicity_ok: true,
  };
  const result = evaluateRights(entry);
  assert.equal(result.canRegisterDraft, false);
});

test('checkTextQuality: 同じ単語の繰り返しを警告する', () => {
  const warnings = checkTextQuality('かわいい かわいい かわいい ねこ', { label: '商品名' });
  assert.ok(warnings.some((w) => w.includes('繰り返')));
});

test('checkTextQuality: 記号の詰め込みを警告する', () => {
  const warnings = checkTextQuality('ねこ|いぬ|とり|さかな|うさぎ|くま|きつね', { label: '商品名' });
  assert.ok(warnings.some((w) => w.includes('詰め込み')));
});

test('checkTextQuality: 問題ない自然な文章では警告しない', () => {
  const warnings = checkTextQuality('青い波模様のオリジナルデザインです。', { label: '説明文' });
  assert.equal(warnings.length, 0);
});
