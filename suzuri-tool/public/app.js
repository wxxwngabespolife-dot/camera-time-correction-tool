'use strict';

const state = {
  currentStep: 1,
  images: [], // {filePath, fileName, inspection, selected, title, description, rights, ai}
  items: [], // from GET /api/items
  itemConfig: {}, // itemId -> {resizeMode, exemplaryItemVariantId, variants:[]}
  selectedItemIds: new Set(),
  basePrice: 500,
  autoPublish: false,
};

const STORAGE_KEY = 'suzuri-tool-state-v1';

function escapeHtml(str) {
  return String(str === undefined || str === null ? '' : str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: options.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...options,
  });
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json() : null;
  if (!res.ok) {
    throw new Error((data && data.error) || `通信エラー(status ${res.status})`);
  }
  return data;
}

function saveToLocalStorage() {
  const snapshot = {
    images: state.images,
    basePrice: state.basePrice,
    selectedItemIds: Array.from(state.selectedItemIds),
    itemConfig: state.itemConfig,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  alert('保存しました。');
}

function loadFromLocalStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const snapshot = JSON.parse(raw);
    state.images = snapshot.images || [];
    state.basePrice = snapshot.basePrice || 500;
    state.selectedItemIds = new Set(snapshot.selectedItemIds || []);
    state.itemConfig = snapshot.itemConfig || {};
  } catch (error) {
    console.warn('保存データの読み込みに失敗しました', error);
  }
}

function showStep(n) {
  state.currentStep = n;
  document.querySelectorAll('.panel').forEach((el) => {
    el.hidden = Number(el.dataset.panel) !== n;
  });
  document.querySelectorAll('.step-btn').forEach((el) => {
    el.classList.toggle('active', Number(el.dataset.step) === n);
  });
}

document.querySelectorAll('.step-btn').forEach((btn) => {
  btn.addEventListener('click', () => showStep(Number(btn.dataset.step)));
});

// ---------- 接続状態 ----------
async function refreshConnStatus() {
  const el = document.getElementById('connStatus');
  try {
    const status = await api('/auth/status');
    if (status.connected) {
      el.textContent = `SUZURI接続中: ${status.user.displayName || status.user.name}さん`;
    } else {
      el.textContent = `未接続: ${status.message}`;
    }
  } catch (error) {
    el.textContent = `接続確認エラー: ${error.message}`;
  }
}

// ---------- STEP 1: 画像選択 ----------
function inspectionBadge(img) {
  if (!img.inspection) return '<span class="status-warn">未検査</span>';
  if (!img.inspection.ok) {
    return `<span class="status-error">エラー: ${escapeHtml((img.inspection.errors || []).join(' / '))}</span>`;
  }
  if ((img.inspection.warnings || []).length > 0) {
    return `<span class="status-warn">警告: ${escapeHtml(img.inspection.warnings.join(' / '))}</span>`;
  }
  return '<span class="status-ok">OK</span>';
}

function renderImageTable() {
  const tbody = document.querySelector('#imageTable tbody');
  tbody.innerHTML = state.images
    .map((img, idx) => {
      const insp = img.inspection || {};
      const size = insp.fileSizeBytes ? `${(insp.fileSizeBytes / 1024 / 1024).toFixed(2)}MB` : '-';
      const dim = insp.width ? `${insp.width}x${insp.height}px` : '-';
      const alpha = insp.hasAlpha === undefined ? '-' : insp.hasAlpha ? 'あり' : 'なし';
      return `<tr>
        <td><input type="checkbox" data-idx="${idx}" class="imgSelect" ${img.selected ? 'checked' : ''} /></td>
        <td>${escapeHtml(img.fileName)}</td>
        <td>${size}</td>
        <td>${dim}</td>
        <td>${alpha}</td>
        <td>${inspectionBadge(img)}</td>
      </tr>`;
    })
    .join('');
  tbody.querySelectorAll('.imgSelect').forEach((cb) => {
    cb.addEventListener('change', () => {
      state.images[Number(cb.dataset.idx)].selected = cb.checked;
    });
  });
}

function mergeImages(newFiles) {
  for (const f of newFiles) {
    const existingIdx = state.images.findIndex((i) => i.filePath === f.filePath);
    const record = {
      filePath: f.filePath,
      fileName: f.fileName,
      inspection: f,
      selected: f.ok !== false,
      title: '',
      description: '',
      rights: {
        copyright: false, trademark: false, portrait: false, publicity: false,
        similar: false, aiGenerated: false, aiService: '', aiCommercialOk: '不明',
      },
      ai: null,
    };
    if (existingIdx >= 0) {
      record.title = state.images[existingIdx].title;
      record.description = state.images[existingIdx].description;
      record.rights = state.images[existingIdx].rights;
      record.selected = state.images[existingIdx].selected;
      state.images[existingIdx] = record;
    } else {
      state.images.push(record);
    }
  }
  renderImageTable();
}

document.getElementById('btnPickFiles').addEventListener('click', () => {
  document.getElementById('fileInput').click();
});

async function uploadFiles(fileList) {
  const formData = new FormData();
  for (const file of fileList) formData.append('images', file);
  const result = await api('/images/upload', { method: 'POST', body: formData });
  mergeImages(result.files);
}

document.getElementById('fileInput').addEventListener('change', (e) => {
  if (e.target.files.length > 0) uploadFiles(e.target.files);
});

const dropzone = document.getElementById('dropzone');
dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('dragover');
  if (e.dataTransfer.files.length > 0) uploadFiles(e.dataTransfer.files);
});

document.getElementById('btnScanFolder').addEventListener('click', async () => {
  const folderPath = document.getElementById('folderPath').value.trim();
  if (!folderPath) return alert('フォルダのパスを入力してください。');
  try {
    const result = await api('/images/scan', { method: 'POST', body: JSON.stringify({ folderPath }) });
    mergeImages(result.files);
  } catch (error) {
    alert(`フォルダ読み込みエラー: ${error.message}`);
  }
});

document.getElementById('csvInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const formData = new FormData();
  formData.append('file', file);
  try {
    const result = await api('/csv/import', { method: 'POST', body: formData });
    applyCsvRecords(result.records);
  } catch (error) {
    alert(`CSV読み込みエラー: ${error.message}`);
  }
});

function applyCsvRecords(records) {
  for (const rec of records) {
    const img = state.images.find((i) => i.fileName === rec.file_name);
    if (!img) {
      console.warn(`CSVのfile_nameに一致する画像が見つかりません: ${rec.file_name}`);
      continue;
    }
    img.title = rec.title || img.title;
    img.description = rec.description || img.description;
    img.csvPrice = rec.price;
    img.csvItems = rec.items;
    img.csvResizeMode = rec.resize_mode;
    img.csvPublish = rec.publish;
    img.rights.copyright = rec.rights_confirmed;
    img.rights.trademark = rec.rights_confirmed;
    img.rights.portrait = rec.rights_confirmed;
    img.rights.publicity = rec.rights_confirmed;
  }
  renderImageTable();
  alert(`CSVから${records.length}件の設定を反映しました。`);
}

document.getElementById('save1').addEventListener('click', saveToLocalStorage);
document.getElementById('next1').addEventListener('click', async () => {
  if (state.items.length === 0) await loadItems();
  renderTitleTable();
  showStep(2);
});

// ---------- STEP 2: 商品・トリブン設定 ----------
async function loadItems(forceRefresh = false) {
  const result = await api(`/items${forceRefresh ? '?refresh=1' : ''}`);
  state.items = result.items;
  if (state.selectedItemIds.size === 0) {
    const guess = state.items.find(
      (it) => /tシャツ|tshirt/i.test(it.humanizeName || '') || /tshirt/i.test(it.name || '')
    );
    if (guess) state.selectedItemIds.add(guess.id);
  }
  renderItemList();
}

async function onItemCheckChange(item, checked) {
  if (checked) {
    state.selectedItemIds.add(item.id);
    if (!state.itemConfig[item.id]) {
      state.itemConfig[item.id] = { resizeMode: 'contain', exemplaryItemVariantId: null, variants: [] };
      try {
        const result = await api(`/items/${item.id}/variants`);
        state.itemConfig[item.id].variants = result.variants || [];
        const exemplary = state.itemConfig[item.id].variants.find((v) => v.exemplary) || state.itemConfig[item.id].variants[0];
        if (exemplary) state.itemConfig[item.id].exemplaryItemVariantId = exemplary.id;
      } catch (error) {
        console.warn('バリエーション取得に失敗', error);
      }
    }
  } else {
    state.selectedItemIds.delete(item.id);
  }
  renderItemList();
}

function renderItemList() {
  const container = document.getElementById('itemList');
  container.innerHTML = state.items
    .map((item) => {
      const checked = state.selectedItemIds.has(item.id);
      const cfg = state.itemConfig[item.id];
      let extra = '';
      if (checked && cfg) {
        const colorOptions = (cfg.variants || [])
          .filter((v, i, arr) => arr.findIndex((x) => x.color && v.color && x.color.id === v.color.id) === i)
          .map((v) => `<option value="${v.id}" ${v.id === cfg.exemplaryItemVariantId ? 'selected' : ''}>${escapeHtml(v.color ? v.color.displayName : '標準')}</option>`)
          .join('');
        extra = `
          <select data-item-id="${item.id}" class="colorSelect">${colorOptions}</select>
          <select data-item-id="${item.id}" class="resizeSelect">
            <option value="contain" ${cfg.resizeMode === 'contain' ? 'selected' : ''}>contain(全体を収める)</option>
            <option value="cover" ${cfg.resizeMode === 'cover' ? 'selected' : ''}>cover(全体を覆う)</option>
          </select>`;
      }
      return `<label>
        <input type="checkbox" class="itemCheck" data-item-id="${item.id}" ${checked ? 'checked' : ''} />
        ${escapeHtml(item.humanizeName || item.name)}(参考最低価格: ${item.minPriceWithTax || '-'}円)
      </label>${extra}<br/>`;
    })
    .join('');

  container.querySelectorAll('.itemCheck').forEach((cb) => {
    const item = state.items.find((it) => it.id === Number(cb.dataset.itemId));
    cb.addEventListener('change', () => onItemCheckChange(item, cb.checked));
  });
  container.querySelectorAll('.colorSelect').forEach((sel) => {
    sel.addEventListener('change', () => {
      state.itemConfig[Number(sel.dataset.itemId)].exemplaryItemVariantId = Number(sel.value);
    });
  });
  container.querySelectorAll('.resizeSelect').forEach((sel) => {
    sel.addEventListener('change', () => {
      state.itemConfig[Number(sel.dataset.itemId)].resizeMode = sel.value;
    });
  });
}

document.getElementById('btnRefreshItems').addEventListener('click', () => loadItems(true));
document.getElementById('basePrice').addEventListener('change', (e) => {
  state.basePrice = Number(e.target.value) || 0;
});

function selectedItemLabel() {
  const first = state.items.find((it) => state.selectedItemIds.has(it.id));
  return first ? (first.humanizeName || first.name) : '';
}

function renderTitleTable() {
  const tbody = document.querySelector('#titleTable tbody');
  const rows = state.images
    .map((img, idx) => {
      if (!img.selected) return '';
      return `<tr data-idx="${idx}">
        <td>${escapeHtml(img.fileName)}</td>
        <td><input type="text" class="titleInput" data-idx="${idx}" value="${escapeHtml(img.title)}" /></td>
        <td><textarea class="descInput" data-idx="${idx}">${escapeHtml(img.description)}</textarea></td>
        <td><button class="btn aiBtn" data-idx="${idx}">AI候補生成</button></td>
        <td class="warnCell" data-idx="${idx}"></td>
      </tr>`;
    })
    .join('');
  tbody.innerHTML = rows;

  tbody.querySelectorAll('.titleInput').forEach((el) => {
    el.addEventListener('change', () => { state.images[Number(el.dataset.idx)].title = el.value; });
  });
  tbody.querySelectorAll('.descInput').forEach((el) => {
    el.addEventListener('change', () => { state.images[Number(el.dataset.idx)].description = el.value; });
  });
  tbody.querySelectorAll('.aiBtn').forEach((btn) => {
    btn.addEventListener('click', () => generateAiText(Number(btn.dataset.idx)));
  });
}

async function generateAiText(idx) {
  const img = state.images[idx];
  try {
    const result = await api('/ai/generate-text', {
      method: 'POST',
      body: JSON.stringify({ fileName: img.fileName, itemLabel: selectedItemLabel(), keywords: [] }),
    });
    img.title = result.title;
    img.description = result.description;
    img.ai = result;
    renderTitleTable();
    const warnCell = document.querySelector(`.warnCell[data-idx="${idx}"]`);
    if (warnCell) warnCell.textContent = (result.warnings || []).join(' / ') || (result.source === 'template' ? '(簡易テンプレート生成)' : '');
  } catch (error) {
    alert(`AI生成エラー: ${error.message}`);
  }
}

document.getElementById('btnAiAll').addEventListener('click', async () => {
  for (const [idx, img] of state.images.entries()) {
    if (img.selected) await generateAiText(idx);
  }
});

document.getElementById('save2').addEventListener('click', saveToLocalStorage);
document.getElementById('back2').addEventListener('click', () => showStep(1));
document.getElementById('next2').addEventListener('click', () => { renderRightsTable(); showStep(3); });

// ---------- STEP 3: 権利確認 ----------
function renderRightsTable() {
  const tbody = document.querySelector('#rightsTable tbody');
  tbody.innerHTML = state.images
    .filter((img) => img.selected)
    .map((img) => {
      const idx = state.images.indexOf(img);
      const r = img.rights;
      const chk = (key) => `<input type="checkbox" class="rightsChk" data-idx="${idx}" data-key="${key}" ${r[key] ? 'checked' : ''} />`;
      return `<tr>
        <td>${escapeHtml(img.fileName)}</td>
        <td>${chk('copyright')}</td>
        <td>${chk('trademark')}</td>
        <td>${chk('portrait')}</td>
        <td>${chk('publicity')}</td>
        <td>${chk('similar')}</td>
        <td>${chk('aiGenerated')}</td>
        <td><input type="text" class="aiServiceInput" data-idx="${idx}" value="${escapeHtml(r.aiService)}" placeholder="例: Midjourney" /></td>
        <td>
          <select class="aiCommercialSelect" data-idx="${idx}">
            <option value="不明" ${r.aiCommercialOk === '不明' ? 'selected' : ''}>不明</option>
            <option value="はい" ${r.aiCommercialOk === 'はい' ? 'selected' : ''}>はい(商用利用可)</option>
            <option value="いいえ" ${r.aiCommercialOk === 'いいえ' ? 'selected' : ''}>いいえ</option>
          </select>
        </td>
      </tr>`;
    })
    .join('');

  tbody.querySelectorAll('.rightsChk').forEach((cb) => {
    cb.addEventListener('change', () => {
      state.images[Number(cb.dataset.idx)].rights[cb.dataset.key] = cb.checked;
    });
  });
  tbody.querySelectorAll('.aiServiceInput').forEach((el) => {
    el.addEventListener('change', () => { state.images[Number(el.dataset.idx)].rights.aiService = el.value; });
  });
  tbody.querySelectorAll('.aiCommercialSelect').forEach((el) => {
    el.addEventListener('change', () => { state.images[Number(el.dataset.idx)].rights.aiCommercialOk = el.value; });
  });
}

document.getElementById('save3').addEventListener('click', saveToLocalStorage);
document.getElementById('back3').addEventListener('click', () => showStep(2));
document.getElementById('next3').addEventListener('click', () => showStep(4));

// ---------- entries構築(共通) ----------
function buildEntries({ onlyFirst = false } = {}) {
  const selectedItems = state.items.filter((it) => state.selectedItemIds.has(it.id));
  const itemPayload = selectedItems.map((it) => ({
    id: it.id,
    name: it.name,
    label: it.humanizeName || it.name,
    resizeMode: (state.itemConfig[it.id] || {}).resizeMode || 'contain',
    exemplaryItemVariantId: (state.itemConfig[it.id] || {}).exemplaryItemVariantId,
  }));

  let entries = state.images
    .filter((img) => img.selected)
    .map((img) => ({
      filePath: img.filePath,
      title: img.title,
      description: img.description,
      price: state.basePrice,
      publish: false,
      rights_confirmed: Boolean(img.rights.copyright && img.rights.trademark && img.rights.portrait && img.rights.publicity),
      rights_copyright_ok: img.rights.copyright,
      rights_trademark_ok: img.rights.trademark,
      rights_portrait_ok: img.rights.portrait,
      rights_publicity_ok: img.rights.publicity,
      similar_to_existing_ip: img.rights.similar,
      ai_generated: img.rights.aiGenerated,
      ai_service_name: img.rights.aiService,
      ai_commercial_use_allowed: img.rights.aiCommercialOk,
      aiMeta: img.ai,
      items: itemPayload,
    }));

  if (onlyFirst) {
    entries = entries.slice(0, 1).map((e) => ({ ...e, items: e.items.slice(0, 1) }));
  }
  return entries;
}

// ---------- STEP 4: ドライラン ----------
function actionLabel(action) {
  const map = {
    create: ['status-ok', '新規登録します'],
    retry: ['status-ok', '未登録分を追加登録します'],
    'skip-duplicate': ['status-skip', '登録済みのためスキップ'],
    'blocked-rights': ['status-error', '権利確認未完了のためスキップ'],
    'create-draft-only': ['status-warn', '下書きのみ作成(公開不可)'],
    error: ['status-error', 'エラー'],
  };
  const [cls, label] = map[action] || ['', action];
  return `<span class="${cls}">${label}</span>`;
}

document.getElementById('btnDryRun').addEventListener('click', async () => {
  const entries = buildEntries();
  if (entries.length === 0) return alert('画像が選択されていません。');
  try {
    const result = await api('/dryrun', { method: 'POST', body: JSON.stringify({ entries }) });
    const tbody = document.querySelector('#dryRunTable tbody');
    tbody.innerHTML = result.rows
      .map(
        (row) => `<tr>
          <td>${escapeHtml(row.fileName)}</td>
          <td>${escapeHtml(row.itemLabel || '')}</td>
          <td>${escapeHtml(row.title)}</td>
          <td>${escapeHtml(row.description)}</td>
          <td>${row.price !== undefined ? row.price + '円' : ''}</td>
          <td>${actionLabel(row.action)}</td>
          <td>${escapeHtml(row.reason || '')}</td>
        </tr>`
      )
      .join('');
  } catch (error) {
    alert(`ドライランエラー: ${error.message}`);
  }
});

document.getElementById('back4').addEventListener('click', () => showStep(3));
document.getElementById('next4').addEventListener('click', async () => {
  await refreshTestStatus();
  showStep(5);
});

// ---------- STEP 5: 非公開登録 ----------
async function refreshTestStatus() {
  const stateResult = await api('/state');
  const passed = Boolean(stateResult.testPassedAt);
  document.getElementById('testStatus').textContent = passed
    ? `テスト登録済みです(${stateResult.testPassedAt})。一括登録が利用できます。`
    : 'まだテスト登録が完了していません。先に「テスト登録」を実行してください。';
  document.getElementById('btnBulkRegister').disabled = !passed;
}

function appendLog(text) {
  const box = document.getElementById('registerLog');
  box.textContent += `${text}\n`;
  box.scrollTop = box.scrollHeight;
}

function logResults(results) {
  for (const r of results) {
    appendLog(`[${r.status}] ${r.fileName || ''} / ${r.itemName || r.itemLabel || ''} ${r.reason ? '- ' + r.reason : ''}`);
  }
}

document.getElementById('btnTestRegister').addEventListener('click', async () => {
  const entries = buildEntries({ onlyFirst: true });
  if (entries.length === 0) return alert('画像が選択されていません。');
  if (!confirm('画像1枚・商品1種類を「非公開」で登録します。よろしいですか?')) return;
  try {
    const result = await api('/register', { method: 'POST', body: JSON.stringify({ entries, testMode: true }) });
    logResults(result.results);
    await refreshTestStatus();
  } catch (error) {
    appendLog(`エラー: ${error.message}`);
  }
});

document.getElementById('btnBulkRegister').addEventListener('click', async () => {
  const entries = buildEntries();
  if (entries.length === 0) return alert('画像が選択されていません。');
  if (!confirm(`${entries.length}件の画像を「非公開」で一括登録します。よろしいですか?`)) return;
  try {
    const result = await api('/register', { method: 'POST', body: JSON.stringify({ entries, testMode: false }) });
    logResults(result.results);
  } catch (error) {
    appendLog(`エラー: ${error.message}`);
  }
});

document.getElementById('btnRetryFailed').addEventListener('click', async () => {
  try {
    const result = await api('/retry-failed', { method: 'POST', body: JSON.stringify({}) });
    if (result.results.length === 0) appendLog('再試行対象の失敗はありません。');
    logResults(result.results);
  } catch (error) {
    appendLog(`エラー: ${error.message}`);
  }
});

document.getElementById('back5').addEventListener('click', () => showStep(4));
document.getElementById('next5').addEventListener('click', () => { loadHistory(); showStep(6); });

// ---------- STEP 6: 登録結果 ----------
async function publishRow(productId) {
  const phrase = prompt('本当に公開する場合のみ「公開する」と入力してください。');
  if (phrase === null) return;
  try {
    await api('/publish', { method: 'POST', body: JSON.stringify({ productId, confirmPhrase: phrase }) });
    alert('公開しました。');
    loadHistory();
  } catch (error) {
    alert(`公開エラー: ${error.message}`);
  }
}
window.publishRow = publishRow;

async function loadHistory() {
  const result = await api('/history');
  const tbody = document.querySelector('#historyTable tbody');
  tbody.innerHTML = result.entries
    .slice()
    .reverse()
    .map((e) => {
      let publishCell = '<span class="hint">AUTO_PUBLISH=false</span>';
      if (state.autoPublish && e.status === 'success') {
        publishCell = `<button class="btn" onclick="publishRow(${JSON.stringify(e.productId)})">公開する</button>`;
      } else if (e.status === 'published') {
        publishCell = '<span class="status-ok">公開済み</span>';
      }
      return `<tr>
        <td>${escapeHtml(e.updatedAt)}</td>
        <td>${escapeHtml(e.fileName)}</td>
        <td>${escapeHtml(e.itemLabel || e.itemName)}</td>
        <td>${escapeHtml(e.status)}</td>
        <td>${escapeHtml(e.materialId)}</td>
        <td>${escapeHtml(e.productId)}</td>
        <td>${e.productUrl ? `<a href="${escapeHtml(e.productUrl)}" target="_blank" rel="noopener">開く</a>` : ''}</td>
        <td>${escapeHtml(e.reason || '')}</td>
        <td>${publishCell}</td>
      </tr>`;
    })
    .join('');
}

document.getElementById('btnRefreshHistory').addEventListener('click', loadHistory);
document.getElementById('back6').addEventListener('click', () => showStep(5));

// ---------- 初期化 ----------
(async function init() {
  loadFromLocalStorage();
  renderImageTable();
  await refreshConnStatus();
  try {
    const cfg = await api('/config');
    state.autoPublish = cfg.autoPublish;
  } catch (error) {
    console.warn('config取得失敗', error);
  }
  showStep(1);
})();
