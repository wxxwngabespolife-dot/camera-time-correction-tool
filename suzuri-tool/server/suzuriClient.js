'use strict';

const config = require('./config');

class SuzuriApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'SuzuriApiError';
    this.status = status;
    this.body = body;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 429 / 一時的な 5xx を指数バックオフで再試行するSUZURI APIクライアント。
 * アクセストークンはヘッダーにのみ載せ、ログや戻り値に含めない。
 */
async function suzuriRequest(method, pathname, { query, body, maxRetries = 4 } = {}) {
  if (!config.suzuriAccessToken) {
    throw new SuzuriApiError(
      'SUZURIのアクセストークンが設定されていません。.envのSUZURI_ACCESS_TOKENを確認してください。',
      0,
      null
    );
  }

  const url = new URL(config.suzuriApiBase + pathname);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }
  }

  let attempt = 0;
  for (;;) {
    let response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${config.suzuriAccessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (networkError) {
      if (attempt >= maxRetries) {
        throw new SuzuriApiError(
          `SUZURIへの接続に失敗しました(ネットワークエラー): ${networkError.message}`,
          0,
          null
        );
      }
      await sleep(backoffMs(attempt));
      attempt += 1;
      continue;
    }

    const rateLimit = {
      limit: response.headers.get('x-ratelimit-limit'),
      remaining: response.headers.get('x-ratelimit-remaining'),
      reset: response.headers.get('x-ratelimit-reset'),
    };

    if (response.status === 429 || (response.status >= 500 && response.status < 600)) {
      if (attempt >= maxRetries) {
        const text = await safeText(response);
        throw new SuzuriApiError(
          statusMessage(response.status, text),
          response.status,
          text
        );
      }
      const retryAfterHeader = response.headers.get('retry-after');
      const waitMs = retryAfterHeader
        ? Number(retryAfterHeader) * 1000
        : backoffMs(attempt);
      await sleep(waitMs);
      attempt += 1;
      continue;
    }

    if (response.status === 204) {
      return { data: null, rateLimit };
    }

    const text = await safeText(response);
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (parseError) {
        data = null;
      }
    }

    if (!response.ok) {
      throw new SuzuriApiError(statusMessage(response.status, text), response.status, data || text);
    }

    return { data, rateLimit };
  }
}

function backoffMs(attempt) {
  const base = 1000 * 2 ** attempt; // 1s, 2s, 4s, 8s...
  const jitter = Math.floor(Math.random() * 300);
  return base + jitter;
}

async function safeText(response) {
  try {
    return await response.text();
  } catch (error) {
    return '';
  }
}

function statusMessage(status, body) {
  if (status === 401 || status === 403) {
    return 'SUZURIの認証に失敗しました。アクセストークンの期限切れ、または権限(read/write)不足の可能性があります。';
  }
  if (status === 429) {
    return 'SUZURI APIのレート制限に達しました。しばらく待ってから再試行してください。';
  }
  if (status >= 500) {
    return 'SUZURI側で一時的なエラーが発生しました。時間を置いて再試行してください。';
  }
  if (status === 422 || status === 400) {
    return `SUZURIに送信した内容にエラーがあります(status ${status})。画像や商品設定を確認してください。`;
  }
  return `SUZURI APIエラーが発生しました(status ${status})。`;
}

module.exports = {
  SuzuriApiError,
  getUser: () => suzuriRequest('GET', '/user'),
  getItems: () => suzuriRequest('GET', '/items'),
  getItemVariants: (itemId) => suzuriRequest('GET', `/items/${itemId}/variants`),
  getProducts: (query) => suzuriRequest('GET', '/products', { query }),
  createMaterial: (body) => suzuriRequest('POST', '/materials', { body }),
  updateMaterial: (id, body) => suzuriRequest('PUT', `/materials/${id}`, { body }),
  updateProduct: (id, body) => suzuriRequest('PUT', `/products/${id}`, { body }),
  getProduct: (id) => suzuriRequest('GET', `/products/${id}`),
};
