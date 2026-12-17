import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createReview, loadReviewState, saveReviewState } from '../lib/review.mjs'

function harness(agent, statePath) {
  let handler
  const ctx = { effect(fn) { fn() }, on(name, fn) { if (name === 'agent/turn-stopping') handler = fn; return () => {} }, systemPrompt: { context() {} } }
  const review = createReview(ctx, { statePath })
  return { review, stopping: (current = agent) => handler({ agent: current }) }
}
function agentWith(id, turn) {
  return { id, session: { header: { origin: 'root' }, ownEvents: () => [
    { type: 'turn/start', seq: turn * 10, data: { turn } },
    { type: 'user/message', seq: turn * 10 + 1, data: { source: { kind: 'user' } } },
  ] } }
}
test('complete mid-turn is not re-counted by that turn stopping hook', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-review-'))
  const statePath = join(dir, 'review-state.json')
  try {
    const a1 = agentWith('session-a', 1)
    const { review, stopping } = harness(a1, statePath)
    stopping(); stopping()
    assert.equal(review.turnsOf(a1), 1, 'same turn stopping is idempotent')
    const a2 = agentWith('session-a', 2)
    review.complete(a2)
    assert.equal(review.turnsOf(a2), 0, 'complete reports zero')
    assert.deepEqual(JSON.parse(readFileSync(statePath, 'utf8')).sessions, {}, 'reset persisted')
    stopping(a2); stopping(a2)
    assert.equal(review.turnsOf(a2), 0, 'post-complete finalization does not re-add')
    const a3 = agentWith('session-a', 3)
    stopping()
    assert.equal(review.turnsOf(a3), 1, 'next real user turn counts normally')
    assert.equal(JSON.parse(readFileSync(statePath, 'utf8')).sessions['session-a'].turns, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
test('agents are independent and complete clears only the active one', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-review-'))
  const statePath = join(dir, 'review-state.json')
  try {
    let current = agentWith('session-a', 1)
    let handler
    const ctx = { effect(fn) { fn() }, on(name, fn) { if (name === 'agent/turn-stopping') handler = fn; return () => {} }, systemPrompt: { context() {} } }
    const review = createReview(ctx, { statePath })
    handler({ agent: current })
    current = agentWith('session-b', 1)
    handler({ agent: current })
    review.complete(current)
    assert.equal(review.turnsOf(current), 0)
    assert.equal(review.turnsOf(agentWith('session-a', 2)), 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('v1 state is discarded once on migration; v2 round-trips', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-review-'))
  const old = join(dir, 'v1.json')
  try {
    writeFileSync(old, JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), lastAgentId: 'archived', sessions: { archived: { turns: 1, ts: Date.now() }, live: { turns: 3, ts: Date.now() } } }))
    const migrated = loadReviewState(old)
    assert.equal(migrated.version, 2)
    assert.deepEqual(migrated.sessions, {})
    const next = join(dir, 'v2.json')
    saveReviewState(next, { version: 2, lastAgentId: 'live', sessions: { live: { turns: 3, ts: Date.now() } } })
    assert.equal(loadReviewState(next).sessions.live.turns, 3)
    assert.equal(JSON.parse(readFileSync(next, 'utf8')).version, 2)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
