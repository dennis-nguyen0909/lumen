import { describe, expect, test } from 'bun:test'
import { DEFAULT_STYLE } from '../../hooks/contracts'
import type { Block, Inline } from '../../hooks/contracts'
import { renderBlocks, strWidth, fitWidths, tokenizePlain, copyReplyButton } from '../../hooks/render'
import {
  buttonLabel,
  buttons,
  colorProps,
  countNodes,
  findAll,
  fixtureTheme,
  hasUndefinedProps,
  makeCtx,
  monoTheme,
  ofType,
  para,
  press,
  t,
  text,
  textOf,
  totalChars,
  type TNode,
} from './harness'

const tableBlock = (header: string[], rows: string[][], align: ('left' | 'center' | 'right' | null)[] = []): Block => ({
  type: 'table',
  align: header.map((_, i) => align[i] ?? null),
  header: header.map(c => [t(c)]),
  rows: rows.map(r => r.map(c => [t(c)])),
})

const tableLines = (tree: TNode): string[] =>
  findAll(tree, n => n.type === 'Text' && textOf(n).length > 1 && /^[╭│├╞╰]/.test(textOf(n))).map(textOf)

const code = (value: string, lang: string | null = 'ts', isOpen = false): Block => ({ type: 'code', lang, meta: null, value, isOpen })

const render = (blocks: Block[], over = {}) => {
  const ctx = makeCtx(over)
  return { ctx, tree: renderBlocks(blocks, ctx) as unknown as TNode }
}

describe('width', () => {
  test('wide chars count 2', () => {
    expect(strWidth('abc')).toBe(3)
    expect(strWidth('日本語')).toBe(6)
    expect(strWidth('✅ ok')).toBe(5)
    expect(strWidth('é')).toBe(1)
  })
})

describe('inline', () => {
  test('styles and auto colors', () => {
    const inl: Inline[] = [
      t('took 250ms on v2.14.0 at 99.9% using 16Gi in ~/x and src/a/b.ts:12 '),
      { type: 'strong', children: [t('bold')] },
      { type: 'emphasis', children: [t('it')] },
      { type: 'delete', children: [t('del')] },
      { type: 'code', value: 'x()' },
    ]
    const { tree } = render([para(...inl)])
    const texts = ofType(tree, 'Text')
    const byColor = (c: string) => texts.filter(x => x.props.color === c).map(textOf)
    const tk = fixtureTheme.tokens
    expect(byColor(tk.number)).toEqual(['250ms', 'v2.14.0', '99.9%', '16Gi'])
    expect(byColor(tk.path)).toEqual(['~/x', 'src/a/b.ts:12'])
    expect(texts.some(x => x.props.bold === true && textOf(x) === 'bold')).toBe(true)
    expect(texts.some(x => x.props.italic === true)).toBe(true)
    expect(texts.some(x => x.props.strikethrough === true)).toBe(true)
    expect(byColor(tk.inlineCode)).toEqual(['x()'])
  })

  test('plain words are not colored', () => {
    expect(tokenizePlain('and/or utf8 H2 TCP/IP').every(p => p.kind === null)).toBe(true)
  })

  test('links: safe href becomes Link, unsafe plain text', () => {
    const { tree } = render([
      para({ type: 'link', href: 'https://a.dev', children: [t('ok')] }, t(' '), { type: 'link', href: 'javascript:alert(1)', children: [t('bad')] }),
    ])
    const links = ofType(tree, 'Link')
    expect(links.length).toBe(1)
    expect(links[0]!.props.href).toBe('https://a.dev')
    expect(textOf(tree)).toContain('bad')
  })

  test('adjacent same-style runs merge', () => {
    const { tree } = render([para(t('a'), t('b'), t('c'))])
    expect(textOf(tree)).toBe('abc')
    expect(countNodes(tree)).toBeLessThan(6)
  })

  test('footnoteRef', () => {
    const { tree } = render([para(t('x'), { type: 'footnoteRef', label: '2' })])
    expect(textOf(tree)).toBe('x[^2]')
  })
})

describe('heading', () => {
  test('h1 banner, h2 rule sized to the label, h3 accent', () => {
    const { tree } = render([
      { type: 'heading', depth: 1, children: [t('Title')] },
      { type: 'heading', depth: 2, children: [t('Sub')] },
      { type: 'heading', depth: 3, children: [t('Small')] },
    ], { columns: 40 })
    const boxes = ofType(tree, 'Box')
    expect(boxes.some(b => b.props.borderStyle === 'round' && textOf(b) === 'Title')).toBe(true)
    expect(findAll(tree, n => textOf(n) === '━'.repeat(3)).length).toBeGreaterThan(0)
    const small = ofType(tree, 'Text').find(x => textOf(x) === 'Small' && x.props.bold === true)!
    expect(small.props.color).toBe(fixtureTheme.tokens.accent)
  })
})

describe('table', () => {
  const header = ['Name', 'Latency', 'Note']
  const rows = [
    ['alpha', '250ms', 'fast path with a fairly long description that must wrap somewhere'],
    ['beta', '1.2s', 'slow'],
  ]

  test('lines never exceed columns and share one width', () => {
    for (const columns of [120, 60, 45]) {
      const { tree } = render([tableBlock(header, rows)], { columns })
      const lines = tableLines(tree)
      expect(lines.length).toBeGreaterThan(4)
      const widths = new Set(lines.map(strWidth))
      expect(widths.size).toBe(1)
      expect(Math.max(...widths)).toBeLessThanOrEqual(columns)
    }
  })

  test('CJK alignment', () => {
    const { tree } = render([tableBlock(['名前', 'v'], [['日本語テキスト', 'x'], ['ok', 'y']])], { columns: 40 })
    const widths = new Set(tableLines(tree).map(strWidth))
    expect(widths.size).toBe(1)
  })

  test('alignment honored', () => {
    const { tree } = render([tableBlock(['A', 'B'], [['x', 'longer value']], ['left', 'right'])], { columns: 60 })
    const row = tableLines(tree).find(l => l.includes('longer value') && l.includes('x'))!
    const hdr = tableLines(tree).find(l => l.includes('A') && l.includes('B'))!
    expect(hdr.endsWith('B │')).toBe(true)
    expect(row.startsWith('│ x ')).toBe(true)
  })

  test('header color bold, border color', () => {
    const { tree } = render([tableBlock(header, rows)])
    const head = ofType(tree, 'Text').find(x => textOf(x) === 'Name')!
    expect(head.props.bold).toBe(true)
    expect(head.props.color).toBe(fixtureTheme.tokens.tableHeader)
    expect(ofType(tree, 'Text').some(x => x.props.color === fixtureTheme.tokens.border)).toBe(true)
  })

  test('cards when min widths do not fit', () => {
    const wide = Array.from({ length: 9 }, (_, i) => `column${i}`)
    const { tree } = render([tableBlock(wide, [wide.map((_, i) => `value-${i}`)])], { columns: 50 })
    expect(tableLines(tree).length).toBe(0)
    const cards = ofType(tree, 'Box').filter(b => b.props.borderStyle === 'round')
    expect(cards.length).toBe(1)
    expect(textOf(cards[0]!)).toContain('column3: value-3')
  })

  test('copy buttons md and tsv', () => {
    const block: Block = {
      type: 'table',
      align: ['left', 'right'],
      header: [[t('A')], [t('B')]],
      rows: [[[{ type: 'strong', children: [t('x|y')] }], [t('2')]]],
    }
    const { tree, ctx } = render([block])
    const bs = buttons(tree)
    expect(bs.map(buttonLabel)).toEqual(['⧉ md', '⧉ tsv', '⧉ art'])
    press(bs[0]!)
    press(bs[1]!)
    expect(ctx.calls.copies[0]).toBe('| A | B |\n| :--- | ---: |\n| **x\\|y** | 2 |')
    expect(ctx.calls.copies[1]).toBe('A\tB\nx|y\t2')
  })

  test('link footnotes listed under table', () => {
    const block: Block = {
      type: 'table',
      align: [null],
      header: [[t('Docs')]],
      rows: [[[{ type: 'link', href: 'https://a.dev/x', children: [t('guide')] }]], [[{ type: 'link', href: 'https://a.dev/x', children: [t('again')] }]]],
    }
    const { tree } = render([block])
    const all = textOf(tree)
    expect(all).toContain('[1] https://a.dev/x')
    expect(all).not.toContain('[2] https')
    expect(ofType(tree, 'Link').length).toBe(2)
  })

  test('300 rows stay well under the node limit', () => {
    const many = Array.from({ length: 300 }, (_, i) => [`row ${i}`, `${i * 3}ms`, 'some text here', '/src/a/b.ts'])
    const { tree } = render([tableBlock(['a', 'b', 'c', 'd'], many)], { columns: 100 })
    const n = countNodes(tree)
    console.log('node count 300x4 table:', n)
    expect(n).toBeLessThan(20000)
    expect(totalChars(tree)).toBeLessThan(100000)
  })

  test('huge tables are truncated under the budget', () => {
    const many = Array.from({ length: 3000 }, (_, i) => [`row ${i}`, 'x', 'y', 'z'])
    const { tree } = render([tableBlock(['a', 'b', 'c', 'd'], many)], { columns: 100 })
    const n = countNodes(tree)
    console.log('node count 3000x4 table:', n)
    expect(n).toBeLessThan(20000)
    expect(totalChars(tree)).toBeLessThan(100000)
    expect(textOf(tree)).toContain('more rows not drawn')
  })

  test('fitWidths shrinks the longest first', () => {
    expect(fitWidths([10, 50, 20], [5, 8, 6], 60)).toEqual([10, 30, 20])
    expect(fitWidths([10, 50], [20, 30], 40)).toBeNull()
  })
})

describe('code (engine mode)', () => {
  const engine = { style: { ...DEFAULT_STYLE, codeHighlight: 'engine' as const } }
  const lines = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n')

  test('short code: header, copy button, Code element', () => {
    const { tree, ctx } = render([code(lines(5))], engine)
    const c = ofType(tree, 'Code')[0]!
    expect(c.props.language).toBe('ts')
    expect(c.props.startLine).toBeUndefined()
    expect(textOf(tree)).toContain('ts')
    expect(textOf(tree)).toContain('5 lines')
    const b = buttons(tree)
    expect(b.map(buttonLabel)).toEqual(['⧉ copy'])
    press(b[0]!)
    expect(ctx.calls.copies).toEqual([lines(5)])
  })

  test('line numbers over 10 lines', () => {
    const { tree } = render([code(lines(12))], engine)
    expect(ofType(tree, 'Code')[0]!.props.startLine).toBe(1)
  })

  test('folds over 30 lines and toggles', () => {
    const { tree, ctx } = render([code(lines(100))], engine)
    expect(String(ofType(tree, 'Code')[0]!.props.source).split('\n').length).toBe(20)
    const more = buttons(tree).find(b => buttonLabel(b) === '+80 more lines')!
    press(more)
    expect(ctx.calls.toggles).toEqual(['m1:code:0'])
    const open = render([code(lines(100))], { ...engine, folded: new Set(['m1:code:0']) })
    expect(String(ofType(open.tree, 'Code')[0]!.props.source).split('\n').length).toBe(100)
  })

  test('no buttons while streaming', () => {
    const { tree } = render([code(lines(100), 'ts', true)], engine)
    expect(buttons(tree).length).toBe(0)
    expect(String(ofType(tree, 'Code')[0]!.props.source).split('\n').length).toBe(100)
  })

  test('json with 400 lines still uses Code', () => {
    const { tree } = render([code(lines(400), 'json')], engine)
    expect(ofType(tree, 'Code').length).toBe(1)
  })

  test('math uses latex Code', () => {
    const { tree } = render([{ type: 'math', value: '\\foo{x}' }])
    expect(ofType(tree, 'Code')[0]!.props.language).toBe('latex')
    expect(textOf(tree)).toContain('math')
  })
})

describe('diagram', () => {
  const mermaid = code('graph TD; A-->B', 'mermaid')

  test('ok: lines as Text rows, buttons', () => {
    const { tree, ctx } = render([mermaid])
    expect(textOf(tree)).toContain('│ A │')
    expect(ctx.calls.diagrams).toEqual(['mermaid:graph TD; A-->B'])
    const bs = buttons(tree)
    expect(bs.map(buttonLabel)).toEqual(['⧉ source', '⧉ art'])
    press(bs[1]!)
    expect(ctx.calls.copies).toEqual(['┌───┐\n│ A │\n└───┘'])
  })

  test('colors grid merges runs and resolves tokens', () => {
    const { tree } = render([mermaid], {
      drawDiagram: () => ({ ok: true, kind: 'chart', lines: ['abcd'], colors: [['series:4', 'series:4', 'muted', null]], alt: '' }),
    })
    const colored = ofType(tree, 'Text').filter(x => x.props.color !== undefined && textOf(x).match(/^(ab|c)$/))
    expect(colored.map(x => [textOf(x), x.props.color])).toEqual([
      ['ab', fixtureTheme.tokens.series[1]],
      ['c', fixtureTheme.tokens.muted],
    ])
  })

  test('failure falls back to source with a note', () => {
    const { tree } = render([mermaid], { drawDiagram: () => ({ ok: false, kind: 'mermaid', reason: 'bad syntax' }) })
    expect(textOf(tree)).toContain('diagram not drawn: bad syntax')
    expect(ofType(tree, 'Code')[0]!.props.source).toBe('graph TD; A-->B')
  })

  test('throwing drawer is contained', () => {
    const { tree } = render([mermaid], {
      drawDiagram: () => {
        throw new Error('boom')
      },
    })
    expect(textOf(tree)).toContain('diagram not drawn: boom')
  })

  test('streaming placeholder does not draw', () => {
    const { tree, ctx } = render([code('graph', 'mermaid', true)])
    expect(textOf(tree)).not.toContain('drawing…')
    expect(ctx.calls.diagrams.length).toBe(0)
  })
})

describe('list', () => {
  const item = (s: string, checked: boolean | null = null, extra: Block[] = []) => ({ checked, children: [text(s), ...extra] })

  test('ordered and unordered markers by depth', () => {
    const inner: Block = { type: 'list', ordered: false, start: 1, items: [item('inner')] }
    const { tree } = render([
      { type: 'list', ordered: false, start: 1, items: [item('a', null, [inner])] },
      { type: 'list', ordered: true, start: 9, items: [item('x'), item('y')] },
    ])
    const marks = ofType(tree, 'Text').map(textOf)
    expect(marks).toContain('•')
    expect(marks).toContain('◦')
    expect(marks).toContain('9.')
    expect(marks).toContain('10.')
  })

  test('task list progress and done styling', () => {
    const { tree } = render([
      { type: 'list', ordered: false, start: 1, items: [item('a', true), item('b', true), item('c', true), item('d', false), item('e', false)] },
    ])
    expect(textOf(tree)).not.toContain('done ▰')
    const marks = ofType(tree, 'Text').map(textOf)
    expect(marks.filter(m => m === '[✓]').length).toBe(3)
    expect(marks.filter(m => m === '[ ]').length).toBe(2)
    const done = ofType(tree, 'Text').find(x => textOf(x) === 'a' && x.props.strikethrough === true)
    expect(done).toBeTruthy()
    expect(done!.props.dimColor).toBe(true)
  })
})

describe('quote, alert, details', () => {
  test('quote has accent border', () => {
    const { tree } = render([{ type: 'quote', children: [text('hi')] }])
    const q = ofType(tree, 'Box').find(b => b.props.borderStyle === 'quote')!
    expect(q.props.borderColor).toBe(fixtureTheme.tokens.accent)
  })

  test('alert kinds', () => {
    const map = { note: 'info', tip: 'tip', important: 'important', warning: 'warning', caution: 'danger' } as const
    for (const [kind, token] of Object.entries(map)) {
      const { tree } = render([{ type: 'alert', kind: kind as keyof typeof map, children: [text('body')] }])
      const box = ofType(tree, 'Box').find(b => b.props.borderStyle === 'round')!
      expect(box.props.borderColor).toBe(fixtureTheme.tokens[token])
      expect(textOf(tree)).toContain('body')
    }
    const { tree } = render([{ type: 'alert', kind: 'warning', children: [text('b')] }])
    expect(textOf(tree)).toContain('▲ Warning')
  })

  test('details collapsed by default, expands via folded set', () => {
    const block: Block = { type: 'details', summary: 'More', children: [text('secret')] }
    const closed = render([block])
    expect(textOf(closed.tree)).not.toContain('secret')
    const b = buttons(closed.tree)[0]!
    expect(buttonLabel(b)).toBe('▸ More')
    press(b)
    expect(closed.ctx.calls.toggles).toEqual(['m1:details:0'])
    const open = render([block], { folded: new Set(['m1:details:0']) })
    expect(textOf(open.tree)).toContain('secret')
    expect(buttonLabel(buttons(open.tree)[0]!)).toBe('▾ More')
  })
})

describe('misc and layout', () => {
  test('rule spans columns', () => {
    const { tree } = render([{ type: 'rule' }], { columns: 33 })
    expect(textOf(tree)).toBe('─'.repeat(33))
  })

  test('footnotes and html', () => {
    const { tree } = render([{ type: 'html', value: '<div>' }, { type: 'footnotes', items: [{ label: '1', children: [text('note body')] }] }])
    expect(textOf(tree)).toContain('<div>')
    expect(textOf(tree)).toContain('¹')
    expect(textOf(tree)).toContain('note body')
  })

  test('blocks separated by a blank row', () => {
    const { tree } = render([text('a'), text('b')])
    expect(tree.props.gap).toBe(1)
  })

  test('small tables sit side by side, big ones stack', () => {
    const small = tableBlock(['a'], [['x']])
    const side = render([small, small], { columns: 100 })
    const row = ofType(side.tree, 'Box').find(b => b.props.flexWrap === 'wrap')!
    expect(row.props.columnGap).toBe(3)
    expect(row.props.flexDirection).toBe('row')
    expect(row.children.length).toBe(2)
    const narrow = render([small, small], { columns: 30 })
    expect(ofType(narrow.tree, 'Box').some(b => b.props.flexWrap === 'wrap')).toBe(false)
    const solo = render([small])
    expect(ofType(solo.tree, 'Box').some(b => b.props.flexWrap === 'wrap')).toBe(false)
  })

  test('copy reply button', () => {
    const ctx = makeCtx()
    const b = copyReplyButton(ctx, '# md') as unknown as TNode
    press(b)
    expect(ctx.calls.copies).toEqual(['# md'])
  })
})

describe('mono theme', () => {
  const blocks: Block[] = [
    { type: 'heading', depth: 1, children: [t('T')] },
    { type: 'heading', depth: 2, children: [t('T2')] },
    para(t('250ms ~/x '), { type: 'code', value: 'c' }, { type: 'link', href: 'https://a.dev', children: [t('l')] }),
    tableBlock(['a', 'b'], [['1', '2']]),
    code('x'),
    code('graph', 'mermaid'),
    { type: 'alert', kind: 'tip', children: [text('x')] },
    { type: 'quote', children: [text('x')] },
    { type: 'list', ordered: false, start: 1, items: [{ checked: true, children: [text('a')] }, { checked: false, children: [text('b')] }] },
    { type: 'rule' },
    { type: 'math', value: 'x' },
    { type: 'details', summary: 's', children: [text('x')] },
  ]

  test('no color props anywhere, no undefined props', () => {
    const ctx = makeCtx({ theme: monoTheme })
    const tree = renderBlocks(blocks, ctx) as unknown as TNode
    expect(colorProps(tree)).toEqual([])
    expect(hasUndefinedProps(tree)).toBe(false)
    expect(ofType(tree, 'Text').some(x => x.props.bold === true)).toBe(true)
  })

  test('color theme has no undefined props either', () => {
    const tree = renderBlocks(blocks, makeCtx()) as unknown as TNode
    expect(hasUndefinedProps(tree)).toBe(false)
  })
})
