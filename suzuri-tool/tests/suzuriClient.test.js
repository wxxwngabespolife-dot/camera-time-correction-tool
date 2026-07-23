'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../server/config');

config.suzuriAccessToken = 'test-token';
const suzuriClient = require('../server/suzuriClient');

function jsonResponse(status, body, headers = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: {
      get: (name) => headers[name.toLowerCase()] || null,
    },
    text: async () => JSON.stringify(body),
  };
}

test('トークン未設定なら日本語エラーで即座に失敗する', async () => {
  const original = config.suzuriAccessToken;
  config.suzuriAccessToken = '';
  await assert.rejects(() => suzuriClient.getUser(), /アクセストークンが設定されていません/);
  config.suzuriAccessToken = original;
});

test('正常応答時はデータとレート制限情報を返す', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () =>
    jsonResponse(200, { id: 1, name: 'tester' }, { 'x-ratelimit-remaining': '99' });
  try {
    const result = await suzuriClient.getUser();
    assert.equal(result.data.name, 'tester');
    assert.equal(result.rateLimit.remaining, '99');
  } finally {
    global.fetch = originalFetch;
  }
});

test('401応答は日本語の認証エラーメッセージになる', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => jsonResponse(401, { message: 'unauthorized' });
  try {
    await assert.rejects(() => suzuriClient.getUser(), /認証に失敗/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('429は指数バックオフで再試行し、最終的に成功する', async () => {
  const originalFetch = global.fetch;
  let callCount = 0;
  global.fetch = async () => {
    callCount += 1;
    if (callCount < 2) return jsonResponse(429, { message: 'rate limited' });
    return jsonResponse(200, { id: 2, name: 'retried' });
  };
  try {
    const result = await suzuriClient.getUser();
    assert.equal(callCount, 2);
    assert.equal(result.data.name, 'retried');
  } finally {
    global.fetch = originalFetch;
  }
});
