import { describe, expect, test } from 'bun:test'
import { DEFAULT_STYLE } from '../../hooks/contracts'
import type { Block } from '../../hooks/contracts'
import { renderBlocks } from '../../hooks/render'
import { editDiffCard, resultDiffCard, writeCard } from '../../hooks/render/toolrows'
import { langOfPath, tokenize } from '../../hooks/render/highlight'
import type { TokenKind } from '../../hooks/render/highlight'
import { bgTint, mix } from '../../hooks/theme/color'
import { buttonLabel, buttons, colorProps, findAll, fixtureTheme, makeCtx, monoTheme, ofType, press, textOf } from './harness'
import type { TNode } from './harness'

const kinds = (src: string, lang: string): [string, TokenKind][][] => tokenize(src, lang).map(l => l.map(t => [t.text, t.kind] as [string, TokenKind]))
const has = (src: string, lang: string, text: string, kind: TokenKind): boolean => kinds(src, lang).some(l => l.some(([t, k]) => t === text && k === kind))

const code = (value: string, lang: string | null = 'ts', isOpen = false): Block => ({ type: 'code', lang, meta: null, value, isOpen })
const lines = (n: number) => Array.from({ length: n }, (_, i) => `const v${i} = ${i}`).join('\n')
const render = (blocks: Block[], over = {}) => {
  const ctx = makeCtx(over)
  return { ctx, tree: renderBlocks(blocks, ctx) as unknown as TNode }
}
const places = { root: '/work/app', home: '/Users/me' }
const t = fixtureTheme.tokens

describe('tokenize', () => {
  test('typescript', () => {
    expect(has('const x = "hi" // note', 'ts', 'const', 'keyword')).toBe(true)
    expect(has('const x = "hi" // note', 'tsx', '"hi"', 'string')).toBe(true)
    expect(has('const x = "hi" // note', 'js', '// note', 'comment')).toBe(true)
    expect(has('foo(42)', 'ts', 'foo', 'function')).toBe(true)
    expect(has('foo(42)', 'ts', '42', 'number')).toBe(true)
    expect(has('let a: string', 'ts', 'string', 'type')).toBe(true)
    expect(has('a.b', 'ts', 'b', 'property')).toBe(true)
  })
  test('bash', () => {
    const k = kinds('git commit -m "msg" | grep $USER && ls --all # done', 'bash')[0]!
    expect(k.find(([x]) => x === 'git')![1]).toBe('command')
    expect(k.find(([x]) => x === '-m')![1]).toBe('flag')
    expect(k.find(([x]) => x === '"msg"')![1]).toBe('string')
    expect(k.find(([x]) => x === 'grep')![1]).toBe('command')
    expect(k.find(([x]) => x === '$USER')![1]).toBe('variable')
    expect(k.find(([x]) => x === 'ls')![1]).toBe('command')
    expect(k.find(([x]) => x === '--all')![1]).toBe('flag')
    expect(k.find(([x]) => x.startsWith('# '))![1]).toBe('comment')
    expect(has('$ npm test', 'console', 'npm', 'command')).toBe(true)
  })
  test('json keys and values', () => {
    expect(has('{"a": [1, true, "x"]}', 'json', '"a"', 'property')).toBe(true)
    expect(has('{"a": [1, true, "x"]}', 'json', '"x"', 'string')).toBe(true)
    expect(has('{"a": [1, true, "x"]}', 'json', 'true', 'keyword')).toBe(true)
    expect(has('{"a": [1, true, "x"]}', 'json', '1', 'number')).toBe(true)
  })
  test('python triple string state', () => {
    const k = kinds('x = """a\nb"""\ny = 1', 'py')
    expect(k[0]!.some(([, kind]) => kind === 'string')).toBe(true)
    expect(k[1]![0]).toEqual(['b"""', 'string'])
    expect(k[2]!.find(([x]) => x === '1')![1]).toBe('number')
    expect(has('def f(self): pass', 'python', 'def', 'keyword')).toBe(true)
  })
  test('block comment state across lines', () => {
    const k = kinds('a /* x\ny\nz */ b', 'go')
    expect(k[1]).toEqual([['y', 'comment']])
    expect(k[2]![0]).toEqual(['z */', 'comment'])
    expect(k[2]!.find(([x]) => x.trim() === 'b')![1]).toBe('plain')
  })
  test('template literal state', () => {
    const k = kinds('const s = `a\nb`\nlet z', 'ts')
    expect(k[1]).toEqual([['b`', 'string']])
    expect(k[2]![0]).toEqual(['let', 'keyword'])
  })
  test('language families', () => {
    expect(has('fn main() {}', 'rust', 'fn', 'keyword')).toBe(true)
    expect(has('func main() {}', 'go', 'func', 'keyword')).toBe(true)
    expect(has('public class A {}', 'java', 'public', 'keyword')).toBe(true)
    expect(has('#include <x>', 'cpp', '#include', 'meta')).toBe(true)
    expect(has('def a; end # c', 'rb', 'def', 'keyword')).toBe(true)
    expect(has('echo $name;', 'php', '$name', 'variable')).toBe(true)
    expect(has('select * from t -- c', 'sql', 'select', 'keyword')).toBe(true)
    expect(has('SELECT 1', 'sql', 'SELECT', 'keyword')).toBe(true)
    expect(has('name: lumen # c', 'yaml', 'name', 'property')).toBe(true)
    expect(has('name: lumen # c', 'yml', '# c', 'comment')).toBe(true)
    expect(has('[tool]\nk = 1', 'toml', '[tool]', 'meta')).toBe(true)
    expect(has('a { color: #fff; }', 'css', 'color', 'property')).toBe(true)
    expect(has('<a href="x">hi</a>', 'html', '<a', 'tag')).toBe(true)
    expect(has('<a href="x">hi</a>', 'html', 'href', 'attr')).toBe(true)
    expect(has('<a href="x">hi</a>', 'html', '"x"', 'string')).toBe(true)
    expect(has('<!-- c -->', 'xml', '<!-- c -->', 'comment')).toBe(true)
    expect(has('FROM node:20 AS b', 'dockerfile', 'FROM', 'keyword')).toBe(true)
    expect(has('build: dep\n\tgo build', 'makefile', 'build', 'function')).toBe(true)
    expect(has('# Title', 'md', '# Title', 'function')).toBe(true)
    expect(has('use `x` here', 'markdown', '`x`', 'string')).toBe(true)
  })
  test('unknown and diff are plain', () => {
    expect(kinds('a b', 'weird')).toEqual([[['a b', 'plain']]])
    expect(kinds('+a', 'diff')).toEqual([[['+a', 'plain']]])
    expect(tokenize('x\ny', null).length).toBe(2)
  })
  test('long lines stay plain and fast', () => {
    const long = 'const a = "x" '.repeat(400)
    const start = performance.now()
    const k = tokenize(long, 'ts')
    expect(k[0]).toEqual([{ text: long, kind: 'plain' }])
    const near = tokenize('x '.repeat(900), 'ts')
    expect(near.length).toBe(1)
    expect(performance.now() - start).toBeLessThan(200)
    const pathological = tokenize('"'.repeat(1900) + '\\'.repeat(50), 'ts')
    expect(pathological.length).toBe(1)
  })
  test('langOfPath', () => {
    expect(langOfPath('/a/b.tsx')).toBe('tsx')
    expect(langOfPath('Dockerfile')).toBe('dockerfile')
    expect(langOfPath('x.unknown')).toBeNull()
    expect(langOfPath('README')).toBeNull()
  })
})

describe('color helpers', () => {
  test('mix and bgTint', () => {
    expect(mix('#ffffff', '#000000', 0.5)).toBe('#808080')
    expect(mix('#ff0000', '#000000', 0)).toBe('#000000')
    expect(bgTint('#22cc22', '#101010', 0.18)).toMatch(/^#[0-9a-f]{6}$/)
    expect(bgTint('#22cc22', '#101010', 0.18, '256')).toMatch(/^ansi256\(\d+\)$/)
    expect(bgTint('ansi256(34)', 'ansi256(234)', 0.2)).toMatch(/^#[0-9a-f]{6}$/)
  })
})

describe('code block in lumen mode', () => {
  test('no Code element, theme colors, no bracket labels', () => {
    const { tree, ctx } = render([code('const a = 1\n// hi', 'ts')])
    expect(ofType(tree, 'Code').length).toBe(0)
    const colored = colorProps(tree).map(p => p.value)
    expect(colored).toContain(t.accent)
    expect(colored).toContain(t.number)
    expect(colored).toContain(t.muted)
    expect(textOf(tree)).toContain('const a = 1')
    expect(textOf(tree)).toContain('2 lines')
    const b = buttons(tree)
    expect(b.map(buttonLabel)).toEqual(['⧉ copy'])
    press(b[0]!)
    expect(ctx.calls.copies).toEqual(['const a = 1\n// hi'])
  })
  test('engine mode still uses Code', () => {
    const { tree } = render([code('const a = 1')], { style: { ...DEFAULT_STYLE, codeHighlight: 'engine' } })
    expect(ofType(tree, 'Code').length).toBe(1)
  })
  test('mono has no color props', () => {
    const { tree } = render([code('const a = 1 // x', 'ts')], { theme: monoTheme })
    expect(colorProps(tree)).toEqual([])
    expect(findAll(tree, n => n.props.bold === true).length).toBeGreaterThan(0)
    expect(findAll(tree, n => n.props.dimColor === true).length).toBeGreaterThan(0)
  })
  test('gutter only over 10 lines', () => {
    expect(textOf(render([code(lines(5))]).tree)).not.toContain(' 1 const')
    const big = textOf(render([code(lines(12))]).tree)
    expect(big).toContain(' 1 const v0')
    expect(big).toContain('12 const v11')
  })
  test('fold, expand and streaming', () => {
    const { tree, ctx } = render([code(lines(100))])
    expect(textOf(tree)).toContain('const v19')
    expect(textOf(tree)).not.toContain('const v20 ')
    const more = buttons(tree).find(b => buttonLabel(b) === '+80 more lines')!
    press(more)
    expect(ctx.calls.toggles).toEqual(['m1:code:0'])
    const open = render([code(lines(100))], { folded: new Set(['m1:code:0']) })
    expect(textOf(open.tree)).toContain('const v99')
    expect(buttons(open.tree).map(buttonLabel)).toContain('show less')
    const streaming = render([code(lines(100), 'ts', true)])
    expect(buttons(streaming.tree).length).toBe(0)
    expect(textOf(streaming.tree)).toContain('const v99')
  })
  test('no button label contains a bracket', () => {
    for (const blocks of [[code(lines(100))], [code(lines(5))]]) {
      for (const b of buttons(render(blocks).tree)) expect(buttonLabel(b)).not.toContain('[')
    }
  })
  test('diff fence draws rows with tinted backgrounds', () => {
    const { tree } = render([code('@@ -1,2 +1,2 @@\n keep\n-old\n+new', 'diff')])
    expect(ofType(tree, 'Code').length).toBe(0)
    const bgs = colorProps(tree).filter(p => p.key === 'backgroundColor').map(p => p.value)
    expect(bgs.length).toBe(2)
    expect(bgs[0]).not.toBe(bgs[1])
  })
})

describe('diff cards in lumen mode', () => {
  const rowWith = (tree: TNode, needle: string): TNode => findAll(tree, n => n.type === 'Text' && textOf(n).includes(needle) && n.children.length > 1)[0]!
  test('editDiffCard rows', () => {
    const tree = editDiffCard('src/a.ts', 'const a = 1\nkeep', 'const a = 2\nkeep', makeCtx()) as unknown as TNode
    expect(ofType(tree, 'Code').length).toBe(0)
    const added = rowWith(tree, 'const a = 2')
    expect(added.props.backgroundColor).toBe(bgTint(t.success, t.background, 0.18))
    const removed = rowWith(tree, 'const a = 1')
    expect(removed.props.backgroundColor).toBe(bgTint(t.danger, t.background, 0.18))
    const ctxRow = rowWith(tree, 'keep')
    expect(ctxRow.props.backgroundColor).toBeUndefined()
    expect(ctxRow.props.dimColor).toBeUndefined()
    expect(ctxRow.props.color).toBe(t.text)
    expect(textOf(tree)).toContain('@@ -1,2 +1,2 @@')
    expect(findAll(tree, n => textOf(n) === '@@ -1,2 +1,2 @@' && n.props.color === t.info).length).toBeGreaterThan(0)
    expect(textOf(tree)).toContain('+1 −1')
  })
  test('mono diff has no color props', () => {
    const tree = editDiffCard('a.ts', 'a', 'b', makeCtx({ theme: monoTheme })) as unknown as TNode
    expect(colorProps(tree)).toEqual([])
  })
  test('256-color theme gets ansi256 backgrounds, 16 gets none', () => {
    const t256 = { ...fixtureTheme, depth: '256' as const }
    const tree = editDiffCard('a.ts', 'a', 'b', makeCtx({ theme: t256 })) as unknown as TNode
    expect(String(rowWith(tree, 'b').props.backgroundColor)).toMatch(/^ansi256\(/)
    const t16 = { ...fixtureTheme, depth: '16' as const }
    const tree16 = editDiffCard('a.ts', 'a', 'b', makeCtx({ theme: t16 })) as unknown as TNode
    expect(findAll(tree16, n => 'backgroundColor' in n.props).length).toBe(0)
  })
  test('writeCard rows are all additions', () => {
    const content = Array.from({ length: 55 }, (_, i) => `l${i}`).join('\n')
    const tree = writeCard('a.ts', content, makeCtx()) as unknown as TNode
    expect(ofType(tree, 'Code').length).toBe(0)
    expect(findAll(tree, n => 'backgroundColor' in n.props).length).toBe(40)
    expect(textOf(tree)).toContain('+15 more lines')
  })
  test('resultDiffCard numbers, fold and expand', () => {
    const lines50 = Array.from({ length: 50 }, (_, i) => `+n${i}`)
    const out = { structuredPatch: [{ oldStart: 1, oldLines: 0, newStart: 1, newLines: 50, lines: lines50 }] }
    let toggled = 0
    const ctx = makeCtx()
    const folded = resultDiffCard('a.ts', out, ctx, places, false, () => void toggled++) as unknown as TNode
    expect(ofType(folded, 'Code').length).toBe(0)
    expect(findAll(folded, n => 'backgroundColor' in n.props).length).toBe(20)
    const b = buttons(folded)[0]!
    expect(buttonLabel(b)).toBe('+30 more lines')
    press(b)
    expect(toggled).toBe(1)
    const open = resultDiffCard('a.ts', out, ctx, places, true, () => {}) as unknown as TNode
    expect(findAll(open, n => 'backgroundColor' in n.props).length).toBe(50)
    expect(buttonLabel(buttons(open)[0]!)).toBe('show less')
    const patch = [{ oldStart: 9, oldLines: 2, newStart: 9, newLines: 2, lines: [' keep', '-old', '+new'] }]
    const small = resultDiffCard('a.ts', { structuredPatch: patch }, ctx, places, false, () => {}) as unknown as TNode
    const text = textOf(small)
    expect(text).toContain(' 9  9   keep')
    expect(text).toContain('10    - old')
    expect(text).toContain('   10 + new')
  })
})

describe('tokenizer stays linear on hostile input', () => {
  const langs = ['bash', 'ts', 'json', 'python', 'go', 'rust', 'java', 'ruby', 'php', 'sql', 'yaml', 'toml', 'css', 'html', 'dockerfile', 'makefile', 'markdown', 'diff', 'text']
  const payloads = ['a'.repeat(1990), ' '.repeat(1990) + 'x', ' '.repeat(1990) + '=', '- '.repeat(990) + 'k', '"' + '\\\\'.repeat(990), '/*' + '*'.repeat(1990), '<a ' + 'b="'.repeat(600), '$'.repeat(1990), '{{'.repeat(990), '1.'.repeat(990), 'a-'.repeat(990) + '!']
  test('every language × payload under 100ms', () => {
    for (const lang of langs) for (const p of payloads) {
      const t0 = performance.now()
      tokenize(p, lang)
      expect([lang, performance.now() - t0 < 100]).toEqual([lang, true])
    }
  })
  test('toml keys still highlight', () => {
    const [line] = tokenize('  name = "lumen"', 'toml')
    expect(line!.some(t => t.kind === 'property' && t.text === 'name')).toBe(true)
  })
})
