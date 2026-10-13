import { describe, expect, test } from 'bun:test'
import { DEFAULT_STYLE, type Block, type RenderStyle } from '../../hooks/contracts'
import { parseFull } from '../../hooks/parse'
import { copyReplyRule, isNarration, renderBlocks, renderReply, replyGutter, strWidth } from '../../hooks/render'
import { buttonLabel, buttons, colorProps, countNodes, findAll, fixtureTheme, makeCtx, monoTheme, ofType, para, press, t, text, textOf, type TNode } from './harness'

const style = (over: Partial<RenderStyle>): { style: RenderStyle } => ({ style: { ...DEFAULT_STYLE, ...over } })
const render = (blocks: Block[], over = {}) => {
  const ctx = makeCtx(over)
  return { ctx, tree: renderBlocks(blocks, ctx) as unknown as TNode }
}
const table = (header: string[], rows: string[][]): Block => ({
  type: 'table',
  align: header.map(() => null),
  header: header.map(c => [t(c)]),
  rows: rows.map(r => r.map(c => [t(c)])),
})
const lines = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n')
const code = (value: string, isOpen = false): Block => ({ type: 'code', lang: 'ts', meta: null, value, isOpen })
const link = (href: string, label: string): Block => para({ type: 'link', href, children: [t(label)] })
const allStrings = (n: TNode): string[] => {
  const out: string[] = []
  const visit = (x: TNode | string): void => {
    if (typeof x === 'string') out.push(x)
    else {
      for (const v of Object.values(x.props)) if (typeof v === 'string') out.push(v)
      x.children.forEach(visit)
    }
  }
  visit(n)
  return out
}

describe('P1 no emoji', () => {
  test('demo render has no Extended_Pictographic code points', () => {
    const blocks: Block[] = [
      { type: 'heading', depth: 1, children: [t('T')] },
      ...(['note', 'tip', 'important', 'warning', 'caution'] as const).map((kind): Block => ({ type: 'alert', kind, children: [text('x')] })),
      { type: 'list', ordered: false, start: 1, items: [{ checked: true, children: [text('a')] }, { checked: false, children: [text('b')] }] },
      { type: 'quote', children: [text('q')] },
      code(lines(40)),
      table(['a'], [['1']]),
      { type: 'details', summary: 's', children: [text('x')] },
      para(t('x'), { type: 'footnoteRef', label: '1' }),
      { type: 'footnotes', items: [{ label: '1', children: [text('n')] }] },
    ]
    for (const taskStyle of ['checks', 'ticks', 'box', 'progress'] as const) {
      const { tree } = render(blocks, style({ taskStyle }))
      const bad = allStrings(tree).filter(s => /\p{Extended_Pictographic}/u.test(s))
      expect(bad).toEqual([])
    }
  })
})

describe('P1 link safety', () => {
  test('https and local http become Link', () => {
    for (const href of ['https://a.dev/x', 'http://localhost:3000/a', 'http://127.0.0.1/']) {
      expect(ofType(render([link(href, 'l')]).tree, 'Link').length).toBe(1)
    }
  })

  test('http, mailto, file, javascript are styled text with host disclosure', () => {
    const http = render([link('http://example.com/a', 'site')]).tree
    expect(ofType(http, 'Link').length).toBe(0)
    expect(textOf(http)).toBe('site (example.com)')
    expect(ofType(http, 'Text').some(x => x.props.color === fixtureTheme.tokens.link)).toBe(true)
    const mail = render([link('mailto:a@b.dev', 'mail me')]).tree
    expect(ofType(mail, 'Link').length).toBe(0)
    expect(textOf(mail)).toBe('mail me (a@b.dev)')
    const file = render([link('file:///Users/x/a.ts', 'a.ts')]).tree
    expect(ofType(file, 'Link').length).toBe(0)
    expect(ofType(file, 'Text').some(x => x.props.color === fixtureTheme.tokens.path)).toBe(true)
    const js = render([link('javascript:alert(1)', 'bad')]).tree
    expect(ofType(js, 'Link').length).toBe(0)
    expect(textOf(js)).toBe('bad')
  })

  test('no disclosure when label already shows the host', () => {
    expect(textOf(render([link('http://example.com', 'example.com')]).tree)).toBe('example.com')
  })
})

describe('P1 code unframed', () => {
  const engine = style({ codeHighlight: 'engine' })
  test('no border, header then indented Code', () => {
    const { tree } = render([code(lines(5))], engine)
    expect(ofType(tree, 'Box').some(b => b.props.borderStyle !== undefined)).toBe(false)
    const indented = ofType(tree, 'Box').find(b => b.props.paddingLeft === 2 && ofType(b, 'Code').length === 1)
    expect(indented).toBeTruthy()
    expect(textOf(tree)).toContain('5 lines')
  })

  test('fold at over 30 lines to 20 with show less', () => {
    const folded = render([code(lines(31))], engine)
    expect(String(ofType(folded.tree, 'Code')[0]!.props.source).split('\n').length).toBe(20)
    expect(buttons(folded.tree).map(buttonLabel)).toContain('+11 more lines')
    const open = render([code(lines(31))], { ...engine, folded: new Set(['m1:code:0']) })
    expect(buttons(open.tree).map(buttonLabel)).toContain('show less')
    expect(render([code(lines(30))], engine).tree).toBeTruthy()
    expect(buttons(render([code(lines(30))], engine).tree).map(buttonLabel)).toEqual(['⧉ copy'])
  })

  test('copyButtons false hides copy and fold', () => {
    const { tree } = render([code(lines(50))], style({ copyButtons: false, codeHighlight: 'engine' }))
    expect(buttons(tree).length).toBe(0)
    expect(String(ofType(tree, 'Code')[0]!.props.source).split('\n').length).toBe(50)
  })
})

describe('P1 reply helpers', () => {
  test('replyGutter draws the accent dot only for the first block', () => {
    const ctx = makeCtx()
    const first = replyGutter(true, ctx) as unknown as TNode
    expect(first.props.width).toBe(2)
    expect(textOf(first)).toBe('●')
    expect(ofType(first, 'Text')[0]!.props.color).toBe(fixtureTheme.tokens.accent)
    expect(textOf(replyGutter(false, ctx) as unknown as TNode)).toBe('')
  })

  test('renderReply is a row of gutter and body narrowed by 2', () => {
    const ctx = makeCtx({ columns: 40 })
    const tree = renderReply([{ type: 'rule' }], ctx, { isFirstOfReply: true }) as unknown as TNode
    expect(tree.props.flexDirection).toBe('row')
    expect(textOf(tree)).toBe('●' + '─'.repeat(38))
  })

  test('copyReplyRule needs more than one block', () => {
    expect(copyReplyRule([text('a')], 'a')).toBeNull()
    expect(copyReplyRule([text('a'), text('b')], 'a\n\nb')).toBe('a\n\nb')
  })

  test('isNarration is a single paragraph', () => {
    expect(isNarration([text('a')])).toBe(true)
    expect(isNarration([text('a'), text('b')])).toBe(false)
    expect(isNarration([{ type: 'rule' }])).toBe(false)
  })
})

describe('P2 copy buttons on lists, quotes, alerts', () => {
  test('list copy is faithful markdown', () => {
    const blocks = parseFull('- [x] done\n- [ ] todo\n  - nested **b**\n\n3. x')
    const list = blocks[0]!
    const { tree, ctx } = render([list])
    const b = buttons(tree)
    expect(b.length).toBe(1)
    press(b[0]!)
    expect(ctx.calls.copies[0]).toBe('- [x] done\n- [ ] todo\n  - nested **b**')
  })

  test('ordered numbers preserved', () => {
    const { tree, ctx } = render(parseFull('3. a\n4. b\n5. c\n6. d'))
    press(buttons(tree)[0]!)
    expect(ctx.calls.copies[0]).toBe('3. a\n4. b\n5. c\n6. d')
  })

  test('short plain lists get no copy button', () => {
    const { tree } = render(parseFull('- a\n- b'))
    expect(buttons(tree).length).toBe(0)
  })

  test('quote and alert copy without the > prefix', () => {
    const q = render(parseFull('> one\n> two'))
    press(buttons(q.tree)[0]!)
    expect(q.ctx.calls.copies[0]).toBe('one\ntwo')
    const a = render(parseFull('> [!TIP]\n> do it'))
    press(buttons(a.tree)[0]!)
    expect(a.ctx.calls.copies[0]).toBe('do it')
  })

  test('copyButtons false removes them all', () => {
    const src = parseFull('- a\n\n> q\n\n> [!NOTE]\n> n\n\n| a |\n|---|\n| 1 |\n\n<details><summary>s</summary>\n\nx\n\n</details>')
    const { tree } = render(src, style({ copyButtons: false }))
    expect(buttons(tree)).toEqual([])
    expect(textOf(tree)).toContain('x')
  })
})

describe('P2 tables', () => {
  const rows = [['a', '1'], ['b', '2']]
  const tl = (tree: TNode) => findAll(tree, n => n.type === 'Text' && textOf(n).length > 3).map(textOf)

  test('box has a double header rule', () => {
    const out = tl(render([table(['H', 'V'], rows)]).tree)
    expect(out.some(l => /^╞═+╪═+╡$/.test(l))).toBe(true)
  })

  test('rules style has no outer box and rules between rows', () => {
    const out = tl(render([table(['H', 'V'], rows)], style({ tableStyle: 'rules' })).tree)
    expect(out.some(l => /[╭╰│]/.test(l))).toBe(false)
    expect(out.filter(l => /^─+$/.test(l)).length).toBe(2)
  })

  test('grid has heavy header rule, minimal only a header rule', () => {
    const grid = tl(render([table(['H', 'V'], rows)], style({ tableStyle: 'grid' })).tree)
    expect(grid.some(l => /^━+┿━+$/.test(l) || /^━+$/.test(l))).toBe(true)
    const min = tl(render([table(['H', 'V'], rows)], style({ tableStyle: 'minimal' })).tree)
    expect(min.filter(l => /^─+$/.test(l) || /^─+───+$/.test(l)).length).toBe(1)
    expect(min.some(l => /[│╭]/.test(l))).toBe(false)
  })

  test('every style fits the columns', () => {
    for (const tableStyle of ['box', 'rules', 'grid', 'minimal'] as const) {
      const { tree } = render([table(['Name', 'Note'], [['alpha', 'a fairly long description that must wrap somewhere']])], { columns: 30, ...style({ tableStyle }) })
      for (const l of tl(tree)) expect(strWidth(l)).toBeLessThanOrEqual(30)
    }
  })

  test('copy art is a fenced boxed table, long path kept whole', () => {
    const path = '/very/long/path/to/some/deeply/nested/directory/file-name.ts'
    const { tree, ctx } = render([table(['k', 'v'], [['p', path], ['q', 'x '.repeat(80).trim()]])], { columns: 60 })
    press(buttons(tree).find(b => buttonLabel(b) === '⧉ art')!)
    const art = ctx.calls.copies[0]!
    expect(art.startsWith('```\n╭')).toBe(true)
    expect(art.endsWith('╯\n```')).toBe(true)
    expect(art).toContain(path)
    expect(art).toContain('╞')
    for (const l of art.split('\n').slice(1, -1)) expect(strWidth(l)).toBeLessThanOrEqual(110)
  })

  test('column keeps a 30 char word when width allows', () => {
    const word = 'abcdefghijklmnopqrstuvwxyz0123'
    const { tree } = render([table(['a', 'b'], [[word, 'x '.repeat(40).trim()]])], { columns: 60 })
    expect(tl(tree).some(l => l.includes(word))).toBe(true)
  })

  test('300 row table stays under the node budget', () => {
    const many = Array.from({ length: 300 }, (_, i) => [`row ${i}`, `${i}ms`, 'text', '/src/a.ts'])
    for (const tableStyle of ['box', 'rules', 'grid', 'minimal'] as const) {
      expect(countNodes(render([table(['a', 'b', 'c', 'd'], many)], { columns: 100, ...style({ tableStyle }) }).tree)).toBeLessThan(20000)
    }
  })
})

describe('P2 footnotes', () => {
  test('numbered by first reference order, listed under a rule', () => {
    const blocks = parseFull('see[^b] and[^a] and[^b]\n\n[^a]: first note\n[^b]: second note')
    const { tree } = render(blocks)
    const all = textOf(tree)
    expect(all).toContain('see¹ and² and¹')
    expect(all).toContain('────')
    expect(all.indexOf('¹second note')).toBeGreaterThan(-1)
    expect(all.indexOf('²first note')).toBeGreaterThan(all.indexOf('¹second note'))
  })

  test('undefined refs stay literal', () => {
    expect(textOf(render(parseFull('hello[^zz]')).tree)).toBe('hello[^zz]')
  })

  test('multi digit superscripts', () => {
    const refs = Array.from({ length: 11 }, (_, i) => `x[^n${i}]`).join(' ')
    const defs = Array.from({ length: 11 }, (_, i) => `[^n${i}]: d${i}`).join('\n')
    expect(textOf(render(parseFull(`${refs}\n\n${defs}`)).tree)).toContain('x¹¹')
  })
})

describe('P2 inline math', () => {
  test('italic unicode, amounts untouched', () => {
    const { tree } = render(parseFull('speed $\\alpha \\le x^2$ costs $5 and $HOME'))
    expect(textOf(tree)).toBe('speed α ≤ x² costs $5 and $HOME')
    expect(ofType(tree, 'Text').some(x => x.props.italic === true && textOf(x) === 'α ≤ x²')).toBe(true)
  })
})

describe('P2 headings', () => {
  const h = (depth: 1 | 2 | 3 | 4): Block => ({ type: 'heading', depth, children: [t('Hello')] })
  test('banner', () => {
    const { tree } = render([h(1), h(2), h(3), h(4)], { columns: 60 })
    expect(ofType(tree, 'Box').some(b => b.props.borderStyle === 'round' && textOf(b) === 'Hello')).toBe(true)
    expect(findAll(tree, n => textOf(n) === '━━━━━').length).toBeGreaterThan(0)
    const four = ofType(tree, 'Text').filter(x => textOf(x) === 'Hello' && x.props.bold === true && x.props.color === undefined)
    expect(four.length).toBe(1)
  })
  test('bold has no box or rule', () => {
    const { tree } = render([h(1), h(2)], style({ headingStyle: 'bold' }))
    expect(ofType(tree, 'Box').some(b => b.props.borderStyle !== undefined)).toBe(false)
    expect(textOf(tree)).toBe('HelloHello')
  })
  test('underline draws a rule under H1/H2', () => {
    const { tree } = render([h(1), h(2)], style({ headingStyle: 'underline' }))
    expect(textOf(tree)).toBe('Hello═════Hello─────')
  })
  test('uppercase uppercases H1 only', () => {
    const { tree } = render([h(1), h(2)], style({ headingStyle: 'uppercase' }))
    expect(textOf(tree)).toBe('HELLOHello')
  })
})

describe('P2 auto-color toggles', () => {
  const p = [para(t('took 250ms at src/a/b.ts'))]
  test('numbers off', () => {
    const { tree } = render(p, style({ highlightNumbers: false }))
    expect(ofType(tree, 'Text').some(x => x.props.color === fixtureTheme.tokens.number)).toBe(false)
    expect(ofType(tree, 'Text').some(x => x.props.color === fixtureTheme.tokens.path)).toBe(true)
  })
  test('paths off', () => {
    const { tree } = render(p, style({ highlightPaths: false }))
    expect(ofType(tree, 'Text').some(x => x.props.color === fixtureTheme.tokens.path)).toBe(false)
    expect(ofType(tree, 'Text').some(x => x.props.color === fixtureTheme.tokens.number)).toBe(true)
  })
})

describe('P2 task styles', () => {
  const list: Block = {
    type: 'list',
    ordered: false,
    start: 1,
    items: [{ checked: true, children: [text('a')] }, { checked: false, children: [text('b')] }],
  }
  const marks = (taskStyle: RenderStyle['taskStyle']) => ofType(render([list], style({ taskStyle })).tree, 'Text').map(textOf)
  test('checks', () => {
    const m = marks('checks')
    expect(m).toContain('[✓]')
    expect(m).toContain('[ ]')
    const done = ofType(render([list]).tree, 'Text').find(x => textOf(x) === 'a' && x.props.strikethrough === true)!
    expect(done).toBeTruthy()
    expect(done.props.dimColor).toBe(true)
  })
  test('ticks and box', () => {
    for (const m of ['✓', '○']) expect(marks('ticks')).toContain(m)
    for (const m of ['✓', '□']) expect(marks('box')).toContain(m)
  })
  test('progress bar only in progress mode', () => {
    expect(textOf(render([list], style({ taskStyle: 'progress' })).tree)).toContain('1/2 done ▰▰▰▰▰▱▱▱▱▱')
    for (const s of ['checks', 'ticks', 'box'] as const) expect(textOf(render([list], style({ taskStyle: s })).tree)).not.toContain('done ▰')
  })
})

describe('P2 mono and no-buttons', () => {
  test('mono has no colors with the new features', () => {
    const blocks = parseFull('# T\n\n- [x] a\n\n> q\n\n| a |\n|---|\n| 1 |\n\nx[^1] $\\alpha$ [l](http://e.com)\n\n[^1]: n')
    const { tree } = render(blocks, { theme: monoTheme })
    expect(colorProps(tree)).toEqual([])
  })

  test('copyButtons false: nothing pressable anywhere', () => {
    const src = parseFull('# T\n\n```ts\n' + lines(40) + '\n```\n\n- a\n\n| a |\n|---|\n| 1 |')
    expect(buttons(render(src, style({ copyButtons: false })).tree)).toEqual([])
  })
})
