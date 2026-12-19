// scripts/repair-facts.mjs —— 修复 dsh-memory 台账事实行的结构缺陷（可重复执行，幂等）。
// 病灶：历史写入绕过了 nebula add，直接 append JSONL，导致
//   1) tags 写成逗号分隔字符串 → lib/index.js doSearch 抛 TypeError、doStats 标签被按字符拆散；
//   2) id 写成 "f-xxx" 字符串甚至字面量 NaN → id 非数值、重复、nextId 取不到；
//   3) 同一事实被追加两次（文本完全重复或详略两版）→ 台账重复流水。
// 改法：tags 归一为数组；非数值 id 依文件顺序重编为递增数字 id；删除完全重复行与同源冗余行；
//       文本/ts/source 原样保留（只修结构，不改内容）。写前备份，写后读回校验。
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const factsFile = join(repo, 'data', 'facts.jsonl')

const normalizeTags = (v) => {
  if (Array.isArray(v)) return v.map((t) => String(t).trim()).filter(Boolean)
  if (typeof v === 'string') return v.split(',').map((s) => s.trim()).filter(Boolean)
  return []
}

// 冗余判定：同一 source + 同一主题前缀，且短版文本被长版文本覆盖 → 保留长版
const isRedundant = (a, b) => {
  if (a.source !== b.source) return false
  const short = a.text.length <= b.text.length ? a : b
  const long = short === a ? b : a
  if (long.text.length - short.text.length < 40) return false
  // 同一来源、开头 25 字一致（同一主题的详略两版）→ 只留长版
  return short.text.slice(0, 25) === long.text.slice(0, 25)
}

const raw = readFileSync(factsFile, 'utf8').split('\n').filter(Boolean)
const rows = raw.map((l) => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)

// 1) 完全重复文本 → 只留第一条
const seenText = new Set()
const afterExactDup = rows.filter((r) => {
  const k = (r.text || '').trim()
  if (seenText.has(k)) return false
  seenText.add(k)
  return true
})

// 2) 同源冗余（详略两版）→ 留长版
const kept = []
for (const r of afterExactDup) {
  const i = kept.findIndex((k) => isRedundant(k, r))
  if (i >= 0) { if (r.text.length > kept[i].text.length) kept[i] = r; continue }
  kept.push(r)
}

// 3) id 归一：非数值 id 依文件顺序重编为递增数字 id
const numericIds = kept.filter((r) => typeof r.id === 'number' && Number.isInteger(r.id) && r.id > 0).map((r) => r.id)
const dupNum = numericIds.filter((v, i) => numericIds.indexOf(v) !== i)
if (dupNum.length) throw new Error('数字 id 本身有重复，需人工处理: ' + [...new Set(dupNum)].join(','))
let next = Math.max(0, ...numericIds) + 1
const used = new Set(numericIds)
const out = kept.map((r) => {
  const tags = normalizeTags(r.tags)
  // 合法数字 id 原样保留（不改既有事实的 id，避免外部引用失效）
  if (typeof r.id === 'number' && Number.isInteger(r.id) && r.id > 0) {
    return { id: r.id, ts: r.ts, text: r.text, source: r.source, tags }
  }
  // 非数值 id（'f-p6-001' / 'f-p8-NaN' / 'f-p9-932'）按文件顺序重编为递增数字 id
  while (used.has(next)) next++
  used.add(next)
  return { id: next++, ts: r.ts, text: r.text, source: r.source, tags }
})

const before = rows.length
const backup = factsFile + '.bak-repair'
if (existsSync(factsFile)) copyFileSync(factsFile, backup)
writeFileSync(factsFile, out.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8')

// 写后读回校验
const check = readFileSync(factsFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const ids = check.map((r) => r.id)
const dupIds = ids.filter((v, i) => ids.indexOf(v) !== i)
const gaps = []
for (let i = 1; i <= Math.max(...ids); i++) if (!ids.includes(i)) gaps.push(i)
const badTags = check.filter((r) => !Array.isArray(r.tags))
console.log(JSON.stringify({
  before, after: check.length, removed: before - check.length,
  maxId: Math.max(...ids), dupIds: [...new Set(dupIds)], gaps, badTags: badTags.length,
  backup
}, null, 2))