'use strict';

const fs = require('fs');
const path = require('path');
const config = require('./config');

function ensureDataDir() {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.mkdirSync(config.resultsDir, { recursive: true });
}

function readJsonSafe(filePath, fallback) {
  try {
    const text = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(text);
  } catch (error) {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  ensureDataDir();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

/**
 * 台帳(ledger)は sha256 + itemName の組み合わせをキーに、
 * SUZURIへの登録結果(成功/失敗/スキップ)を記録する。
 * これにより同じ画像・同じ商品種類の再登録を防ぐ(重複出品防止)。
 */
function loadLedger() {
  return readJsonSafe(config.ledgerFile, { entries: [] });
}

function saveLedger(ledger) {
  writeJsonAtomic(config.ledgerFile, ledger);
}

function ledgerKey(sha256, itemName) {
  return `${sha256}::${itemName}`;
}

function findEntry(ledger, sha256, itemName) {
  const key = ledgerKey(sha256, itemName);
  return ledger.entries.find((e) => ledgerKey(e.sha256, e.itemName) === key);
}

function upsertEntry(ledger, entry) {
  const key = ledgerKey(entry.sha256, entry.itemName);
  const index = ledger.entries.findIndex((e) => ledgerKey(e.sha256, e.itemName) === key);
  const record = { ...entry, updatedAt: new Date().toISOString() };
  if (index >= 0) {
    ledger.entries[index] = { ...ledger.entries[index], ...record };
  } else {
    record.createdAt = record.updatedAt;
    ledger.entries.push(record);
  }
  saveLedger(ledger);
  return record;
}

function loadState() {
  return readJsonSafe(config.stateFile, { testPassedAt: null });
}

function saveState(state) {
  writeJsonAtomic(config.stateFile, state);
}

function markTestPassed() {
  const state = loadState();
  state.testPassedAt = new Date().toISOString();
  saveState(state);
  return state;
}

module.exports = {
  ensureDataDir,
  loadLedger,
  saveLedger,
  ledgerKey,
  findEntry,
  upsertEntry,
  loadState,
  saveState,
  markTestPassed,
};
