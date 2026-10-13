import { describe, expect, test } from 'bun:test'
import { DEFAULT_STYLE } from '../../hooks/contracts'
import { describeShell, programsOf } from '../../hooks/dev/describeShell'
import { failureLine } from '../../hooks/dev/failure'
import { compactPath, homeFrom, shortPath, shortenPaths } from '../../hooks/dev/places'
import { isReadOnlyCommand as ro } from '../../hooks/dev/shell'
import { callLabel, callSegments, quietGroup, toolCallRow, toolGroupRow } from '../../hooks/render/toolgroup'
import type { ToolCallLike } from '../../hooks/render/toolgroup'
import { expandedShell, failureRow, quietShellResult, resultDiffCard } from '../../hooks/render/toolrows'
import { buttonLabel, buttons, colorProps, makeCtx, ofType, press, textOf } from './harness'
import type { TNode } from './harness'

const engine = { style: { ...DEFAULT_STYLE, codeHighlight: 'engine' as const } }
const places = { root: '/work/app', home: '/Users/me' }
const tx = (n: unknown): string => textOf(n as TNode)
const call = (tool: string, input: unknown, over: Partial<ToolCallLike> = {}): ToolCallLike => ({ tool, input, isRunning: false, isErrored: false, isInterrupted: false, ...over })

describe('places', () => {
  test('shortPath', () => {
    expect(shortPath('/work/app', places)).toBe('.')
    expect(shortPath('/work/app/src/a.ts', places)).toBe('src/a.ts')
    expect(shortPath('/Users/me', places)).toBe('~')
    expect(shortPath('/Users/me/docs/a.md', places)).toBe('~/docs/a.md')
    expect(shortPath('/etc/hosts', places)).toBe('/etc/hosts')
    expect(shortPath('/a/b/c/d/e/f/g', places)).toBe('/a/b/…/f/g')
    expect(shortPath('/work/application/x', places)).toBe('/work/application/x')
  })
  test('windows', () => {
    const win = { root: 'C:\\work\\app', home: 'c:/Users/me' }
    expect(shortPath('c:/work/app/src\\a.ts', win)).toBe('src/a.ts')
    expect(shortPath('C:\\Users\\me\\x.txt', win)).toBe('~/x.txt')
    expect(shortPath('C:\\work\\app', win)).toBe('.')
    expect(compactPath('C:/a/b/c/d/e/f')).toBe('C:/a/b/…/e/f')
  })
  test('homeFrom and shortenPaths', () => {
    expect(homeFrom({ USERPROFILE: 'C:\\u' })).toBe('C:\\u')
    expect(homeFrom({ HOME: '/h', USERPROFILE: 'x' })).toBe('/h')
    expect(shortenPaths('cat /work/app/a.ts /Users/me/b', places)).toBe('cat a.ts ~/b')
  })
})

describe('labels', () => {
  const l = (tool: string, input: unknown) => callLabel({ tool, input }, places)
  test('cases', () => {
    expect(l('Grep', { pattern: 'TODO', path: '/work/app/src' })).toBe('Searched src for "TODO"')
    expect(l('Grep', { pattern: 'TODO' })).toBe('Searched . for "TODO"')
    expect(l('Glob', { pattern: '**/*.ts' })).toBe('Listed **/*.ts')
    expect(l('Skill', { skill: 'proof', args: 'x y' })).toBe('Loaded skill proof x y')
    expect(l('Read', { file_path: '/work/app/a.ts' })).toBe('Read a.ts')
    expect(l('Read', { file_path: '/work/app/a.ts', offset: 10, limit: 5 })).toBe('Read a.ts lines 10–14')
    expect(l('WebSearch', { query: 'bun test' })).toBe('Searched the web for bun test')
    expect(l('WebFetch', { url: 'https://x.dev/a' })).toBe('Fetched https://x.dev/a')
    expect(l('Edit', { file_path: '/Users/me/x.ts' })).toBe('Edited ~/x.ts')
    expect(l('Bash', { command: 'ls -la' })).toBe('Ran ls -la')
    expect(l('mcp__plugin_x_srv__do_it', { path: '/a' })).toBe('Used srv do it')
  })
  test('multi-line marker', () => {
    expect(l('Bash', { command: 'echo a\nrm -rf x\nls' })).toBe('Ran echo a (+2 more lines)')
    expect(l('Write', { file_path: 'a', prompt: 'x' })).toBe('Wrote a')
  })
  test('segments', () => {
    const segs = callSegments({ tool: 'Grep', input: { pattern: 'x', path: '/work/app/src' } }, places)
    expect(segs.map(s => s.kind)).toEqual(['verb', 'path', 'plain'])
  })
  test('quiet labels', () => {
    const q = (command: string, extra: object = {}) => callLabel({ tool: 'Bash', input: { command, ...extra } }, places, 'quiet')
    expect(q('cat /work/app/a.ts')).toBe('Read a.ts')
    expect(q('npm test', { description: 'Run tests' })).toBe('Run tests · npm')
    expect(q('npm test')).toBe('Ran npm test')
  })
})

describe('rows', () => {
  test('status suffix and dots', () => {
    const ctx = makeCtx()
    const failed = toolCallRow(call('Read', { file_path: 'a' }, { isErrored: true }), ctx, places)
    expect(tx(failed)).toContain('Read a failed ●')
    expect(tx(toolCallRow(call('Read', { file_path: 'a' }, { isInterrupted: true }), ctx, places))).toContain('interrupted ○')
    expect(tx(toolCallRow(call('Read', { file_path: 'a' }, { isRunning: true }), ctx, places))).toContain('◌')
    expect(tx(toolCallRow(call('Read', { file_path: 'a' }), ctx, places))).toContain('●')
  })
  test('toolStyle variants', () => {
    const ctx = makeCtx()
    const c = call('Bash', { command: 'git commit -m "hi"' })
    const chat = toolCallRow(c, ctx, places, 'chat') as unknown as TNode
    expect(chat.props.justifyContent).toBe('flex-end')
    expect(tx(chat).endsWith(' ●')).toBe(true)
    const dim = toolCallRow(c, ctx, places, 'tree-dim')
    expect(tx(dim).startsWith('  ⎿ Ran')).toBe(true)
    expect(colorProps(dim as unknown as TNode).some(p => p.value === '#22cc22')).toBe(true)
    const bold = toolCallRow(c, ctx, places, 'tree-bold')
    expect(JSON.stringify(bold)).toContain('"bold":true')
    expect(JSON.stringify(dim)).not.toContain('"bold":true')
    const classic = toolCallRow(c, ctx, places, 'classic')
    expect(tx(classic).startsWith('●Ran')).toBe(true)
    expect(JSON.stringify(classic)).toContain('"bold":true')
  })
  test('command tokens colored', () => {
    const ctx = makeCtx()
    const row = toolCallRow(call('Bash', { command: 'git commit -m "hi"' }), ctx, places, 'classic')
    const json = JSON.stringify(row)
    expect(json).toContain('#a1a1a1')
    expect(json).toContain('#777777')
    expect(json).toContain('#22cc22')
  })
  test('group row', () => {
    const ctx = makeCtx()
    const row = toolGroupRow([call('Read', { file_path: '/work/app/a.ts' }), call('Bash', { command: 'x' }, { isErrored: true })], false, ctx, places, 'tree-dim')
    expect(tx(row)).toContain('Read 1 file, ran 1 command · 1 failed · last: x')
  })
  test('width cap in chat', () => {
    const ctx = makeCtx({ columns: 100 })
    const row = toolCallRow(call('Bash', { command: 'x'.repeat(200) }), ctx, places, 'chat')
    const inner = ofType(row as unknown as TNode, 'Box')[1]!
    expect(inner.props.width).toBe(60)
  })
})

describe('failure', () => {
  test('last real line', () => {
    const out = 'Error: Exit code 1\nboom happened\n    at foo (/a.js:1:2)\nat /a.js:3:4\n\nNode.js v20.1.0'
    expect(failureLine(out)).toEqual({ text: 'boom happened', isRefusal: false })
    expect(failureLine({ stderr: 'x\nreal err\nExit code 2', stdout: 'zzz' })).toEqual({ text: 'real err', isRefusal: false })
    expect(failureLine('Exit code 1')).toBeNull()
    expect(failureLine(undefined)).toBeNull()
  })
  test('refusal', () => {
    const msg = "The user doesn't want to proceed with this tool use.\nThe tool use was rejected (eg. if it was a file edit, the new_string was NOT written)."
    const f = failureLine(msg)!
    expect(f.isRefusal).toBe(true)
    expect(f.text).toContain('rejected (eg.')
    expect(failureLine('Permission to use Bash has been denied.')!.isRefusal).toBe(true)
    expect(failureLine('PreToolUse:Bash hook error: blocked')!.isRefusal).toBe(true)
    expect(failureLine('Exit code 1\nPermission denied: x')!.isRefusal).toBe(false)
  })
  test('row', () => {
    const ctx = makeCtx()
    const refusal = failureRow({ text: 'No', isRefusal: true }, ctx, 'tree-dim') as unknown as TNode
    expect(tx(refusal)).toBe('  ⎿ No')
    expect(ofType(refusal, 'Text')[0]!.props.wrap).toBe('wrap')
    const plain = failureRow({ text: 'No', isRefusal: false }, ctx) as unknown as TNode
    expect(tx(plain)).toBe('No')
    expect(ofType(plain, 'Text')[0]!.props.wrap).toBe('truncate-middle')
  })
})

describe('quiet', () => {
  test('shell preview', () => {
    const ctx = makeCtx()
    const node = quietShellResult({ stdout: 'a\n\nb\nc\nd\ne\n', stderr: '' }, ctx) as unknown as TNode
    expect(tx(node)).toBe('  ⎿ abc… +2 lines')
    expect(quietShellResult({ stdout: 'a', backgroundTaskId: 'b1' }, ctx)).toBeNull()
    expect(quietShellResult({ stdout: 'a', isImage: true }, ctx)).toBeNull()
    expect(quietShellResult({ stdout: 'a', interrupted: true }, ctx)).toBeNull()
    expect(tx(quietShellResult({ stdout: '', stderr: '' }, ctx))).toContain('(No output)')
    expect(tx(quietShellResult({ stdout: 'a', stderr: 'e' }, ctx))).toBe('  ⎿ ae')
  })
  test('quietGroup', () => {
    const ctx = makeCtx()
    const calls = [
      call('Bash', { command: 'cat /work/app/a.ts' }, { output: { stdout: 'x' } }),
      call('Bash', { command: 'npm test', description: 'Run tests' }, { output: { stdout: 'ok\nfine' } }),
      call('Bash', { command: 'make' }, { isErrored: true, output: 'Exit code 2\nmake: *** boom' }),
    ]
    const out = tx(quietGroup(calls, false, ctx, places, 'tree-dim'))
    expect(out).toContain('Read a.ts · Run tests · npm · Ran make')
    expect(out).toContain('  ⎿ × exit 2 make: *** boom')
    expect(out).toContain('  ⎿ okfine')
    expect(out).not.toContain('  ⎿ x')
  })
})

describe('describeShell', () => {
  const d = (c: string) => describeShell(c, places)
  test('cases', () => {
    expect(d('cat /work/app/a.ts')).toBe('Read a.ts')
    expect(d('head -n 20 x')).toBe('Read x lines 1–20')
    expect(d('head x')).toBe('Read x lines 1–10')
    expect(d('sed -n 5,9p x')).toBe('Read x lines 5–9')
    expect(d('ls src')).toBe('Listed src')
    expect(d('ls')).toBe('Listed .')
    expect(d('grep -rn TODO src')).toBe('Searched src for "TODO"')
    expect(d('rg -g "*.ts" foo')).toBe('Searched . for "foo"')
    expect(d('wc -l x')).toBe('Counted lines in x')
    expect(d('git status')).toBe('Checked git status')
    expect(d('git log --oneline')).toBe('Read git log')
    expect(d('git diff HEAD')).toBe('Read git diff')
    expect(d('git show abc')).toBe('Read git show')
    expect(d('gh pr view 12')).toBe('Read PR #12')
    expect(d('find src -name x')).toBe('Found files in src')
    expect(d('cd src && cat a.ts | head')).toBe('Read src/a.ts'.replace('src/', ''))
    expect(d('rm x')).toBeUndefined()
    expect(d('date')).toBeUndefined()
    expect(d('for f in a b; do cat $f; done')).toBeUndefined()
  })
  test('programs', () => {
    expect(programsOf('cd x && npm test | tee out; npm run b')).toEqual(['npm', 'tee'])
    expect(programsOf('a | b | c | d')).toEqual(['a', 'b', 'c', '…'])
  })
})

describe('read-only gh and loops', () => {
  test('gh', () => {
    for (const c of ['gh pr view 12', 'gh pr list --json number', 'gh issue status', 'gh run view 5 --log', 'gh release list', 'gh repo view', 'gh pr diff 3', 'gh pr checks 3', 'gh search issues foo', 'gh api repos/a/b', 'gh api repos/a/b --jq .name', 'gh api -X GET x --paginate', 'gh api -XGET x', 'gh api --method=GET x', 'gh api -H "Accept: application/json" x'])
      expect([c, ro(c)]).toEqual([c, true])
    for (const c of ['gh pr merge 1', 'gh pr create', 'gh pr close 1', 'gh api -X POST x', 'gh api -XPOST x', 'gh api -f a=b x', 'gh api -F a=b x', 'gh api -fX x', 'gh api -Fa=b x', 'gh api --input f x', 'gh api --method DELETE x', "gh api -H 'X-Foo: 1' x", 'gh repo delete x', 'gh auth login'])
      expect([c, ro(c)]).toEqual([c, false])
  })
  test('loops', () => {
    expect(ro('for f in a b; do cat $f; done')).toBe(true)
    expect(ro('for f in *.ts; do wc -l "$f"; done')).toBe(true)
    expect(ro('for f in a b; do rm $f; done')).toBe(false)
    expect(ro('for f in a b; do rm x; done')).toBe(false)
    expect(ro('for f in -x; do cat $f; done')).toBe(false)
    expect(ro('x=1; sed -i "$x" f')).toBe(false)
    expect(ro('while true; do ls; done')).toBe(true)
    expect(ro('for f in a; do echo $f; done > out')).toBe(false)
    expect(ro("awk '{print $1}' f")).toBe(true)
    expect(ro('awk "{print > $f}" x')).toBe(false)
    expect(ro('awk "$p" x')).toBe(false)
    expect(ro("awk '{print $1}' x")).toBe(true)
    expect(ro('jq ".a" f')).toBe(true)
    expect(ro('jq "$q" f')).toBe(false)
    expect(ro("jq '.a as $x | $x' f")).toBe(true)
    expect(ro('awk "{print > $f}" x')).toBe(false)
    expect(ro('awk "$p" x')).toBe(false)
    expect(ro("awk '{print $1}' x")).toBe(true)
    expect(ro('jq ".a" f')).toBe(true)
    expect(ro('jq "$q" f')).toBe(false)
    expect(ro(`jq "it's" "$q" f`)).toBe(false)
  })
})

describe('expandedShell', () => {
  test('box and cap', () => {
    const ctx = makeCtx()
    const out = Array.from({ length: 130 }, (_, i) => `l${i}`).join('\n')
    const node = expandedShell('npm test -- "x"', { stdout: out, stderr: 'bad' }, ctx) as unknown as TNode
    expect(tx(node)).toContain('Bash(npm test -- "x")')
    const box = ofType(node, 'Box').find(b => b.props.borderStyle === 'round')!
    expect(tx(box)).toContain('… 11 more lines')
    expect(tx(box)).not.toContain('l125')
    expect(tx(expandedShell('true', { stdout: '', stderr: '' }, ctx))).toContain('(No output)')
    const err = expandedShell('x', { stdout: '', stderr: 'oops' }, ctx)
    expect(colorProps(err as unknown as TNode).some(p => p.value === '#cc2222')).toBe(true)
  })
})

describe('resultDiffCard', () => {
  const patch = [{ oldStart: 3, oldLines: 2, newStart: 3, newLines: 3, lines: [' keep', '-old', '+new', '+extra'] }]
  test('headers and counts', () => {
    const ctx = makeCtx(engine)
    const node = resultDiffCard('/work/app/src/a.ts', { structuredPatch: patch }, ctx, places, false, () => {}) as unknown as TNode
    const code = ofType(node, 'Code')[0]!
    expect(String(code.props.source)).toBe('@@ -3,2 +3,3 @@\n keep\n-old\n+new\n+extra')
    expect(code.props.format).toBe('diff')
    expect(tx(node)).toContain('src/a.ts')
    expect(tx(node)).toContain('+2 −1')
    expect(buttons(node).length).toBe(0)
  })
  test('zero counts dimmed', () => {
    const ctx = makeCtx(engine)
    const node = resultDiffCard('a.ts', { type: 'create', content: 'a\nb\n' }, ctx, places, false, () => {}) as unknown as TNode
    expect(String(ofType(node, 'Code')[0]!.props.source)).toBe('@@ -0,0 +1,2 @@\n+a\n+b')
    const removedText = ofType(node, 'Text').find(t => tx(t) === '−0')!
    expect(removedText.props.color).toBe('#777777')
  })
  test('fold and expand', () => {
    const ctx = makeCtx(engine)
    const lines = Array.from({ length: 50 }, (_, i) => `+n${i}`)
    const out = { structuredPatch: [{ oldStart: 1, oldLines: 0, newStart: 1, newLines: 50, lines }] }
    let toggled = 0
    const folded = resultDiffCard('a.ts', out, ctx, places, false, () => void toggled++) as unknown as TNode
    expect(String(ofType(folded, 'Code')[0]!.props.source).split('\n').length).toBe(21)
    const b = buttons(folded)[0]!
    expect(buttonLabel(b)).toBe('+30 more lines')
    expect(b.props.key).toBe('m1:diff')
    press(b)
    expect(toggled).toBe(1)
    const open = resultDiffCard('a.ts', out, ctx, places, true, () => {}) as unknown as TNode
    expect(String(ofType(open, 'Code')[0]!.props.source).split('\n').length).toBe(51)
    expect(buttonLabel(buttons(open)[0]!)).toBe('show less')
    const huge = { structuredPatch: [{ oldStart: 1, oldLines: 0, newStart: 1, newLines: 450, lines: Array.from({ length: 450 }, (_, i) => `+n${i}`) }] }
    const big = resultDiffCard('a.ts', huge, ctx, places, true, () => {}) as unknown as TNode
    expect(tx(big)).toContain('… 50 more lines')
  })
  test('multiedit fallback and null', () => {
    const ctx = makeCtx(engine)
    const input = { edits: [{ old_string: 'a\nb', new_string: 'a\nc' }, { old_string: 'x', new_string: 'y' }] }
    const node = resultDiffCard('a.ts', {}, ctx, places, false, () => {}, input) as unknown as TNode
    expect(String(ofType(node, 'Code')[0]!.props.source).match(/@@/g)!.length).toBe(4)
    expect(resultDiffCard('a.ts', {}, ctx, places, false, () => {})).toBeNull()
  })
})
