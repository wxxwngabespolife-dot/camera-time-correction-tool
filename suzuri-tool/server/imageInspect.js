'use strict';

const fs = require('fs');
const crypto = require('crypto');
const sharp = require('sharp');
const config = require('./config');
const recommendedSizes = require('./recommendedSizes.json');

const ALLOWED_FORMATS = new Set(['jpeg', 'png']);
const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg']);

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

/**
 * 画像1枚を検査する。元ファイルは一切書き換えない(読み取りのみ)。
 */
async function inspectImage(filePath, { itemKey } = {}) {
  const warnings = [];
  const errors = [];
  const stat = fs.statSync(filePath);
  const ext = filePath.slice(filePath.lastIndexOf('.')).toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    errors.push(`対応していないファイル形式です(${ext})。PNGまたはJPGのみ登録できます。`);
    return { filePath, ok: false, errors, warnings };
  }

  if (stat.size > config.maxImageBytes) {
    errors.push(
      `ファイルサイズが上限(15MB)を超えています(${(stat.size / 1024 / 1024).toFixed(1)}MB)。`
    );
  }

  let metadata;
  try {
    metadata = await sharp(filePath).metadata();
  } catch (error) {
    errors.push('画像として読み込めませんでした。ファイルが破損している可能性があります。');
    return { filePath, ok: false, errors, warnings };
  }

  if (!ALLOWED_FORMATS.has(metadata.format)) {
    errors.push(`対応していない画像形式です(検出形式: ${metadata.format || '不明'})。`);
  }

  const hasAlpha = Boolean(metadata.hasAlpha);
  const density = metadata.density || null;

  if (itemKey && recommendedSizes[itemKey]) {
    const rec = recommendedSizes[itemKey];
    if (metadata.width < rec.widthPx || metadata.height < rec.heightPx) {
      warnings.push(
        `推奨サイズ(${rec.label}: ${rec.widthPx}x${rec.heightPx}px)より小さいため、印刷時に拡大され画質が粗くなる、` +
          `または印刷範囲に対して余白が不足する可能性があります。`
      );
    }
    const recRatio = rec.widthPx / rec.heightPx;
    const imgRatio = metadata.width / metadata.height;
    if (Math.abs(recRatio - imgRatio) / recRatio > 0.15) {
      warnings.push(
        '推奨の縦横比と大きく異なります。配置時に端が切れる、または余白が大きくなる可能性があります。'
      );
    }
  } else if (itemKey) {
    warnings.push(
      `「${itemKey}」の推奨画像サイズは未登録です。SUZURI公式ヘルプ(${recommendedSizes._source})でご確認ください。`
    );
  }

  if (!hasAlpha && metadata.format === 'png') {
    warnings.push('透過情報がないPNGです。背景色を確認してください。');
  }

  return {
    filePath,
    ok: errors.length === 0,
    errors,
    warnings,
    fileSizeBytes: stat.size,
    format: metadata.format,
    width: metadata.width,
    height: metadata.height,
    hasAlpha,
    density,
  };
}

module.exports = { inspectImage, sha256File, ALLOWED_EXTENSIONS };
