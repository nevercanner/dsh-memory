// dsh-memory —— 星云记忆（host 侧）。
// 一个操作两个调用方（user-actions 模式）：nebula 工具（agent 用）+ /dsh-memory/api（面板用）。
// 数据：facts JSONL + PRINCIPLES.md/MEMORY.md（手写）+ INDEX.md/镜像（生成）。

import { readFileSync, writeFileSync, existsSync, appendFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createReview, loadReviewState, saveReviewState } from './review.mjs'
import { upsertPitfall, regenerate, trimIfDue, seedFromMemory, loadPitfalls } from './autotrim.mjs'

export const name = 'dsh-memory'
export const inject = ['tools', 'webServer', 'systemPrompt']
// 复盘计数状态的读写出口（review.mjs 实现，这里转出便于面板/诊断直接调用）。
export { loadReviewState, saveReviewState, doSearch }

// 数据目录：默认落在插件包自身（<pkg>/data），不再写进 DSH 安装目录。
// 2026-12-13：原实现写死 D:\\deepseek\\.dsh-memory —— 插件装在 D:\\dsh-plugins 却在安装目录下建数据，
// 会干扰 DSH 更新（安装器要改写 D:\\deepseek 本身）。改成本包内 + 环境变量可覆盖。
function memoryDir() {
  if (process.env.DSH_MEMORY_DIR) return process.env.DSH_MEMORY_DIR
  // import.meta.url -> <pkg>/lib/index.js，上两级即包根
  const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
  const primary = join(pkgRoot, 'data')
  try {
    mkdirSync(primary, { recursive: true })
    return pkgRoot
  } catch {
    return join(homedir(), '.dsh', '.dsh-memory')
  }
}
const factsFile = () => join(memoryDir(), 'data', 'facts.jsonl')
// 复盘计数落盘位置：重启后从这里恢复，不再归零。
const reviewStateFile = () => join(memoryDir(), 'data', 'review-state.json')

// 事实行归一化：tags 必须是数组。历史行有写成逗号分隔字符串的（直接 append 绕过 add），
// 若不归一化，doSearch 的 (r.tags||[]).some 会抛 TypeError，doStats 会把字符串按字符拆成单字标签。
export function normalizeTags(v) {
  if (Array.isArray(v)) return v.map((t) => String(t).trim()).filter(Boolean)
  if (typeof v === 'string') return v.split(',').map((s) => s.trim()).filter(Boolean)
  return []
}
function loadFacts() {
  const p = factsFile()
  if (!existsSync(p)) return []
  return readFileSync(p, 'utf8').split('\n').filter(Boolean)
    .map((l) => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
    .map((r) => ({ ...r, tags: normalizeTags(r.tags) }))
}
function appendFact(row) {
  mkdirSync(dirname(factsFile()), { recursive: true })
  appendFileSync(factsFile(), JSON.stringify(row) + '\n')
}
function nextId(rows) { return rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1 }

function doAdd(text, source, tags) {
  if (!text || !source) return { ok: false, error: 'add 需要 text 和 source' }
  const rows = loadFacts()
  const row = { id: nextId(rows), ts: new Date().toISOString(), text, source,
    tags: tags ? String(tags).split(',').map((s) => s.trim()).filter(Boolean) : [] }
  appendFact(row)
  // MOIR L4 自动瘦身：每累计 TRIM_THRESHOLD（默认 100）条事实，重生成 MEMORY.md（内容有变化才写，旧版归档）
  const trim = trimIfDue(rows.length + 1)
  return { ok: true, id: row.id, total: rows.length + 1, ...(trim ? { trim } : {}) }
}
// L4 坑注册表：新增/合并一条坑（同 topic 覆盖更新），随后可手动 autotrim 重生成
function doPitfall(topic, rootCause, fix, section, since) {
  return upsertPitfall(topic, rootCause, fix, section, since)
}
function doAutotrim() {
  return regenerate()
}
function doSearch(query, n) {
  if (!query) return { ok: false, error: 'search 需要 query' }
  // 多词查询按空白切词、全部命中才算命中（子串必须连续的老行为会漏掉「催办 MD5」这类跨词查询）。
  // 同时搜事实与坑表（pitfalls）：开工前搜注册表的规矩要求坑表也可检索。
  const tokens = String(query).toLowerCase().split(/\s+/).filter(Boolean)
  const nCap = Math.max(1, Number(n) || 20)
  const factHits = loadFacts().filter((r) => {
    const hay = String(r.text).toLowerCase() + ' ' + (r.tags || []).join(' ')
    return tokens.every((t) => hay.includes(t))
  })
  const pitfallHits = loadPitfalls().filter((p) => {
    const hay = [p.topic, p.rootCause, p.fix].filter(Boolean).join(' ').toLowerCase()
    return tokens.every((t) => hay.includes(t))
  })
  const hits = []
    .concat(factHits.map((r) => ({ kind: 'fact', id: r.id, text: r.text ?? '', source: r.source ?? '' })))
    .concat(pitfallHits.map((p) => ({ kind: 'pitfall', id: p.topic, text: p.topic, fix: p.fix })))
    .slice(-nCap).reverse()
  return { ok: true, query, hits }
}
function doList(n) {
  const rows = loadFacts()
  return { ok: true, total: rows.length, items: rows.slice(-Math.max(1, Number(n) || 10)).reverse() }
}
function doStats() {
  const rows = loadFacts()
  const tagCount = {}
  for (const r of rows) for (const t of (r.tags || [])) tagCount[t] = (tagCount[t] || 0) + 1
  // 保持 [[tag, count], ...] 格式：旧版 client 直接按 t[1] 读，无需重启即可显示。
  const tags = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 30)
  return { ok: true, total: rows.length, tags }
}
// 索引正文生成（consolidate 唯一事实源）：按 ts 日期分组，行内不截断文本。
export function buildIndexBody(rows) {
  const byDate = {}
  for (const r of rows) { const d = String(r.ts || '').slice(0, 10) || 'unknown'; (byDate[d] = byDate[d] || []).push(r) }
  const lines = ['# 记忆索引（consolidate 自动生成，勿手改）', '', `> 共 ${rows.length} 条事实，数据文件：${factsFile()}`, '']
  for (const d of Object.keys(byDate).sort()) {
    lines.push(`## ${d}（${byDate[d].length} 条）`)
    for (const r of byDate[d]) lines.push(`- [${r.id}] ${r.text}${r.source ? `（${r.source}）` : ''}`)
    lines.push('')
  }
  return lines.join('\n')
}

// 重生成索引：包根 INDEX.md 权威 + data/INDEX.md 副本（内容一致）
export function regenerateIndex() {
  const rows = loadFacts()
  const body = buildIndexBody(rows)
  mkdirSync(memoryDir(), { recursive: true })
  writeFileSync(join(memoryDir(), 'INDEX.md'), body, 'utf8')
  const dataCopy = join(memoryDir(), 'data', 'INDEX.md')
  try { mkdirSync(dirname(dataCopy), { recursive: true }); writeFileSync(dataCopy, body, 'utf8') } catch { /* 只读包目录时忽略 */ }
  return { ok: true, total: rows.length, index: join(memoryDir(), 'INDEX.md') }
}

function doConsolidate() {
  return regenerateIndex()
}
function doMirror() {
  const rows = loadFacts()
  const byTag = {}
  for (const r of rows) for (const t of (r.tags || [])) (byTag[t] = byTag[t] || []).push(r)
  const outDir = join(memoryDir(), 'facts')
  mkdirSync(outDir, { recursive: true })
  let files = 0
  for (const [tag, items] of Object.entries(byTag)) {
    const lines = [`# ${tag}（${items.length} 条）`, '']
    for (const r of items) lines.push(`- [${r.id}] ${r.text} — ${r.ts?.slice(0, 10) || ''} · ${r.source || ''}`)
    writeFileSync(join(outDir, `${tag}.md`), lines.join('\n') + '\n', 'utf8')
    files++
  }
  writeFileSync(join(outDir, '_index.md'), `# 事实镜像（${rows.length} 条 → ${files} 个标签文件）\n\n> 由 nebula mirror 生成；源数据以 data/facts.jsonl 为准，此镜像可随时重跑。\n`, 'utf8')
  return { ok: true, total: rows.length, tagFiles: files, outDir }
}
function doVaults() {
  const candidates = [
    join(homedir(), 'AppData', 'Roaming', 'obsidian', 'obsidian.json'),
    join(homedir(), 'Library', 'Application Support', 'obsidian', 'obsidian.json'),
  ]
  for (const c of candidates) {
    try {
      const j = JSON.parse(readFileSync(c, 'utf8'))
      const vaults = Object.entries(j?.vaults || {}).map(([id, v]) => ({ id, path: v.path, open: !!v.open }))
      return { ok: true, vaults, cli: j?.cli === true }
    } catch { /* 下一个候选 */ }
  }
  return { ok: true, vaults: [], cli: false }
}

export async function apply(ctx) {
  try {
  // ── 自动复盘节奏器：每 8 个用户回合提醒 LLM 提炼事实 → nebula add ──
  const review = createReview(ctx, { statePath: reviewStateFile() })

  // ── HTTP API（设置面板消费）── webServer 在注入 composition 里不可用时降级：
  // 插件照常 active（nebula 工具可用），面板数据走降级路径
  try {
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/dsh-memory/api',
    handler: async (req, res) => {
      const url = new URL(req.url, 'http://x')
      const p = url.pathname.replace(/^\/dsh-memory\/api/, '')
      try {
        let out
        if (req.method === 'POST' && p === '/add') {
          const body = JSON.parse(await req.text() || '{}')
          out = doAdd(body.text, body.source, body.tags)
        } else if (req.method === 'POST' && p === '/pitfall') {
          const body = JSON.parse(await req.text() || '{}')
          out = doPitfall(body.topic, body.rootCause, body.fix, body.section, body.since)
        } else if (p === '/autotrim') out = doAutotrim()
        else if (p === '/stats') out = doStats()
        else if (p === '/search') out = doSearch(url.searchParams.get('query'), url.searchParams.get('n'))
        else if (p === '/list') out = doList(url.searchParams.get('n'))
        else if (p === '/mirror') out = doMirror()
        else if (p === '/vaults') out = doVaults()
        else if (p === '/consolidate') out = doConsolidate()
        else out = { ok: false, error: `未知路径: ${p}` }
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify(out))
      } catch (e) {
        res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, error: String(e) }))
      }
    },
  }), 'dsh-memory: api')
  } catch (e) { console.error('[dsh-memory] webServer 注册跳过（注入 composition 无此服务）:', String(e)) }

  // ── nebula 工具（agent 侧，与 API 同源）──
  ctx.effect(() => ctx.tools.register({
    name: 'nebula',
    description:
      '星云记忆台账：facts 存 JSONL（data/facts.jsonl），原则/坑是 PRINCIPLES.md、MEMORY.md（手写，不要写进 facts）。'
      + 'action：add 记一条事实（text 必填，source 必填，tags 可选）；search 关键词检索（query 必填）；'
      + 'list 看最近几条；stats 看总数与标签分布；consolidate 重生成 INDEX.md；mirror 导出到 Obsidian 库 facts/ 目录；'
      + 'pitfall 登记一条坑到 L4 注册表（topic/rootCause/fix 必填，section/since 可选，同 topic 自动合并）；'
      + 'autotrim 从注册表重生成 MEMORY.md（mode=seed 可从现有 MEMORY.md 迁移注册表，mode=check 只报告）；'
      + 'review_status 查/复位复盘计数（check 看是否到期，complete 复盘完成后复位）。'
      + '什么时候 add：复盘提炼出的可复用事实。流水账不进 facts，方法论进 PRINCIPLES.md。'
      + '当快照提示「复盘到期」时，把本会话值得长期保留的事实用 add 写入，再 review_status complete。'
      + '注意：facts 每累计 100 条会自动瘦身 MEMORY.md（阈值 env DSH_MEMORY_TRIM_THRESHOLD），无需手动。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['add', 'search', 'list', 'stats', 'consolidate', 'mirror', 'pitfall', 'autotrim', 'review_status'], description: '做什么' },
        text: { type: 'string', description: 'add 必填：事实内容（一句话）' },
        source: { type: 'string', description: 'add 必填：来源（哪个会话/日志/用户说的）' },
        tags: { type: 'string', description: 'add 可选：标签，逗号分隔' },
        query: { type: 'string', description: 'search 必填：关键词' },
        n: { type: 'number', description: 'search/list 可选：条数' },
        topic: { type: 'string', description: 'pitfall 必填：坑名（同类坑同名即合并）' },
        rootCause: { type: 'string', description: 'pitfall 必填：病灶（≤80字）' },
        fix: { type: 'string', description: 'pitfall 必填：改法（≤80字）' },
        section: { type: 'string', description: 'pitfall 可选：归类章节（如「注入器」「gh / GitHub 凭据」）' },
        since: { type: 'string', description: 'pitfall 可选：首次发现日期 YYYY-MM-DD' },
        mode: { type: 'string', enum: ['regen', 'seed', 'check'], description: 'autotrim 专用：regen 重生成（默认）/ seed 迁移注册表 / check 只报告' },
        check: { type: 'string', enum: ['check', 'complete'], description: 'review_status 专用：check 查是否到期，complete 复位' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean' },
          error: { type: 'string' },
          id: { type: 'number' },
          total: { type: 'number' },
          query: { type: 'string' },
          hits: { type: 'array', items: { type: 'object', additionalProperties: true } },
          items: { type: 'array', items: { type: 'object', additionalProperties: true } },
          tags: { type: 'array', items: { type: 'array', items: {} } },
          index: { type: 'string' },
          tagFiles: { type: 'number' },
          outDir: { type: 'string' },
          vaults: { type: 'array', items: { type: 'object', additionalProperties: true } },
          cli: { type: 'boolean' },
          due: { type: 'boolean' },
          turns: { type: 'number' },
          interval: { type: 'number' },
          stateFile: { type: 'string' },
          topic: { type: 'string' },
          rootCause: { type: 'string' },
          fix: { type: 'string' },
          section: { type: 'string' },
          since: { type: 'string' },
          merged: { type: 'boolean' },
          seeded: { type: 'number' },
          archived: { type: 'boolean' },
          unchanged: { type: 'boolean' },
          mode: { type: 'string' },
          trim: { type: 'object', additionalProperties: true },
        },
      },
      render: (_args, value) => {
        if (!value?.ok) return [{ type: 'text', text: `nebula: error — ${value?.error || '未知错误'}` }]
        if (value.turns !== undefined && value.interval !== undefined) {
          return [{ type: 'text', text: `nebula: 复盘 ${value.turns}/${value.interval} 轮${value.due ? ' — 已到期，请提炼事实并 complete' : ''}` }]
        }
        if (Array.isArray(value.hits)) {
          return [{ type: 'text', text: `nebula: ok — 命中 ${value.hits.length} 条：${value.hits.map((h) => String(h?.text ?? '')).join(' | ')}` }]
        }
        if (Array.isArray(value.items)) {
          return [{ type: 'text', text: `nebula: ok — 最近 ${value.items.length} 条：${value.items.map((h) => `#${h?.id} ${String(h?.text ?? '')}`).join(' | ')}` }]
        }
        if (value.index) return [{ type: 'text', text: `nebula: ok — 索引已生成：${value.index}` }]
        if (value.tagFiles !== undefined) return [{ type: 'text', text: `nebula: ok — 镜像 ${value.total} 条 → ${value.tagFiles} 个标签文件` }]
        if (value.seeded !== undefined) return [{ type: 'text', text: `nebula: ok — 注册表迁移 ${value.seeded} 条坑` }]
        if (value.merged !== undefined) return [{ type: 'text', text: `nebula: ok — 坑「${value.topic}」${value.merged ? '已合并更新' : '已新增'}，注册表共 ${value.total} 条` }]
        if (value.archived !== undefined || value.unchanged !== undefined) {
          return [{ type: 'text', text: `nebula: ok — MEMORY.md ${value.archived ? '已重生成（旧版归档）' : '无变化'}：${value.total} 条坑，${value.bytes} 字节` }]
        }
        if (value.trim) return [{ type: 'text', text: `nebula: ok — 事实达 ${value.total} 条触发自动瘦身：MEMORY.md ${value.trim.archived ? '已重生成（旧版归档）' : '无变化'}` }]
        if (typeof value.total === 'number') {
          return [{ type: 'text', text: `nebula: ok — 共 ${value.total} 条${value.tags ? `，标签 ${value.tags.length} 类` : ''}` }]
        }
        return [{ type: 'text', text: `nebula: ok — id=${value.id ?? '?'}，共 ${value.total ?? '?'} 条` }]
      },
    },
    execute: async ({ action, text, source, tags, query, n, topic, rootCause, fix, section, since, mode, check } = {}, exec = {}) => {
      if (action === 'review_status') {
        if (check === 'complete') { review.complete(exec?.agent); return { ok: true, turns: review.turnsOf(exec?.agent), interval: review.interval, due: review.due(exec?.agent), stateFile: review.statePath } }
        return { ok: true, turns: review.turnsOf(), interval: review.interval, due: review.due(), stateFile: review.statePath }
      }
      if (action === 'add') return doAdd(text, source, tags)
      if (action === 'search') return doSearch(query, n)
      if (action === 'list') return doList(n)
      if (action === 'stats') return doStats()
      if (action === 'consolidate') return doConsolidate()
      if (action === 'mirror') return doMirror()
      if (action === 'pitfall') return doPitfall(topic, rootCause, fix, section, since)
      if (action === 'autotrim') {
        if (mode === 'seed') return seedFromMemory()
        if (mode === 'check') { const rows = loadPitfalls(); const mem = readFileSync(join(memoryRoot(), 'MEMORY.md'), 'utf8'); return { ok: true, total: rows.length, memoryBytes: Buffer.byteLength(mem) } }
        return doAutotrim()
      }
      return { ok: false, error: `不认识的 action: ${action}` }
    },
  }), 'dsh-memory: nebula tool')
  } catch (e) {
    const { writeFileSync } = await import('node:fs')
    try { writeFileSync('D:\\dsh-plugins\\dsh-memory\\.apply-error.log', new Date().toISOString() + ' ' + String(e && e.stack || e) + '\n', 'utf8') } catch {}
    throw e
  }
}
