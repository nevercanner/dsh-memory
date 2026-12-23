import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseMemory, buildMemoryBody, upsertPitfall, regenerate, seedFromMemory, trimIfDue } from '../lib/autotrim.mjs'

const SAMPLE = `# 已知坑（开工前读）

> L4 原则层（MOIR 五层记忆适配）：只记新根因，同类合并；单条 = 病灶 → 改法。

## 注入器
- **registry ≠ 存活**：registry 只登记注入路径 → 看 fiber state。
- **卸载器误写 disabled** 连带禁用合法同名插件 → 卸载后查 patch 残留。

## gh / GitHub 凭据
- **gh 不读 gitconfig 的 proxy**：必须设 HTTPS_PROXY → 设了 gh 全正常。
`

test('parseMemory 从 MEMORY.md 提取「- **坑**：病灶 → 改法」行', () => {
  const rows = parseMemory(SAMPLE)
  assert.equal(rows.length, 3)
  assert.equal(rows[0].topic, 'registry ≠ 存活')
  assert.equal(rows[0].rootCause, 'registry 只登记注入路径')
  assert.equal(rows[0].fix, '看 fiber state') // 尾部句号被剥掉
  assert.equal(rows[0].section, '注入器')
})

test('buildMemoryBody 按章节分组且确定性重生成', () => {
  const body = buildMemoryBody(parseMemory(SAMPLE))
  assert.ok(body.includes('## 注入器'))
  assert.ok(body.includes('- **registry ≠ 存活**：registry 只登记注入路径 → 看 fiber state'))
  assert.equal(buildMemoryBody(parseMemory(body)), body)
})

test('upsertPitfall 同 topic 合并、新 topic 新增', () => {
  const dir = mkdtempSync(join(tmpdir(), 'autotrim-'))
  let r = upsertPitfall('registry ≠ 存活', '病灶A', '改法A', '注入器', '2026-12-23', dir)
  assert.equal(r.ok, true)
  assert.equal(r.merged, false)
  assert.equal(r.total, 1)
  r = upsertPitfall('registry ≠ 存活', '病灶A2', '改法A2', '', '', dir)
  assert.equal(r.merged, true)
  assert.equal(r.total, 1) // 合并不新增
  const rows = JSON.parse(readFileSync(join(dir, 'data', 'pitfalls.jsonl'), 'utf8').split('\n')[0])
  assert.equal(rows.rootCause, '病灶A2')
  assert.equal(rows.fix, '改法A2')
  assert.equal(rows.since, '2026-12-23') // since 取最早
  r = upsertPitfall('', 'x', 'y', '', '', dir)
  assert.equal(r.ok, false)
  rmSync(dir, { recursive: true, force: true })
})

test('regenerate：空注册表报错 / 有变化归档旧版 / 无变化不写', () => {
  const dir = mkdtempSync(join(tmpdir(), 'autotrim-'))
  const empty = regenerate(dir)
  assert.equal(empty.ok, false)
  assert.match(empty.error, /pitfalls.jsonl 为空/)
  upsertPitfall('坑X', '病灶', '改法', '章节', '', dir)
  const first = regenerate(dir)
  assert.equal(first.ok, true)
  assert.equal(first.archived, false) // 首次无旧版可归档
  assert.equal(first.changed, true)
  assert.ok(existsSync(join(dir, 'MEMORY.md')))
  const second = regenerate(dir)
  assert.equal(second.ok, true)
  assert.equal(second.unchanged, true) // 幂等
  assert.equal(second.changed, false)
  upsertPitfall('坑Y', '病灶2', '改法2', '章节', '', dir)
  const third = regenerate(dir)
  assert.equal(third.archived, true) // 有变化 → 归档旧版
  assert.ok(readdirSync(dir).some((f) => f.startsWith('MEMORY.archive-')))
  const body = readFileSync(join(dir, 'MEMORY.md'), 'utf8')
  assert.ok(body.includes('坑Y'))
  rmSync(dir, { recursive: true, force: true })
})

test('seedFromMemory 从现有 MEMORY.md 迁移注册表', () => {
  const dir = mkdtempSync(join(tmpdir(), 'autotrim-'))
  writeFileSync(join(dir, 'MEMORY.md'), SAMPLE, 'utf8')
  const r = seedFromMemory(dir)
  assert.equal(r.ok, true)
  assert.equal(r.seeded, 3)
  // 迁移后 regenerate 应产出与 SAMPLE 等价的正文（标题行除外）
  const body = regenerate(dir)
  assert.equal(body.ok, true)
  assert.ok(readFileSync(join(dir, 'MEMORY.md'), 'utf8').includes('registry ≠ 存活'))
  rmSync(dir, { recursive: true, force: true })
})

test('trimIfDue 只在 facts 总数跨过阈值倍数时触发', () => {
  const dir = mkdtempSync(join(tmpdir(), 'autotrim-'))
  upsertPitfall('坑X', '病灶', '改法', '章节', '', dir)
  assert.equal(trimIfDue(150, dir), null) // 不是倍数
  assert.equal(trimIfDue(101, dir), null)
  assert.equal(trimIfDue(100, dir).ok, true) // 倍数 → 触发
  rmSync(dir, { recursive: true, force: true })
})
