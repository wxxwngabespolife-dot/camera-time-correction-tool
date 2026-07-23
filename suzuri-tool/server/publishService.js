'use strict';

const config = require('./config');
const suzuriClient = require('./suzuriClient');
const ledgerStore = require('./ledger');

const CONFIRM_PHRASE = '公開する';

/**
 * 商品を公開状態にする、唯一かつ明示的な操作。
 * - AUTO_PUBLISH が true でない限り、常に拒否する。
 * - 確認フレーズの完全一致が必須。
 * - 権利リスクが申告されている商品は絶対に公開しない。
 */
async function publishProduct({ productId, confirmPhrase }) {
  if (!config.autoPublish) {
    throw new Error(
      '公開機能は無効になっています。本当に公開したい場合は .env の AUTO_PUBLISH を true にしてサーバーを再起動してください。'
    );
  }
  if (confirmPhrase !== CONFIRM_PHRASE) {
    throw new Error(`確認のため「${CONFIRM_PHRASE}」と正確に入力してください。`);
  }

  const ledger = ledgerStore.loadLedger();
  const entry = ledger.entries.find((e) => String(e.productId) === String(productId));
  if (!entry) {
    throw new Error('登録履歴に見つからない商品です。先にドライラン・登録を行ってください。');
  }
  if (entry.status !== 'success') {
    throw new Error('登録に成功していない商品は公開できません。');
  }
  if (!entry.rightsSnapshot || !entry.rightsSnapshot.canEverAutoPublish) {
    throw new Error('権利確認が未完了、または権利リスクが申告されているため公開できません。');
  }

  const response = await suzuriClient.updateProduct(productId, { published: true });
  entry.publishedAt = new Date().toISOString();
  entry.status = 'published';
  ledgerStore.saveLedger(ledger);
  return { entry, apiResponse: response.data };
}

module.exports = { publishProduct, CONFIRM_PHRASE };
