import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));

test('doSearch 命中：facts 正文子串', async () => {
  const { doSearch } = await import('../lib/index.js');
  const { hits } = doSearch('注入', 20);
  assert.ok(hits.length >= 1);
  assert.ok(hits.every(h => typeof h.text === 'string' && h.text.length > 0));
  assert.ok(hits.some(h => h.kind === 'fact'));
});

test('doSearch 命中：pitfalls 正文（原缺口修复）', async () => {
  const { doSearch } = await import('../lib/index.js');
  const { hits } = doSearch('注入', 20);
  assert.ok(hits.some(h => h.kind === 'pitfall'), 'pitfalls 正文应可检索');
});

test('doSearch 多词按词切分（AND）', async () => {
  const { doSearch } = await import('../lib/index.js');
  const { hits } = doSearch('注入 失败', 20);
  assert.ok(hits.length >= 1);
  const factHits = hits.filter(h => h.kind === 'fact');
  assert.ok(factHits.length >= 1);
  assert.ok(factHits.every(h => h.text.includes('注入') && h.text.includes('失败')));
});

test('doSearch 无命中返回空 hits', async () => {
  const { doSearch } = await import('../lib/index.js');
  const { hits } = doSearch('zzz_no_such_token_zzz', 20);
  assert.deepEqual(hits, []);
});

test('doSearch 大小写不敏感', async () => {
  const { doSearch } = await import('../lib/index.js');
  const { hits } = doSearch('host', 20);
  assert.ok(hits.length >= 1);
});
