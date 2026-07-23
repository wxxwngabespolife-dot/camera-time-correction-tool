'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

function parseBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return String(value).trim().toLowerCase() === 'true';
}

// テスト時のみ、実データを汚さないよう data ディレクトリを差し替えられるようにする
const dataDir = process.env.SUZURI_TOOL_DATA_DIR
  ? path.resolve(process.env.SUZURI_TOOL_DATA_DIR)
  : path.join(__dirname, '..', 'data');

const config = {
  port: Number(process.env.PORT) || 4173,
  suzuriAccessToken: process.env.SUZURI_ACCESS_TOKEN || '',
  suzuriApiBase: 'https://suzuri.jp/api/v1',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5',
  autoPublish: parseBool(process.env.AUTO_PUBLISH, false),
  dataDir,
  uploadsDir: path.join(dataDir, 'uploads'),
  ledgerFile: path.join(dataDir, 'ledger.json'),
  stateFile: path.join(dataDir, 'state.json'),
  resultsDir: path.join(dataDir, 'results'),
  maxImageBytes: 15 * 1024 * 1024, // 15MB
};

module.exports = config;
