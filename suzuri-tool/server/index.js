'use strict';

const express = require('express');
const path = require('path');
const config = require('./config');
const ledgerStore = require('./ledger');
const apiRouter = require('./routes');

ledgerStore.ensureDataDir();

const app = express();
app.use(express.json({ limit: '30mb' }));
app.use('/api', apiRouter);
app.use(express.static(path.join(__dirname, '..', 'public')));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  res.status(500).json({ error: err.message || 'サーバー内部エラーが発生しました。' });
});

// 外部公開はせず、自分のPC(127.0.0.1)のみで待ち受ける。
app.listen(config.port, '127.0.0.1', () => {
  console.log('==================================================');
  console.log(' SUZURI 自動出品ツール が起動しました');
  console.log(` ブラウザで http://127.0.0.1:${config.port} を開いてください`);
  console.log(' 終了するには、このウィンドウで Ctrl + C を押してください');
  console.log('==================================================');
  if (!config.suzuriAccessToken) {
    console.log('※ 注意: SUZURI_ACCESS_TOKEN が未設定です。.env を確認してください。');
  }
});
