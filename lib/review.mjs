// 星云记忆 · 自动复盘节奏器
// 参照 Hermes agent/background_review.py 与 dsh-memory-evolve lib/review.js：
// DSH 里 fork 子 agent 成本高，改为每 N 个真人回合在快照注入提醒，
// 让主 LLM 自己从对话提炼事实 → nebula add 落库 → review_status complete 复位。
// 计数状态在内存；宿主重启清零（可接受：重启后从头累计）。

export const DEFAULT_INTERVAL = 8

export function createReview(ctx, options = {}) {
  const interval = Math.max(1, Number(options.interval) || DEFAULT_INTERVAL)
  const perSession = new Map()
  let lastAgent = null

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

  function onTurnStopping(payload) {
    try {
      const agent = payload?.agent ?? payload
      if (!agent?.session) return
      if (agent.session.header?.origin === 'subagent') return
      if (!lastTurnWasMessage(agent)) return
      lastAgent = agent
      const st = perSession.get(agent.id) ?? { turns: 0 }
      st.turns += 1
      perSession.set(agent.id, st)
      // 状态 sticky：不在这里清零，直到模型 review_status complete，漏掉的回合不会被静默丢弃。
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
    turnsOf: (a) => perSession.get(keyOf(a))?.turns ?? 0,
    due: (a) => (perSession.get(keyOf(a))?.turns ?? 0) >= interval,
    complete: () => { if (lastAgent?.id) perSession.delete(lastAgent.id) },
  }

  try {
    ctx.effect(() => ctx.systemPrompt.context({
      name: 'nebula:review',
      order: 90,
      text: (context) => {
        try {
          if (!counter.due(context.agent)) return ''
          return '\n\n⚠️【星云记忆 · 复盘到期】已累计 ' + counter.turnsOf(context.agent) + ' 个用户回合。'
            + '本回合收尾前请执行记忆复盘：从本会话提炼值得长期保留的可复用事实'
            + '（用户画像/偏好、工作约定、环境知识、踩过的坑、有效做法），'
            + '用 nebula add 写入（source 填本会话标识，tags 填 2-3 个主题词）。'
            + '流水账不要写；没有值得记的可直接跳过。'
            + '完成后调用 nebula review_status complete 复位计数器。'
        } catch { return '' }
      },
    }), 'dsh-memory: review snapshot')
  } catch (err) {
    console.error('[dsh-memory] review snapshot 注册跳过:', String(err))
  }

  return counter
}
