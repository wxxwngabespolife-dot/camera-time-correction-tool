'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const config = require('./config');
const suzuriClient = require('./suzuriClient');
const { inspectImage, ALLOWED_EXTENSIONS } = require('./imageInspect');
const { parseCsv, writeCsv, CSV_COLUMNS } = require('./csv');
const { generateTitleAndDescription } = require('./ai');
const { checkTextQuality } = require('./rights');
const registerService = require('./registerService');
const publishService = require('./publishService');
const ledgerStore = require('./ledger');

const router = express.Router();

fs.mkdirSync(config.uploadsDir, { recursive: true });
const upload = multer({
  dest: config.uploadsDir,
  limits: { fileSize: config.maxImageBytes + 1024 * 1024 },
});

function asyncHandler(fn) {
  return (req, res) => {
    fn(req, res).catch((error) => {
      res.status(400).json({ error: error.message || String(error) });
    });
  };
}

router.get('/health', (req, res) => res.json({ ok: true }));

router.get(
  '/auth/status',
  asyncHandler(async (req, res) => {
    if (!config.suzuriAccessToken) {
      return res.json({ connected: false, message: 'アクセストークンが未設定です(.envを確認してください)。' });
    }
    const { data } = await suzuriClient.getUser();
    res.json({ connected: true, user: { id: data.id, name: data.name, displayName: data.displayName } });
  })
);

let itemsCache = null;
router.get(
  '/items',
  asyncHandler(async (req, res) => {
    if (!itemsCache || req.query.refresh === '1') {
      const { data } = await suzuriClient.getItems();
      itemsCache = data;
    }
    res.json({ items: itemsCache });
  })
);

router.get(
  '/items/:id/variants',
  asyncHandler(async (req, res) => {
    const { data } = await suzuriClient.getItemVariants(req.params.id);
    res.json({ variants: data });
  })
);

function listImageFiles(dirPath) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => path.join(dirPath, e.name))
    .filter((filePath) => ALLOWED_EXTENSIONS.has(path.extname(filePath).toLowerCase()));
}

router.post(
  '/images/scan',
  asyncHandler(async (req, res) => {
    const { folderPath } = req.body;
    if (!folderPath || !fs.existsSync(folderPath) || !fs.statSync(folderPath).isDirectory()) {
      throw new Error('フォルダが見つかりません。パスを確認してください。');
    }
    const files = listImageFiles(folderPath);
    const results = [];
    for (const filePath of files) {
      const inspection = await inspectImage(filePath, {});
      results.push({ filePath, fileName: path.basename(filePath), ...inspection });
    }
    res.json({ files: results });
  })
);

router.post(
  '/images/upload',
  upload.array('images', 200),
  asyncHandler(async (req, res) => {
    const results = [];
    for (const file of req.files || []) {
      const ext = path.extname(file.originalname).toLowerCase();
      const destPath = path.join(config.uploadsDir, `${Date.now()}_${file.originalname}`);
      fs.renameSync(file.path, destPath);
      const inspection = await inspectImage(destPath, {});
      results.push({ filePath: destPath, fileName: file.originalname, ...inspection });
    }
    res.json({ files: results });
  })
);

router.post(
  '/images/inspect',
  asyncHandler(async (req, res) => {
    const { filePath, itemKey } = req.body;
    const inspection = await inspectImage(filePath, { itemKey });
    res.json(inspection);
  })
);

router.post(
  '/csv/import',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new Error('CSVファイルが指定されていません。');
    const text = fs.readFileSync(req.file.path, 'utf8');
    fs.unlinkSync(req.file.path);
    const records = parseCsv(text);
    res.json({ records });
  })
);

router.get('/csv/sample', (req, res) => {
  res.download(path.join(__dirname, '..', 'samples', 'sample.csv'), 'sample.csv');
});

router.post(
  '/ai/generate-text',
  asyncHandler(async (req, res) => {
    const { fileName, itemLabel, keywords } = req.body;
    const result = await generateTitleAndDescription({ fileName, itemLabel, keywords });
    res.json(result);
  })
);

router.post('/text/check', (req, res) => {
  const { title, description } = req.body;
  const warnings = [
    ...checkTextQuality(title, { label: '商品名' }),
    ...checkTextQuality(description, { label: '説明文' }),
  ];
  res.json({ warnings });
});

router.post(
  '/dryrun',
  asyncHandler(async (req, res) => {
    const rows = await registerService.dryRun(req.body.entries || []);
    res.json({ rows });
  })
);

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const results = await registerService.register(req.body.entries || [], {
      testMode: Boolean(req.body.testMode),
    });
    res.json({ results });
  })
);

router.post(
  '/retry-failed',
  asyncHandler(async (req, res) => {
    const results = await registerService.retryFailed();
    res.json({ results });
  })
);

router.post(
  '/publish',
  asyncHandler(async (req, res) => {
    const result = await publishService.publishProduct(req.body);
    res.json(result);
  })
);

router.get('/history', (req, res) => {
  const ledger = ledgerStore.loadLedger();
  res.json({ entries: ledger.entries });
});

router.get('/history/export.csv', (req, res) => {
  const ledger = ledgerStore.loadLedger();
  const columns = [
    'updatedAt',
    'fileName',
    'sha256',
    'title',
    'itemName',
    'status',
    'materialId',
    'productId',
    'productUrl',
    'reason',
  ];
  const csv = writeCsv(columns, ledger.entries);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="suzuri_history.csv"');
  res.send('﻿' + csv);
});

router.get('/state', (req, res) => {
  res.json(ledgerStore.loadState());
});

router.get('/config', (req, res) => {
  res.json({ autoPublish: config.autoPublish, csvColumns: CSV_COLUMNS });
});

module.exports = router;
