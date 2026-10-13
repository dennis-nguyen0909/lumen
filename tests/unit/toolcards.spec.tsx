import { describe, expect, test } from 'bun:test'
import { bgState, formatSpan, monitorUntil } from '../../hooks/dev/bgtask'
import { isGlabCommand, parseGlab } from '../../hooks/dev/glab'
import { testDelta, testDeltaChip } from '../../hooks/dev/testDelta'
import type { TestSummary } from '../../hooks/dev/testResults'
import { parseTypecheck } from '../../hooks/dev/typecheck'
import {
  bgTaskBadge,
  deltaChip,
  glabCard,
  monitorBadge,
  notebookCellCard,
  planCard,
  planFiles,
  planSteps,
  taskRow,
  todoCard,
  typecheckCard,
  webFetchCard,
} from '../../hooks/render/toolcards'
import { buttons, colorProps, countNodes, findAll, makeCtx, monoTheme, ofType, textOf, type TNode } from './harness'

const asNode = (n: unknown): TNode => n as TNode
const PICTO = /\p{Extended_Pictographic}/u

const allStrings = (n: TNode | string): string[] => {
  if (typeof n === 'string') return [n]
  return [...Object.values(n.props).filter((v): v is string => typeof v === 'string'), ...n.children.flatMap(allStrings)]
}

const clean = (n: unknown): void => {
  const node = asNode(n)
  expect(allStrings(node).filter(s => PICTO.test(s))).toEqual([])
  for (const b of findAll(node, x => x.type === 'Button')) expect(String(b.props.label)).not.toContain('[')
}

const MR_VIEW = [
  'title:\tfeat(kiosk): add landing',
  'state:\topen',
  'author:\tdennis',
  'labels:\t',
  'assignees:\t',
  'reviewers:\t',
  'comments:\t0',
  'milestone:\t',
  'number:\t123',
  'url:\thttps://gitlab.com/g/p/-/merge_requests/123',
  '--',
  'Body text',
].join('\n')

const MR_LIST = ['Showing 2 open merge requests on g/p. (Page 1)', '', '!124\tg/p!124\tfix: crash\t(develop) ← (fix/crash)', '!123\tg/p!123\tfeat: landing\t(develop) ← (feat/x)', ''].join('\n')

const CI_VIEW = [
  'Pipeline state: failed',
  '',
  'Pipeline url: https://gitlab.com/g/p/-/pipelines/4567',
  '',
  'Pipeline ref: feat/x',
  '',
  'build:',
  '  ✓ compile (1m 2s)',
  'test:',
  '  ✓ unit (30s)',
  '  ✗ e2e (2m 1s)',
  '  ○ lint',
].join('\n')

const MR_API = JSON.stringify({
  iid: 123,
  title: 'feat: landing',
  state: 'opened',
  merge_status: 'can_be_merged',
  source_branch: 'feat/x',
  target_branch: 'develop',
  pipeline: { id: 9, status: 'success' },
  web_url: 'https://gitlab.com/g/p/-/merge_requests/123',
  approvals: { approved_by: [{}, {}], approvals_required: 2 },
})

describe('glab parsing', () => {
  test('mr view', () => {
    const r = parseGlab(MR_VIEW, 'glab mr view 123')!
    expect(r.kind).toBe('mr')
    const mr = (r as { kind: 'mr'; mrs: { iid: number; title: string; state: string; url?: string }[] }).mrs[0]!
    expect([mr.iid, mr.title, mr.state]).toEqual([123, 'feat(kiosk): add landing', 'opened'])
    expect(mr.url).toContain('/merge_requests/123')
  })
  test('mr list', () => {
    const r = parseGlab(MR_LIST, 'glab mr list')!
    const mrs = (r as { mrs: { iid: number; source?: string; target?: string }[] }).mrs
    expect(mrs.length).toBe(2)
    expect([mrs[1]!.iid, mrs[1]!.source, mrs[1]!.target]).toEqual([123, 'feat/x', 'develop'])
  })
  test('ci view', () => {
    const r = parseGlab(CI_VIEW, 'glab ci view')!
    expect(r.kind).toBe('ci')
    const p = (r as { pipelines: { id?: string; status: string; ref?: string; jobs: { name: string; status: string; stage?: string }[] }[] }).pipelines[0]!
    expect([p.id, p.status, p.ref]).toEqual(['4567', 'failed', 'feat/x'])
    expect(p.jobs.map(j => `${j.stage}/${j.name}/${j.status}`)).toEqual(['build/compile/success', 'test/unit/success', 'test/e2e/failed', 'test/lint/pending'])
  })
  test('ci status lines', () => {
    const r = parseGlab('(success) • 00m 12s lint\n(running) • 01m 02s test', 'glab ci status')!
    const p = (r as { pipelines: { status: string; jobs: unknown[] }[] }).pipelines[0]!
    expect(p.jobs.length).toBe(2)
    expect(p.status).toBe('running')
  })
  test('ci list', () => {
    const r = parseGlab('(success) • #4567 (#88) (feat/x) (2 hours ago)\n(failed) • #4566 (#87) (main) (1 day ago)', 'glab ci list')!
    expect((r as { pipelines: unknown[] }).pipelines.length).toBe(2)
  })
  test('api json mr', () => {
    const r = parseGlab(MR_API, 'glab api projects/1/merge_requests/123')!
    const mr = (r as { mrs: { pipeline?: string; approvals?: { have: number; need: number }; mergeStatus?: string }[] }).mrs[0]!
    expect(mr.pipeline).toBe('success')
    expect(mr.approvals).toEqual({ have: 2, need: 2 })
    expect(mr.mergeStatus).toBe('can_be_merged')
  })
  test('api json jobs and pipeline', () => {
    const jobs = JSON.stringify([
      { name: 'a', stage: 'build', status: 'success', duration: 12.2 },
      { name: 'b', stage: 'test', status: 'failed', duration: 90 },
    ])
    const r = parseGlab(jobs, 'glab api projects/1/pipelines/2/jobs')!
    expect(r.kind).toBe('ci')
    expect((r as { pipelines: { status: string }[] }).pipelines[0]!.status).toBe('failed')
    const pipe = parseGlab(JSON.stringify({ id: 5, status: 'running', ref: 'main', sha: 'abc' }), 'glab api x')!
    expect((pipe as { pipelines: { id?: string }[] }).pipelines[0]!.id).toBe('5')
  })
  test('unrecognized returns null', () => {
    expect(parseGlab('hello world', 'glab auth status')).toBeNull()
    expect(parseGlab('{"foo":1}', 'glab api x')).toBeNull()
    expect(parseGlab('', 'glab mr list')).toBeNull()
    expect(parseGlab('{bad', 'glab api x')).toBeNull()
  })
  test('command detect', () => {
    expect(isGlabCommand('cd x && glab mr view 1')).toBe(true)
    expect(isGlabCommand('gh pr view')).toBe(false)
  })
})

describe('glabCard', () => {
  test('mr line contains the key facts', () => {
    const ctx = makeCtx()
    const card = asNode(glabCard(parseGlab(MR_API, 'glab api x'), ctx))
    const s = textOf(card)
    expect(s).toContain('!123 feat: landing · opened · feat/x → develop · pipeline ✓ passed · 2/2 approvals')
    expect(colorProps(card).length).toBeGreaterThan(0)
    clean(card)
  })
  test('ci jobs row has glyphs per stage', () => {
    const ctx = makeCtx()
    const card = asNode(glabCard(parseGlab(CI_VIEW, 'glab ci view'), ctx))
    const s = textOf(card)
    expect(s).toContain('pipeline #4567 failed')
    expect(s).toContain('build ✓')
    expect(s).toContain('test ✓✗○')
    clean(card)
  })
  test('null for null, mono has no colors', () => {
    expect(glabCard(null, makeCtx())).toBeNull()
    const card = asNode(glabCard(parseGlab(CI_VIEW, 'glab ci view'), makeCtx({ theme: monoTheme })))
    expect(findAll(card, n => typeof n.props.color === 'string').length).toBe(0)
  })
})

const TSC_OUT = [
  "src/a.ts(12,5): error TS2322: Type 'string' is not assignable to type 'number'.",
  "src/a.ts(20,1): error TS2304: Cannot find name 'foo'.",
  "/abs/proj/src/b.ts(3,7): error TS7006: Parameter 'x' implicitly has an 'any' type.",
  'src/c.ts(1,1): error TS1005: ; expected.',
  'src/d.ts(9,9): error TS2345: Argument mismatch.',
  'src/d.ts(10,9): error TS2345: Argument mismatch.',
  '',
  'Found 6 errors in 4 files.',
].join('\n')

const ESLINT = [
  '/abs/proj/src/x.js',
  '  1:10  error    \'a\' is defined but never used  no-unused-vars',
  '  4:3   warning  Unexpected console statement    no-console',
  '',
  '/abs/proj/src/y.js',
  '  2:1  error  Missing semicolon  semi',
  '',
  '✖ 3 problems (2 errors, 1 warning)',
].join('\n')

const MYPY = [
  'app/models.py:10: error: Incompatible types in assignment (expression has type "str", variable has type "int")  [assignment]',
  'app/views.py:22: error: Name "foo" is not defined  [name-defined]',
  'Found 2 errors in 2 files (checked 5 source files)',
].join('\n')

describe('typecheck parsing', () => {
  test('tsc multi-file', () => {
    const s = parseTypecheck(TSC_OUT, 'npx tsc --noEmit')!
    expect([s.tool, s.errors, s.files.length]).toEqual(['tsc', 6, 4])
    expect(s.files[0]).toEqual({ file: 'src/a.ts', count: 2 })
    expect(s.first[0]).toMatchObject({ file: 'src/a.ts', line: 12, col: 5, code: 'TS2322' })
  })
  test('tsc pretty format and vue-tsc', () => {
    const s = parseTypecheck("src/a.vue:3:4 - error TS2322: bad\n\nFound 1 error in src/a.vue:3", 'vue-tsc --noEmit')!
    expect([s.tool, s.errors, s.first[0]!.line]).toEqual(['vue-tsc', 1, 3])
  })
  test('tsc clean run needs command hint', () => {
    expect(parseTypecheck('', 'tsc --noEmit')!.errors).toBe(0)
    expect(parseTypecheck('', 'ls')).toBeNull()
  })
  test('eslint stylish', () => {
    const s = parseTypecheck(ESLINT, 'eslint src')!
    expect([s.tool, s.errors, s.warnings, s.files.length]).toEqual(['eslint', 2, 1, 2])
    expect(s.first[0]).toMatchObject({ file: '/abs/proj/src/x.js', line: 1, col: 10, code: 'no-unused-vars', severity: 'error' })
  })
  test('eslint unix', () => {
    const s = parseTypecheck('/a/b.js:1:2: Missing semicolon. [Error/semi]\n/a/b.js:3:1: x [Warning/no-console]', 'eslint -f unix .')!
    expect([s.errors, s.warnings]).toEqual([1, 1])
  })
  test('mypy', () => {
    const s = parseTypecheck(MYPY, 'mypy app')!
    expect([s.tool, s.errors, s.files.length, s.first[0]!.code]).toEqual(['mypy', 2, 2, 'assignment'])
    expect(parseTypecheck('Success: no issues found in 3 source files', 'mypy .')!.errors).toBe(0)
  })
  test('pyright', () => {
    const out = '/p/a.py:5:3 - error: Argument missing (reportCallIssue)\n1 error, 0 warnings, 0 informations'
    const s = parseTypecheck(out, 'pyright')!
    expect([s.tool, s.errors, s.first[0]!.code]).toEqual(['pyright', 1, 'reportCallIssue'])
  })
  test('unrecognized', () => {
    expect(parseTypecheck('hello', 'echo hi')).toBeNull()
  })
})

describe('typecheckCard', () => {
  test('failing card shows top 5 with links only for clean absolute paths', () => {
    const ctx = makeCtx()
    const card = asNode(typecheckCard(parseTypecheck(TSC_OUT, 'tsc')!, ctx))
    const s = textOf(card)
    expect(s).toContain('✗ tsc · 6 errors in 4 files')
    expect(findAll(card, n => n.type === 'Text' && n.props.wrap === 'truncate-end').length).toBe(6)
    const links = ofType(card, 'Link')
    expect(links.length).toBe(1)
    expect(String(links[0]!.props.href)).toBe('file:///abs/proj/src/b.ts#L3')
    expect(s).toContain('… 1 more')
    clean(card)
  })
  test('clean card and bad paths', () => {
    const ctx = makeCtx()
    expect(textOf(asNode(typecheckCard(parseTypecheck('', 'tsc --noEmit')!, ctx)))).toBe('✓ tsc · 0 errors')
    const bad = parseTypecheck('/a b/../c.ts(1,1): error TS1: x', 'tsc')!
    expect(ofType(asNode(typecheckCard(bad, ctx)), 'Link').length).toBe(0)
  })
  test('mono has no color props', () => {
    const card = asNode(typecheckCard(parseTypecheck(TSC_OUT, 'tsc')!, makeCtx({ theme: monoTheme })))
    expect(findAll(card, n => typeof n.props.color === 'string').length).toBe(0)
  })
})

const summary = (names: string[], file?: string): TestSummary => ({
  runner: 'vitest',
  passed: 1,
  failed: names.length,
  skipped: 0,
  failures: names.map(name => ({ name, ...(file ? { file } : {}) })),
})

describe('test delta', () => {
  test('computes fixed, new and still failing', () => {
    const d = testDelta(summary(['a', 'b', 'c']), summary(['c', 'd']))
    expect(d.fixed).toEqual(['a', 'b'])
    expect(d.newFailures).toEqual(['d'])
    expect(d.stillFailing).toEqual(['c'])
  })
  test('keys include file', () => {
    const d = testDelta(summary(['a'], 'x.ts'), summary(['a'], 'y.ts'))
    expect(d.fixed).toEqual(['x.ts > a'])
    expect(d.newFailures).toEqual(['y.ts > a'])
  })
  test('chip text', () => {
    expect(testDeltaChip({ fixed: ['a', 'b'], newFailures: ['c'], stillFailing: [] })).toBe('▲ 2 fixed · 1 new failure')
    expect(testDeltaChip({ fixed: [], newFailures: ['c', 'd'], stillFailing: [] })).toBe('▼ 2 new failures')
    expect(testDeltaChip({ fixed: [], newFailures: [], stillFailing: ['x'] })).toBe('● 1 still failing')
    expect(testDeltaChip({ fixed: [], newFailures: [], stillFailing: [] })).toBeNull()
  })
  test('deltaChip node', () => {
    const ctx = makeCtx()
    expect(deltaChip({ fixed: [], newFailures: [], stillFailing: [] }, ctx)).toBeNull()
    const n = asNode(deltaChip({ fixed: ['a'], newFailures: [], stillFailing: [] }, ctx))
    expect(textOf(n)).toBe('▲ 1 fixed')
    expect(n.props.color).toBe('#22cc22')
    clean(n)
  })
})

describe('bg tasks', () => {
  test('state', () => {
    expect(bgState({ backgroundTaskId: 'b1x' })).toEqual({ kind: 'background', id: 'b1x' })
    expect(bgState({ timedOutAfterMs: 120000 })).toEqual({ kind: 'timeout', ms: 120000 })
    expect(bgState({ interrupted: true })).toEqual({ kind: 'interrupted' })
    expect(bgState({ interrupted: false })).toBeNull()
    expect(bgState(null)).toBeNull()
    expect(formatSpan(120000)).toBe('2m')
    expect(formatSpan(45000)).toBe('45s')
    expect(formatSpan(3720000)).toBe('1h 2m')
  })
  test('badges', () => {
    const ctx = makeCtx()
    expect(textOf(asNode(bgTaskBadge({ backgroundTaskId: 'b1x' }, ctx)))).toBe('▷ running in background · #b1x')
    expect(textOf(asNode(bgTaskBadge({ timedOutAfterMs: 120000 }, ctx)))).toBe('◷ timed out after 2m')
    expect(textOf(asNode(bgTaskBadge({ interrupted: true }, ctx)))).toBe('⊘ interrupted')
    expect(bgTaskBadge({}, ctx)).toBeNull()
    clean(bgTaskBadge({ backgroundTaskId: 'b1x' }, ctx))
  })
  test('monitor', () => {
    const now = new Date(2026, 9, 13, 14, 2, 0).getTime()
    expect(monitorUntil({ taskId: 'm1', timeoutMs: 30 * 60000 }, now)).toEqual({ id: 'm1', until: '14:32' })
    expect(monitorUntil({}, now)).toBeNull()
    const ctx = makeCtx()
    expect(textOf(asNode(monitorBadge({ taskId: 'm1', timeoutMs: 30 * 60000 }, ctx, now)))).toBe('◐ watching · until 14:32 · #m1')
    expect(textOf(asNode(monitorBadge({ taskId: 'm1', timeoutMs: 0 }, ctx, now)))).toContain('until stopped')
  })
  test('mono has no color', () => {
    const n = asNode(bgTaskBadge({ interrupted: true }, makeCtx({ theme: monoTheme })))
    expect(findAll(n, x => typeof x.props.color === 'string').length).toBe(0)
  })
})

describe('planCard', () => {
  const PLAN = ['# Plan', '1. Edit `hooks/render/toolcards.tsx`', '2. Add tests in tests/unit/toolcards.spec.tsx', '3. Update src/app.ts then run', 'see https://example.com/a/b.html'].join('\n')
  test('extracts files and steps', () => {
    expect(planSteps(PLAN)).toBe(3)
    expect(planFiles(PLAN)).toEqual(['hooks/render/toolcards.tsx', 'tests/unit/toolcards.spec.tsx', 'src/app.ts'])
  })
  test('states', () => {
    const ctx = makeCtx()
    const rej = asNode(planCard(PLAN, ctx, { state: 'rejected', render: () => 'body' as never }))
    const s = textOf(rej)
    expect(s).toContain('Plan')
    expect(s).toContain('✗ rejected')
    expect(s).toContain('revise and propose again')
    expect(s).toContain('3 steps')
    expect(s).toContain('src/app.ts')
    expect(rej.props.borderColor).toBe('#cc2222')
    const ed = textOf(asNode(planCard(PLAN, ctx, { state: 'edited', render: () => 'x' as never })))
    expect(ed).toContain('✎ edited by you')
    expect(textOf(asNode(planCard(PLAN, ctx, { state: 'approved', render: () => 'x' as never })))).toContain('✓ approved')
    clean(rej)
  })
  test('mono has no colors', () => {
    const n = asNode(planCard(PLAN, makeCtx({ theme: monoTheme }), { state: 'rejected', render: () => 'x' as never }))
    expect(n.props.borderColor).toBeUndefined()
    expect(findAll(n, x => typeof x.props.color === 'string').length).toBe(0)
  })
})

describe('webFetchCard', () => {
  const long = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join('\n')
  const res = { code: 200, codeText: 'OK', bytes: 12700, durationMs: 340, result: long }
  test('header and fold', () => {
    const ctx = makeCtx()
    const card = asNode(webFetchCard(res, ctx, 'https://www.example.com/path/'))
    const s = textOf(card)
    expect(s).toContain('● 200 OK · example.com/path · 12.4 KB · 340ms')
    expect(s).toContain('line 6')
    expect(s).not.toContain('line 7')
    const b = buttons(card)
    expect(b.length).toBe(1)
    expect(String(b[0]!.props.label)).toBe('+6 more lines')
    clean(card)
  })
  test('expanded shows all', () => {
    const ctx = makeCtx({ folded: new Set(['m1:webfetch:https://x.dev/a']) })
    const s = textOf(asNode(webFetchCard(res, ctx, 'https://x.dev/a')))
    expect(s).toContain('line 12')
  })
  test('status colors', () => {
    const color = (code: number): unknown => findAll(asNode(webFetchCard({ ...res, code, result: '' }, makeCtx(), 'https://a.b')), n => n.props.bold === true)[0]!.props.color
    expect(color(200)).toBe('#22cc22')
    expect(color(301)).toBe('#2288cc')
    expect(color(404)).toBe('#ccaa22')
    expect(color(503)).toBe('#cc2222')
  })
  test('mono', () => {
    const n = asNode(webFetchCard(res, makeCtx({ theme: monoTheme }), 'https://a.b'))
    expect(findAll(n, x => typeof x.props.color === 'string').length).toBe(0)
  })
})

describe('notebookCellCard', () => {
  test('replace diff', () => {
    const ctx = makeCtx()
    const card = asNode(notebookCellCard({ cell_number: 3, cell_type: 'code', edit_mode: 'replace', new_source: 'x = 2\nprint(x)' }, ctx, { old_source: 'x = 1\nprint(x)' }))
    const s = textOf(card)
    expect(s).toContain('cell 3 · code · replace')
    expect(s).toContain('x = 1')
    expect(s).toContain('x = 2')
    clean(card)
  })
  test('insert shows additions only and folds', () => {
    const ctx = makeCtx()
    const src = Array.from({ length: 30 }, (_, i) => `a${i}`).join('\n')
    const card = asNode(notebookCellCard({ cell_id: 'c9', cell_type: 'markdown', edit_mode: 'insert', new_source: src }, ctx))
    expect(textOf(card)).toContain('cell c9 · markdown · insert')
    expect(String(buttons(card)[0]!.props.label)).toBe('+10 more lines')
    expect(countNodes(card)).toBeLessThan(200)
  })
  test('delete', () => {
    const card = asNode(notebookCellCard({ cell_number: 1, edit_mode: 'delete' }, makeCtx(), { old_source: 'gone' }))
    expect(textOf(card)).toContain('gone')
  })
})

describe('todoCard and taskRow', () => {
  const oldT = [
    { content: 'a', status: 'in_progress' as const, activeForm: 'Doing a' },
    { content: 'b', status: 'pending' as const },
    { content: 'z', status: 'completed' as const },
  ]
  const newT = [
    { content: 'a', status: 'completed' as const },
    { content: 'b', status: 'in_progress' as const, activeForm: 'Doing b' },
    { content: 'z', status: 'completed' as const },
    { content: 'c', status: 'pending' as const },
  ]
  test('highlights changes', () => {
    const ctx = makeCtx()
    const card = asNode(todoCard(oldT, newT, ctx, 'checks'))
    const s = textOf(card)
    expect(s).toContain('[✓] a')
    expect(s).toContain('◐ Doing b')
    expect(s).toContain('+ [ ] c')
    const a = findAll(card, n => n.props.strikethrough === true)
    expect(a.length).toBe(2)
    expect(a[0]!.props.color).toBe('#22cc22')
    expect(a[1]!.props.color).toBe('#777777')
    clean(card)
  })
  test('progress style and mono', () => {
    expect(textOf(asNode(todoCard(oldT, newT, makeCtx(), 'progress')))).toContain('2/4')
    const n = asNode(todoCard(oldT, newT, makeCtx({ theme: monoTheme }), 'ticks'))
    expect(findAll(n, x => typeof x.props.color === 'string').length).toBe(0)
  })
  test('task rows', () => {
    const ctx = makeCtx()
    expect(textOf(asNode(taskRow({ subject: 'Write tests' }, { task: { id: '4' } }, ctx)))).toBe('+ #4 Write tests')
    expect(textOf(asNode(taskRow({ taskId: '4', status: 'completed' }, null, ctx)))).toBe('✓ #4 completed')
    expect(textOf(asNode(taskRow({ taskId: '5', status: 'in_progress', subject: 'X' }, null, ctx)))).toBe('◐ #5 X · in progress')
    clean(taskRow({ taskId: '5', status: 'deleted' }, null, ctx))
  })
})

describe('glab 1.99 real output shapes', () => {
  test('ci list rows with a Ref column are pipelines, not jobs', async () => {
    const { parseGlab } = await import('../../hooks/dev/glab')
    const out = 'Showing 3 pipelines on group/proj. (Page 1)\n\nState\tIID\tRef\tCreated\n(running) • #2101\t(#901)\tdevelop\t(about 2 hours ago)\n(running) • #2100\t(#900)\tfeat-x\t(about 3 hours ago)\n(success) • #2099\t(#899)\tdevelop\t(about 5 hours ago)\n'
    const r = parseGlab(out, 'glab ci list') as { kind: string; pipelines: { id?: string; status: string; ref?: string; jobs: unknown[] }[] }
    expect(r.kind).toBe('ci')
    expect(r.pipelines.length).toBe(3)
    expect(r.pipelines[0]).toMatchObject({ id: '2101', status: 'running', ref: 'develop' })
    expect(r.pipelines[2]!.status).toBe('success')
  })
  test('ci status job rows still parse as one pipeline with jobs', async () => {
    const { parseGlab } = await import('../../hooks/dev/glab')
    const out = '(created) • 00m 00s\tbuild\t\tbuild-image\n(running) • 01m 12s\ttest\t\tunit-tests\n(manual) • 00m 00s\tdeploy\t\tdeploy-prod\n\nhttps://gitlab.example.com/g/p/-/pipelines/2101\nSHA: abc123\nPipeline state: running\n'
    const r = parseGlab(out, 'glab ci status') as { kind: string; pipelines: { status: string; jobs: unknown[] }[] }
    expect(r.kind).toBe('ci')
    expect(r.pipelines.length).toBe(1)
    expect(r.pipelines[0]!.jobs.length).toBe(3)
  })
})
