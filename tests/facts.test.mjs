import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeTags, buildIndexBody } from '../lib/index.js'

test('normalizeTags 把逗号分隔字符串归一为数组', () => {
  assert.deepEqual(normalizeTags('a, b ,c'), ['a', 'b', 'c'])
  assert.deepEqual(normalizeTags(['a', ' b ', '']), ['a', 'b'])
  assert.deepEqual(normalizeTags(undefined), [])
  assert.deepEqual(normalizeTags(123), [])
})

test('normalizeTags 保证 tags.some 可用（历史坏数据曾导致 search 崩溃）', () => {
  const row = { id: 1, ts: '2026-01-01T00:00:00.000Z', text: 'x', source: 's', tags: 'P9,验证' }
  assert.equal(typeof row.tags, 'string')
  assert.equal((normalizeTags(row.tags) || []).some((t) => String(t).includes('P9')), true)
})

test('buildIndexBody 按 ts 日期分组且不截断文本', () => {
  const long = '长'.repeat(500)
  const body = buildIndexBody([
    { id: 2, ts: '2026-12-20T00:00:00.000Z', text: long, source: 'b', tags: [] },
    { id: 1, ts: '2026-12-19T00:00:00.000Z', text: '短', source: 'a', tags: [] },
  ])
  assert.ok(body.includes('## 2026-12-19（1 条）'))
  assert.ok(body.includes('## 2026-12-20（1 条）'))
  assert.ok(body.includes(long))
  assert.ok(body.includes('- [1] 短（a）'))
})
