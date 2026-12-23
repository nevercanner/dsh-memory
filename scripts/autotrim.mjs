// scripts/autotrim.mjs —— MEMORY.md 自动瘦身 CLI（lib/autotrim.mjs 的薄封装）
// 用法：
//   node scripts/autotrim.mjs            重生成 MEMORY.md（内容有变化才写，旧版归档）
//   node scripts/autotrim.mjs --seed     从现有 MEMORY.md 迁移出 data/pitfalls.jsonl（一次性）
//   node scripts/autotrim.mjs --check    只报告坑数/字节数
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { regenerate, seedFromMemory, loadPitfalls } from '../lib/autotrim.mjs'

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
if (args.includes('--seed')) {
  console.log(JSON.stringify(seedFromMemory(pkgRoot)))
} else if (args.includes('--check')) {
  const rows = loadPitfalls(pkgRoot)
  const mem = fs.existsSync(join(pkgRoot, 'MEMORY.md')) ? fs.readFileSync(join(pkgRoot, 'MEMORY.md'), 'utf8') : ''
  console.log(JSON.stringify({ total: rows.length, memoryBytes: Buffer.byteLength(mem) }))
} else {
  console.log(JSON.stringify(regenerate(pkgRoot)))
}
