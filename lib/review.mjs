// 星云记忆 · 自动复盘节奏器
// 参照 Hermes agent/background_review.py 与 dsh-memory-evolve lib/review.js：
// DSH 里 fork 子 agent 成本高，改为每 N 个真人回合在快照注入提醒，
// 让主 LLM 自己从对话提炼事实 → nebula add 落库 → review_status complete 复位。
// 计数状态落盘到 data/review-state.json（原子写），宿主重启不再清零。

import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs'
import { dirname } from 'node:path'

export const DEFAULT_INTERVAL = 8
// 超过这个时长没被推进的会话计数直接丢弃，避免状态文件无限增长。
const STATE_TTL_MS = 30 * 24 * 60 * 60 * 1000

// v2（2026-12-18）：修复旧行在复位后又被同回合 stopping 加回。v1 计数可能含幽灵回跳，
// 迁移时整体丢弃一次；后续按 turn identity 幂等重计。
const EMPTY_STATE = () => ({ version: 2, updatedAt: null, lastAgentId: null, sessions: {} })

function normalizeState(raw) {
  const state = EMPTY_STATE()
  const now = Date.now()
  // v1 历史文件不迁移：其中可能已含复位后回跳的错误计数，且无法区分真实回合。
  const sessions = raw?.version === 2 && raw.sessions && typeof raw.sessions === 'object' ? raw.sessions : {}
  for (const [id, v] of Object.entries(sessions)) {
    const turns = Number(v?.turns)
    if (!Number.isFinite(turns) || turns <= 0) continue
    const ts = Number(v?.ts) || 0
    if (ts && now - ts > STATE_TTL_MS) continue
    state.sessions[id] = { turns, ts: ts || now }
  }
  state.lastAgentId = typeof raw?.lastAgentId === 'string' ? raw.lastAgentId : null
  state.updatedAt = typeof raw?.updatedAt === 'string' ? raw.updatedAt : null
  return state
}

/** 读复盘计数状态；文件缺失/损坏都退化为空状态，绝不抛。 */
export function loadReviewState(file) {
  if (!file || !existsSync(file)) return EMPTY_STATE()
  try {
    return normalizeState(JSON.parse(readFileSync(file, 'utf8')))
  } catch (err) {
    console.error('[dsh-memory] review-state 读取失败，按空状态继续:', String(err))
    return EMPTY_STATE()
  }
}

/** 原子写复盘计数状态（先写 .tmp 再 rename）；失败只记日志，不影响回合。 */
export function saveReviewState(file, state) {
  if (!file) return false
  try {
    mkdirSync(dirname(file), { recursive: true })
    const payload = normalizeState({ ...state, updatedAt: new Date().toISOString() })
    const tmp = `${file}.tmp`
    writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8')
    renameSync(tmp, file)
    return true
  } catch (err) {
    console.error('[dsh-memory] review-state 落盘失败（计数仍在内存）:', String(err))
    return false
  }
}

export function createReview(ctx, options = {}) {
  const interval = Math.max(1, Number(options.interval) || DEFAULT_INTERVAL)
  const statePath = options.statePath || null
  const loaded = loadReviewState(statePath)
  const perSession = new Map(Object.entries(loaded.sessions))
  let lastAgent = loaded.lastAgentId ? { id: loaded.lastAgentId } : null

  function persist() {
    saveReviewState(statePath, {
      version: 2,
      lastAgentId: lastAgent?.id ?? null,
      sessions: Object.fromEntries(perSession),
    })
  }

  // 只数真人消息回合：注入/唤醒（source.kind==='plugin'）不算。
  // DSH 0.1.2+ Session 不暴露 .events，用 ownEvents?.() 兜底。
  function lastTurnWasMessage(agent) {
    const events = agent?.session?.ownEvents?.() ?? agent?.session?.events ?? []
    let startIndex = -1
    for (let i = events.length - 1; i >= 0; i -= 1) {
      if (events[i]?.type === 'turn/start') { startIndex = i; break }
    }
    if (startIndex < 0) return false
    for (let i = startIndex + 1; i < events.length; i += 1) {
      const e = events[i]
      if (e?.type === 'turn/start') break
      if (e?.type === 'user/message') {
        const k = e.data?.source?.kind
        return k === undefined || k === 'user'
      }
    }
    return false
  }

  // 一个真人回合可能多次进入 stopping 钩子。用「会话 + 当前 turn/start 的事件身份」做幂等键；
  // complete 时把当前回合记为已结清，随后同一回合的收尾钩子不得把计数重新加回 1。
  const settledTurn = new Map()

  function turnIdentity(agent) {
    const events = agent?.session?.ownEvents?.() ?? agent?.session?.events ?? []
    for (let i = events.length - 1; i >= 0; i -= 1) {
      const e = events[i]
      if (e?.type !== 'turn/start') continue
      const seq = e.seq ?? e.id ?? i
      const turn = e.data?.turn ?? ''
      return agent.id + ':' + String(seq) + ':' + String(turn)
    }
    return null
  }

  function onTurnStopping(payload) {
    try {
      const agent = payload?.agent ?? payload
      if (!agent?.session) return
      if (agent.session.header?.origin === 'subagent') return
      if (!lastTurnWasMessage(agent)) return
      const turn = turnIdentity(agent)
      if (turn === null) return
      if (settledTurn.get(agent.id) === turn) return
      lastAgent = agent
      const st = perSession.get(agent.id) ?? { turns: 0 }
      st.turns += 1
      st.ts = Date.now()
      perSession.set(agent.id, st)
      settledTurn.set(agent.id, turn)
      // 状态 sticky：不在这里清零，直到模型 review_status complete，漏掉的回合不会被静默丢弃。
      persist()
    } catch (err) {
      console.error('[dsh-memory] 复盘计数失败（已隔离，不影响回合）:', String(err))
    }
  }

  try {
    ctx.effect(() => ctx.on('agent/turn-stopping', onTurnStopping), 'dsh-memory: review counter')
  } catch (err) {
    console.error('[dsh-memory] review counter 注册跳过:', String(err))
  }

  const keyOf = (a) => (a ?? lastAgent)?.id
  const counter = {
    interval,
    statePath,
    turnsOf: (a) => perSession.get(keyOf(a))?.turns ?? 0,
    due: (a) => (perSession.get(keyOf(a))?.turns ?? 0) >= interval,
    complete: (activeAgent) => {
      const agent = activeAgent?.id ? activeAgent : lastAgent
      if (agent?.id) {
        perSession.delete(agent.id)
        const turn = turnIdentity(agent)
        if (turn !== null) settledTurn.set(agent.id, turn)
      }
      lastAgent = agent ?? null
      persist()
      return 0
    },
    reload: () => {
      const next = loadReviewState(statePath)
      perSession.clear()
      for (const [id, v] of Object.entries(next.sessions)) perSession.set(id, v)
      if (next.lastAgentId) lastAgent = { id: next.lastAgentId }
      return counter.turnsOf()
    },
  }

  try {
    ctx.effect(() => ctx.systemPrompt.context({
      name: 'nebula:review',
      order: 90,
      text: (context) => {
        try {
          if (!counter.due(context.agent)) return ''
          return '\n\n⚠️【星云记忆 · 复盘到期】已累计 ' + counter.turnsOf(context.agent) + ' 个用户回合。'
            + '本回合收尾前请执行记忆复盘：先读后写——用 nebula list / nebula search 查现有事实'
            + '（避免重复记同一件事），再从本会话提炼值得长期保留的可复用事实'
            + '（用户画像/偏好、工作约定、环境知识、踩过的坑、有效做法），'
            + '用 nebula add 写入（参数名是 text 不是 content；source 填本会话标识，tags 填 2-3 个主题词，'
            + 'tags 必须是数组元素、id 是唯一递增的数字；不要直接 append 裸行绕过 add）。'
            + '流水账不要写；没有值得记的可直接跳过。'
            + '完成后调用 nebula review_status complete 复位计数器。'
            + '若顶层调用 nebula 报 unknown tool（PTC 等受限会话）：不要判定工具坏了——'
            + 'nebula 注册在全局层，受限会话的 inherited 视图不含它（顶层 tool_permission on 只记账不进入 visible，'
            + 'own 层工具才豁免），且顶层调用会被 PTC 执行器折叠到 run_code 通道。'
            + '可见 ≠ 可调用。'
            + '此时改走 run_code 程序内文件通道：直接读/追加插件包内 data/facts.jsonl'
            + '（追加即 add，格式 {id,ts,text,source,tags}，id 取现有最大 id + 1，写后读回校验），'
            + '并按 nebula consolidate 的逻辑重生成索引（按 ts 日期分组，同时写包根 INDEX.md 与 data/INDEX.md，内容一致）。'
        } catch { return '' }
      },
    }), 'dsh-memory: review snapshot')
  } catch (err) {
    console.error('[dsh-memory] review snapshot 注册跳过:', String(err))
  }

  return counter
}
