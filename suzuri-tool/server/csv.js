'use strict';

const CSV_COLUMNS = [
  'file_name',
  'title',
  'description',
  'price',
  'items',
  'resize_mode',
  'publish',
  'rights_confirmed',
];

function parseCsv(text) {
  const rows = tokenizeCsv(text);
  if (rows.length === 0) return [];
  const header = rows[0].map((cell) => cell.trim());
  const records = [];
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (row.length === 1 && row[0] === '') continue; // 空行スキップ
    const record = {};
    header.forEach((col, index) => {
      record[col] = row[index] !== undefined ? row[index] : '';
    });
    records.push(normalizeRecord(record));
  }
  return records;
}

function normalizeRecord(record) {
  return {
    file_name: (record.file_name || '').trim(),
    title: (record.title || '').trim(),
    description: (record.description || '').trim(),
    price: record.price !== '' && record.price !== undefined ? Number(record.price) : null,
    items: (record.items || '')
      .split(/[|;,]/)
      .map((s) => s.trim())
      .filter(Boolean),
    resize_mode: (record.resize_mode || '').trim() || 'contain',
    publish: parseBoolCell(record.publish),
    rights_confirmed: parseBoolCell(record.rights_confirmed),
  };
}

function parseBoolCell(value) {
  if (value === undefined || value === null) return false;
  return String(value).trim().toLowerCase() === 'true';
}

function tokenizeCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < normalized.length; i += 1) {
    const char = normalized[i];
    if (inQuotes) {
      if (char === '"') {
        if (normalized[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

function escapeCell(value) {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function writeCsv(columns, records) {
  const lines = [columns.join(',')];
  for (const record of records) {
    lines.push(columns.map((col) => escapeCell(record[col])).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

module.exports = { CSV_COLUMNS, parseCsv, writeCsv };
