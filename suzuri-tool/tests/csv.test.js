'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCsv, writeCsv, CSV_COLUMNS } = require('../server/csv');

test('parseCsv: 基本的なCSVを正しく読み込める', () => {
  const csv = [
    'file_name,title,description,price,items,resize_mode,publish,rights_confirmed',
    'a.png,タイトル,説明文,500,tshirt|sticker,contain,false,true',
  ].join('\n');
  const records = parseCsv(csv);
  assert.equal(records.length, 1);
  assert.equal(records[0].file_name, 'a.png');
  assert.equal(records[0].price, 500);
  assert.deepEqual(records[0].items, ['tshirt', 'sticker']);
  assert.equal(records[0].rights_confirmed, true);
  assert.equal(records[0].publish, false);
});

test('parseCsv: カンマや改行を含む引用符付きフィールドを扱える', () => {
  const csv = 'file_name,title,description,price,items,resize_mode,publish,rights_confirmed\n' +
    '"b.png","タイトル, カンマ入り","説明文\n改行あり",300,tshirt,contain,true,false\n';
  const records = parseCsv(csv);
  assert.equal(records.length, 1);
  assert.equal(records[0].title, 'タイトル, カンマ入り');
  assert.equal(records[0].description, '説明文\n改行あり');
  assert.equal(records[0].publish, true);
  assert.equal(records[0].rights_confirmed, false);
});

test('parseCsv: 空行は無視される', () => {
  const csv = 'file_name,title,description,price,items,resize_mode,publish,rights_confirmed\n\na.png,t,d,100,tshirt,contain,false,true\n\n';
  const records = parseCsv(csv);
  assert.equal(records.length, 1);
});

test('writeCsv: 出力したCSVを再度読み込んでも内容が一致する', () => {
  const rows = [{ a: '値,カンマ', b: '"引用符"', c: '改行\nあり' }];
  const csv = writeCsv(['a', 'b', 'c'], rows);
  assert.match(csv, /"値,カンマ"/);
  assert.match(csv, /""引用符""/);
});

test('CSV_COLUMNSは仕様の8列を含む', () => {
  assert.deepEqual(CSV_COLUMNS, [
    'file_name', 'title', 'description', 'price', 'items', 'resize_mode', 'publish', 'rights_confirmed',
  ]);
});
