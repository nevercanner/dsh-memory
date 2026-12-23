// lib/autotrim.mjs —— MEMORY.md 自动瘦身（L4 原则层维护，MOIR 适配）
// 坑注册表 data/pitfalls.jsonl 是唯一事实源；MEMORY.md 由它确定性重生成（勿手改）。
// 触发：nebula add 每累计 TRIM_THRESHOLD 条事实自动 regenerate；手动 action=autotrim。

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
export const trimThreshold = () => Number(process.env.DSH_MEMORY_TRIM_THRESHOLD) || 100

// 解析 MEMORY.md 的「- **坑名**：病灶 → 改法」行 → registry 记录（--seed 迁移用）
export function parseMemory(text) {
  const rows = []
  let section = ''
  for (const line of String(text || '').split('\n')) {
    const h = line.match(/^##\s+(.+)$/)
    if (h) { section = h[1].trim(); continue }
    const m = line.match(/^-\s+\*\*(.+?)\*\*[：:]?\s*(.+?)\s*→\s*(.+)$/)
    if (m) rows.push({ topic: m[1].trim(), section, rootCause: m[2].trim(), fix: m[3].trim().replace(/[。；;]\s*$/, ''), since: '', status: 'active' })
  }
  return rows
}

// registry → MEMORY.md 正文（确定性重生成）
export function buildMemoryBody(rows) {
  const bySection = {}
  for (const r of rows) (bySection[r.section || '其他'] = bySection[r.section || '其他'] || []).push(r)
  const lines = [
    '# 已知坑（开工前读）', '',
    '> L4 原则层（MOIR 五层记忆适配）：只记新根因，同类合并；单条 = 病灶 → 改法。',
    '> 本文件由 scripts/autotrim.mjs 从 data/pitfalls.jsonl 自动生成，**勿手改**；新增坑走 nebula action=pitfall。', '',
    `> 共 ${rows.length} 条坑，生成于 ${new Date().toISOString().slice(0, 10)}。`, '',
  ]
  for (const [sec, items] of Object.entries(bySection)) {
    lines.push(`## ${sec}`, '')
    for (const r of items) lines.push(`- **${r.topic}**：${r.rootCause} → ${r.fix}`)
    lines.push('')
  }
  return lines.join('\n')
}

export function loadPitfalls(dir = pkgRoot) {
  const p = join(dir, 'data', 'pitfalls.jsonl')
  if (!existsSync(p)) return []
  return readFileSync(p, 'utf8').split('\n').filter(Boolean)
    .map((l) => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
}

// 新增/更新一条坑：同 topic 合并（rootCause/fix 取新值，since 取最早）
export function upsertPitfall(topic, rootCause, fix, section = '', since = '', dir = pkgRoot) {
  if (!topic || !rootCause || !fix) return { ok: false, error: 'pitfall 需要 topic/rootCause/fix' }
  const rows = loadPitfalls(dir)
  const i = rows.findIndex((r) => r.topic === topic)
  if (i >= 0) {
    const old = rows[i]
    rows[i] = { ...old, rootCause, fix, section: section || old.section, since: old.since || since, status: 'active' }
  } else {
    rows.push({ topic, section, rootCause, fix, since: since || new Date().toISOString().slice(0, 10), status: 'active' })
  }
  mkdirSync(join(dir, 'data'), { recursive: true })
  writeFileSync(join(dir, 'data', 'pitfalls.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8')
  return { ok: true, merged: i >= 0, total: rows.length }
}

// 重生成 MEMORY.md：内容有变化才写；旧版归档为 MEMORY.archive-<stamp>.md
export function regenerate(dir = pkgRoot) {
  const rows = loadPitfalls(dir)
  if (!rows.length) return { ok: false, error: 'pitfalls.jsonl 为空——先 node scripts/autotrim.mjs --seed' }
  const memPath = join(dir, 'MEMORY.md')
  const old = existsSync(memPath) ? readFileSync(memPath, 'utf8') : ''
  const body = buildMemoryBody(rows)
  if (old === body) return { ok: true, unchanged: true, changed: false, archived: false, total: rows.length, bytes: Buffer.byteLength(body) }
  let archived = false
  if (old.trim()) {
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12)
    writeFileSync(join(dir, `MEMORY.archive-${stamp}.md`), old, 'utf8')
    archived = true
  }
  writeFileSync(memPath, body, 'utf8')
  return { ok: true, changed: true, archived, total: rows.length, bytes: Buffer.byteLength(body) }
}

// 从现有 MEMORY.md 一次性迁移出 registry（seed）
export function seedFromMemory(dir = pkgRoot) {
  const memPath = join(dir, 'MEMORY.md')
  if (!existsSync(memPath)) return { ok: false, error: 'MEMORY.md 不存在' }
  const rows = parseMemory(readFileSync(memPath, 'utf8'))
  if (!rows.length) return { ok: false, error: 'MEMORY.md 里没有可解析的「- **坑**：病灶 → 改法」行' }
  mkdirSync(join(dir, 'data'), { recursive: true })
  writeFileSync(join(dir, 'data', 'pitfalls.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8')
  return { ok: true, seeded: rows.length }
}

// nebula add 后调用：达到阈值自动瘦身
export function trimIfDue(total, dir = pkgRoot) {
  if (total <= 0 || total % trimThreshold() !== 0) return null
  return regenerate(dir)
}
