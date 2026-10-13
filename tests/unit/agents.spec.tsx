import { describe, expect, test } from 'bun:test'
import { MAX_RUNS, colorIndex, firstLine, fmtTokens, onAgentResult, onSpawn, onSpawned, onTaskNotification, onToolCall, summarize, type AgentRun } from '../../hooks/dev/agents'
import * as R from '../../hooks/render/agents'
import type { RenderNode } from 'claude-code'
import { buttonLabel, buttons, colorProps, countNodes, findAll, fixtureTheme, makeCtx, monoTheme, press, textOf, type TNode } from './harness'

const places = { root: '/repo', home: '/home/u' }
const spawn = (runs: AgentRun[], id: string, extra: Record<string, unknown> = {}, now = 1000): AgentRun[] =>
  onSpawn(runs, { tool_use_id: id, description: `task ${id}`, subagentType: 'Explore', ...extra }, now)

const syncOut = {
  status: 'completed',
  agentId: 'ag1',
  agentType: 'Explore',
  content: [{ type: 'text', text: '\n## Found it\nmore detail' }],
  totalDurationMs: 72000,
  totalTokens: 48000,
  totalToolUseCount: 23,
  toolStats: { readCount: 14, searchCount: 2, bashCount: 5, editFileCount: 3, linesAdded: 120, linesRemoved: 8, otherToolCount: 0 },
  worktreeBranch: 'wt/feature',
}

describe('agent reducers', () => {
  test('spawn then result then summary', () => {
    let runs = spawn([], 'tu1')
    expect(runs[0]!.status).toBe('running')
    runs = onAgentResult(runs, 'tu1', syncOut, 5000)
    const r = runs[0]!
    expect(r.status).toBe('done')
    expect(r.summary).toBe('Found it')
    expect(r.tokens).toBe(48000)
    expect(r.reads).toBe(14)
    expect(r.worktree).toBe('wt/feature')
    const s = summarize(runs, 6000)
    expect(s).toEqual({ running: 0, done: 1, failed: 0, totalTokens: 48000, totalDurationMs: 72000 })
  })

  test('async launch then notification', () => {
    let runs = spawn([], 'tu2', { background: true })
    expect(runs[0]!.status).toBe('background')
    runs = onAgentResult(runs, 'tu2', { status: 'async_launched', agentId: 'bg9', description: 'x', outputFile: '/o' }, 2000)
    expect(runs[0]!.agentId).toBe('bg9')
    expect(summarize(runs, 3000).running).toBe(1)
    runs = onToolCall(onToolCall(runs, 'bg9'), 'bg9')
    expect(runs[0]!.toolUses).toBe(2)
    runs = onTaskNotification(runs, { id: 'bg9', status: 'completed', durationMs: 123000 }, '<summary>All good</summary>', 9000)
    expect(runs[0]!.status).toBe('done')
    expect(runs[0]!.summary).toBe('All good')
    expect(summarize(runs, 9000).totalDurationMs).toBe(123000)
  })

  test('failures and stops', () => {
    let runs = spawn(spawn([], 'a'), 'b')
    runs = onAgentResult(runs, 'a', 'boom happened', 2000, true)
    expect(runs.find(r => r.id === 'a')!.status).toBe('failed')
    runs = onAgentResult(runs, 'b', { error: 'denied' }, 2000)
    expect(runs.find(r => r.id === 'b')!.status).toBe('failed')
    runs = spawn(runs, 'c', { background: true })
    runs = onTaskNotification(runs, { toolUseId: 'c', status: 'killed' }, '', 3000)
    expect(runs.find(r => r.id === 'c')!.status).toBe('stopped')
    expect(summarize(runs, 4000).failed).toBe(2)
  })

  test('defensive parsing and unknown ids', () => {
    let runs = spawn([], 'x')
    expect(onAgentResult(runs, 'nope', syncOut, 1)).toEqual(runs)
    runs = onAgentResult(runs, 'x', null, 5)
    expect(runs[0]!.status).toBe('done')
    expect(onSpawn(runs, { tool_use_id: 'x' }, 9)).toBe(runs)
    expect(onSpawned(runs, 'x', 'q')[0]!.agentId).toBe('q')
  })

  test('cap keeps live runs', () => {
    let runs: AgentRun[] = spawn([], 'live', { background: true })
    for (let i = 0; i < MAX_RUNS + 30; i++) runs = onAgentResult(spawn(runs, `r${i}`), `r${i}`, syncOut, 2000)
    expect(runs.length).toBe(MAX_RUNS)
    expect(runs.some(r => r.id === 'live')).toBe(true)
  })

  test('helpers', () => {
    expect(fmtTokens(48000)).toBe('48k')
    expect(fmtTokens(950)).toBe('950')
    expect(fmtTokens(1500)).toBe('1.5k')
    expect(colorIndex('abc')).toBe(colorIndex('abc'))
    expect(firstLine('x'.repeat(300))!.length).toBe(160)
  })
})

const N = (n: RenderNode): TNode => n as unknown as TNode
const N_agentCard = (...a: Parameters<typeof R.agentCard>): TNode => N(R.agentCard(...a))
const N_agentsChip = (...a: Parameters<typeof R.agentsChip>): TNode => N(R.agentsChip(...a))
const N_agentsPane = (...a: Parameters<typeof R.agentsPane>): TNode => N(R.agentsPane(...a))
const N_taskNotificationRow = (...a: Parameters<typeof R.taskNotificationRow>): TNode => N(R.taskNotificationRow(...a))

describe('agent renders', () => {
  const done = onAgentResult(spawn([], 'tu1'), 'tu1', syncOut, 5000)[0]!

  test('card shows header, meta, worktree, summary', () => {
    const out = textOf(N_agentCard(done, makeCtx(), places))
    for (const part of ['Explore', 'task tu1', '1m 12s', '48k tokens', '23 tools', '+120 −8', '14 reads', '5 bash', '⎇ wt/feature', 'Found it']) expect(out).toContain(part)
  })

  test('stripe color is stable per id and mono has no colors', () => {
    const stripeColor = (r: AgentRun): unknown => colorProps(N_agentCard(r, makeCtx(), places)).find(c => c.key === 'color' && c.value && String(c.value).startsWith('#ff'))?.value
    expect(stripeColor(done)).toBe(stripeColor({ ...done }))
    expect(stripeColor(done)).toBeDefined()
    expect(colorProps(N_agentCard(done, makeCtx({ theme: monoTheme }), places))).toEqual([])
    expect(colorProps(N_agentsChip(summarize([done], 1), makeCtx({ theme: monoTheme })))).toEqual([])
  })

  test('running card shows elapsed', () => {
    const run = spawn([], 'r')[0]!
    expect(textOf(N_agentCard(run, makeCtx(), places, 66000))).toContain('◌ 1m 05s')
  })

  test('long summary folds', () => {
    const run: AgentRun = { ...done, summary: 'word '.repeat(30).trim() }
    const ctx = makeCtx({ columns: 60 })
    const b = buttons(N_agentCard(run, ctx, places))
    expect(b.map(buttonLabel)).toEqual(['more'])
    press(b[0]!)
    expect(ctx.calls.toggles).toEqual([`agent:${run.id}`])
  })

  test('pane counts, order, tree and copy', () => {
    let runs = spawn([], 'p1', {}, 100)
    runs = onAgentResult(runs, 'p1', { ...syncOut, agentId: 'A' }, 200)
    runs = spawn(runs, 'p2', { parentAgentId: 'A' }, 300)
    runs = spawn(runs, 'p3', { background: true }, 400)
    runs = onAgentResult(spawn(runs, 'p4', {}, 410), 'p4', 'err', 450, true)
    const copied: string[] = []
    const ctx = makeCtx()
    const node = N_agentsPane(runs, ctx, { copySummary: id => copied.push(id) }, 30, 500)
    const out = textOf(node)
    expect(out).toContain('2 running · 1 done · 1 failed · 48k tokens')
    const labels = buttons(node).map(buttonLabel)
    expect(labels[0]).toContain('task p3')
    expect(labels.indexOf(labels.find(l => l.includes('task p2'))!)).toBeGreaterThan(labels.indexOf(labels.find(l => l.includes('task p1'))!))
    press(buttons(node)[0]!)
    expect(copied).toEqual(['p3'])
  })

  test('chip states', () => {
    const ctx = makeCtx()
    const col = (s: ReturnType<typeof summarize>): unknown => colorProps(N_agentsChip(s, ctx))[0]?.value
    const t = fixtureTheme.tokens
    expect(textOf(N_agentsChip({ running: 2, done: 1, failed: 0, totalTokens: 0, totalDurationMs: 0 }, ctx))).toContain('◆ 3 agents · 2 running')
    expect(col({ running: 2, done: 1, failed: 0, totalTokens: 0, totalDurationMs: 0 })).toBe(t.accent)
    expect(col({ running: 0, done: 2, failed: 0, totalTokens: 0, totalDurationMs: 0 })).toBe(t.success)
    expect(col({ running: 0, done: 1, failed: 1, totalTokens: 0, totalDurationMs: 0 })).toBe(t.danger)
  })

  test('notification row', () => {
    const out = textOf(N_taskNotificationRow({ id: 'bg', status: 'completed', durationMs: 123000 }, 'Done refactor\nmore', makeCtx(), { ...done, description: 'refactor' }))
    expect(out).toContain('background agent')
    expect(out).toContain('Explore refactor finished in 2m 03s')
    expect(out).toContain('Done refactor')
    expect(textOf(N_taskNotificationRow({ status: 'failed' }, '', makeCtx()))).toContain('failed')
  })

  test('no bracketed labels, no emoji, small trees', () => {
    const ctx = makeCtx()
    const run: AgentRun = { ...done, summary: 'word '.repeat(30) }
    const nodes = [N_agentCard(run, ctx, places), N_agentsPane([run], ctx, { copySummary: () => {}, focusAgent: () => {} }, 20, 10), N_agentsChip(summarize([run], 1), ctx), N_taskNotificationRow({ status: 'killed' }, 'x', ctx)]
    for (const n of nodes) {
      expect(countNodes(n)).toBeLessThan(80)
      for (const b of findAll(n, x => x.type === 'Button')) expect(String(b.props.label)).not.toContain('[')
      expect(/\p{Extended_Pictographic}/u.test(textOf(n))).toBe(false)
    }
  })
})
