'use strict';

const fs = require('fs');
const path = require('path');
const config = require('./config');
const suzuriClient = require('./suzuriClient');
const { inspectImage, sha256File } = require('./imageInspect');
const { evaluateRights } = require('./rights');
const ledgerStore = require('./ledger');

function mimeFromFormat(format) {
  if (format === 'png') return 'image/png';
  if (format === 'jpeg') return 'image/jpeg';
  throw new Error(`未対応の画像形式です: ${format}`);
}

async function toDataUri(filePath) {
  const inspection = await inspectImage(filePath, {});
  if (!inspection.ok) {
    throw new Error(inspection.errors.join(' '));
  }
  const buffer = fs.readFileSync(filePath);
  const mime = mimeFromFormat(inspection.format);
  return { dataUri: `data:${mime};base64,${buffer.toString('base64')}`, inspection };
}

/**
 * 送信予定内容を確認するだけの機能。SUZURIへは一切通信しない。
 */
async function dryRun(entries) {
  const ledger = ledgerStore.loadLedger();
  const rows = [];

  for (const entry of entries) {
    const rights = evaluateRights(entry);
    let sha256 = null;
    let fileError = null;
    try {
      sha256 = await sha256File(entry.filePath);
    } catch (error) {
      fileError = `元ファイルを読み込めません: ${entry.filePath}`;
    }

    for (const item of entry.items) {
      const row = {
        fileName: path.basename(entry.filePath),
        filePath: entry.filePath,
        itemLabel: item.label,
        itemName: item.name,
        title: entry.title,
        description: entry.description,
        price: entry.price,
        resizeMode: item.resizeMode || 'contain',
        publishRequested: Boolean(entry.publish),
      };

      if (fileError) {
        rows.push({ ...row, action: 'error', reason: fileError });
        continue;
      }
      if (!rights.canRegisterDraft) {
        rows.push({ ...row, action: 'blocked-rights', reason: rights.reasons.join(' / ') });
        continue;
      }
      const existing = ledgerStore.findEntry(ledger, sha256, item.name);
      if (existing && existing.status === 'success') {
        rows.push({
          ...row,
          action: 'skip-duplicate',
          reason: `登録済みです(productId: ${existing.productId})。重複登録を防ぐためスキップします。`,
        });
        continue;
      }
      if (row.publishRequested && !rights.canEverAutoPublish) {
        rows.push({
          ...row,
          action: 'create-draft-only',
          reason: '公開希望が指定されていますが、権利リスクの申告があるため下書き登録のみ行います。',
        });
        continue;
      }
      rows.push({ ...row, action: existing ? 'retry' : 'create', reason: '' });
    }
  }
  return rows;
}

/**
 * 実際にSUZURIへ登録する(常に published:false で作成する)。
 * testMode=true の場合は先頭1件のみ処理する(安全機能: まず1枚1商品で検証)。
 */
async function register(entries, { testMode = false } = {}) {
  const ledger = ledgerStore.loadLedger();
  const state = ledgerStore.loadState();
  const results = [];
  let processedCount = 0;

  const totalItemCount = entries.reduce((sum, e) => sum + e.items.length, 0);
  if (!testMode && totalItemCount > 1 && !state.testPassedAt) {
    throw new Error(
      'まずテストモードで画像1枚・商品1種類の登録に成功してから、一括登録を行ってください。'
    );
  }

  for (const entry of entries) {
    const rights = evaluateRights(entry);
    let sha256;
    try {
      sha256 = await sha256File(entry.filePath);
    } catch (error) {
      results.push({
        fileName: path.basename(entry.filePath),
        status: 'failed',
        reason: `元ファイルを読み込めません: ${entry.filePath}`,
      });
      continue;
    }

    if (!rights.canRegisterDraft) {
      for (const item of entry.items) {
        results.push(
          ledgerStore.upsertEntry(ledger, {
            sha256,
            fileName: path.basename(entry.filePath),
            filePath: entry.filePath,
            itemId: item.id,
            itemName: item.name,
            itemLabel: item.label,
            title: entry.title,
            description: entry.description,
            price: entry.price,
            resizeMode: item.resizeMode || 'contain',
            rightsSnapshot: rights,
            status: 'skipped',
            reason: `権利確認未完了のためスキップ: ${rights.reasons.join(' / ')}`,
          })
        );
      }
      continue;
    }

    // このデザイン(材料)についてまだ登録していないアイテムだけを抽出
    const existingMaterialEntry = ledger.entries.find(
      (e) => e.sha256 === sha256 && e.materialId
    );
    const itemsToSend = [];
    for (const item of entry.items) {
      if (testMode && processedCount >= 1) {
        results.push({
          fileName: path.basename(entry.filePath),
          itemName: item.name,
          status: 'skipped',
          reason: 'テストモードのため2件目以降はスキップしました(1枚1商品のみ検証)。',
        });
        continue;
      }
      const existing = ledgerStore.findEntry(ledger, sha256, item.name);
      if (existing && existing.status === 'success') {
        results.push({
          fileName: path.basename(entry.filePath),
          itemName: item.name,
          status: 'skipped',
          reason: `登録済みのため重複登録をスキップしました(productId: ${existing.productId})。`,
        });
        continue;
      }
      itemsToSend.push(item);
    }

    if (itemsToSend.length === 0) continue;

    let dataUri;
    try {
      const converted = await toDataUri(entry.filePath);
      dataUri = converted.dataUri;
    } catch (error) {
      for (const item of itemsToSend) {
        results.push(
          ledgerStore.upsertEntry(ledger, {
            sha256,
            fileName: path.basename(entry.filePath),
            filePath: entry.filePath,
            itemId: item.id,
            itemName: item.name,
            itemLabel: item.label,
            title: entry.title,
            description: entry.description,
            price: entry.price,
            resizeMode: item.resizeMode || 'contain',
            status: 'failed',
            reason: `画像の読み込みに失敗しました: ${error.message}`,
          })
        );
      }
      continue;
    }

    const productsPayload = itemsToSend.map((item) => ({
      itemId: item.id,
      exemplaryItemVariantId: item.exemplaryItemVariantId,
      published: false, // 安全のため常にfalse固定。公開は別画面・別承認で行う。
      resizeMode: item.resizeMode || 'contain',
    }));

    try {
      let apiResult;
      if (existingMaterialEntry) {
        const response = await suzuriClient.updateMaterial(existingMaterialEntry.materialId, {
          products: productsPayload,
        });
        apiResult = response.data;
      } else {
        const response = await suzuriClient.createMaterial({
          texture: dataUri,
          title: entry.title,
          description: entry.description,
          price: entry.price,
          products: productsPayload,
        });
        apiResult = response.data;
      }

      const materialId = apiResult && apiResult.material ? apiResult.material.id : apiResult && apiResult.id;
      const returnedProducts = (apiResult && apiResult.products) || [];

      for (const item of itemsToSend) {
        const matched = returnedProducts.find((p) => p.item && p.item.id === item.id) || returnedProducts[0];
        processedCount += 1;
        results.push(
          ledgerStore.upsertEntry(ledger, {
            sha256,
            fileName: path.basename(entry.filePath),
            filePath: entry.filePath,
            itemId: item.id,
            itemName: item.name,
            itemLabel: item.label,
            title: entry.title,
            description: entry.description,
            price: entry.price,
            resizeMode: item.resizeMode || 'contain',
            rightsSnapshot: rights,
            aiMeta: entry.aiMeta || null,
            status: 'success',
            materialId,
            productId: matched ? matched.id : null,
            productUrl: matched ? matched.url : null,
            reason: '',
          })
        );
        if (testMode) {
          ledgerStore.markTestPassed();
        }
      }
    } catch (error) {
      for (const item of itemsToSend) {
        results.push(
          ledgerStore.upsertEntry(ledger, {
            sha256,
            fileName: path.basename(entry.filePath),
            filePath: entry.filePath,
            itemId: item.id,
            itemName: item.name,
            itemLabel: item.label,
            title: entry.title,
            description: entry.description,
            price: entry.price,
            resizeMode: item.resizeMode || 'contain',
            status: 'failed',
            reason: error.message,
          })
        );
      }
    }
  }

  return results;
}

async function retryFailed() {
  const ledger = ledgerStore.loadLedger();
  const failedEntries = ledger.entries.filter((e) => e.status === 'failed');
  if (failedEntries.length === 0) return [];

  const grouped = new Map();
  for (const fe of failedEntries) {
    if (!grouped.has(fe.sha256)) grouped.set(fe.sha256, []);
    grouped.get(fe.sha256).push(fe);
  }

  const entries = [];
  for (const [, items] of grouped) {
    const first = items[0];
    entries.push({
      filePath: first.filePath,
      title: first.title,
      description: first.description,
      price: first.price,
      publish: false,
      rights_confirmed: first.rightsSnapshot ? first.rightsSnapshot.canRegisterDraft : true,
      rights_copyright_ok: true,
      rights_trademark_ok: true,
      rights_portrait_ok: true,
      rights_publicity_ok: true,
      similar_to_existing_ip: first.rightsSnapshot ? !first.rightsSnapshot.canEverAutoPublish : false,
      items: items.map((it) => ({
        id: it.itemId,
        name: it.itemName,
        label: it.itemLabel,
        resizeMode: it.resizeMode,
        exemplaryItemVariantId: it.exemplaryItemVariantId,
      })),
    });
  }

  return register(entries, { testMode: false });
}

module.exports = { dryRun, register, retryFailed };
