'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'suzuri-tool-test-'));
process.env.SUZURI_TOOL_DATA_DIR = tmpDir;

const ledgerStore = require('../server/ledger');

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('同じsha256+商品名の組み合わせは重複登録として検知される', () => {
  const ledger = ledgerStore.loadLedger();
  assert.deepEqual(ledger.entries, []);

  ledgerStore.upsertEntry(ledger, {
    sha256: 'abc123',
    itemName: 'tshirt',
    status: 'success',
    materialId: 1,
    productId: 10,
  });

  const reloaded = ledgerStore.loadLedger();
  const found = ledgerStore.findEntry(reloaded, 'abc123', 'tshirt');
  assert.ok(found);
  assert.equal(found.status, 'success');
  assert.equal(found.productId, 10);

  const notFound = ledgerStore.findEntry(reloaded, 'abc123', 'sticker');
  assert.equal(notFound, undefined);
});

test('同じキーで再度upsertすると上書き(重複エントリは増えない)', () => {
  const ledger = ledgerStore.loadLedger();
  ledgerStore.upsertEntry(ledger, { sha256: 'xyz', itemName: 'mug', status: 'failed', reason: '一時エラー' });
  ledgerStore.upsertEntry(ledger, { sha256: 'xyz', itemName: 'mug', status: 'success', productId: 99 });

  const reloaded = ledgerStore.loadLedger();
  const matching = reloaded.entries.filter((e) => e.sha256 === 'xyz' && e.itemName === 'mug');
  assert.equal(matching.length, 1);
  assert.equal(matching[0].status, 'success');
});

test('テスト成功フラグの保存と読み込み', () => {
  let state = ledgerStore.loadState();
  assert.equal(state.testPassedAt, null);
  state = ledgerStore.markTestPassed();
  assert.ok(state.testPassedAt);

  const reloaded = ledgerStore.loadState();
  assert.ok(reloaded.testPassedAt);
});
