import { describe, expect, test } from 'bun:test'
import type { Block } from '../../hooks/contracts'
import { parse } from '../../hooks/parse'
import { texIsComplete, texToUnicode } from '../../hooks/parse/tex'
import * as R from '../../hooks/render'
import { sliceByWidth } from '../../hooks/render/width'
import { isRtlBlock, mirrorTable } from '../../hooks/render/rtl'
import type { RenderCtx } from '../../hooks/contracts'
import { buttonLabel, buttons, colorProps, countNodes, findAll, makeCtx, monoTheme, ofType, press, textOf, totalChars, type TNode } from './harness'

const { budgetBlocks, budgetLabel, guardText, guessLang, strWidth } = R
const renderBlocks = (b: readonly Block[], c: RenderCtx): TNode => R.renderBlocks(b, c) as unknown as TNode
const renderSummary = (b: readonly Block[], c: RenderCtx): TNode => R.renderSummary(b, c) as unknown as TNode
const jsonOutputCard = (t: string, c: RenderCtx): TNode | null => R.jsonOutputCard(t, c) as unknown as TNode | null

describe('size guard', () => {
  const huge = (): string => {
    const parts: string[] = []
    let size = 0
    let i = 0
    while (size < 2_000_000) {
      const chunk = i % 5 === 4 ? '```ts\n' + Array.from({ length: 80 }, (_, k) => `const v${k} = ${k} + ${i}`).join('\n') + '\n```' : `Paragraph ${i} ` + 'lorem ipsum dolor sit amet '.repeat(70)
      parts.push(chunk)
      size += chunk.length
      i++
    }
    return parts.join('\n\n')
  }

  test('2 MB reply stays under node and char caps with a fold', () => {
    const blocks = parse(huge())
    const ctx = makeCtx({ columns: 100 })
    const tree = renderBlocks(blocks, ctx)
    expect(countNodes(tree)).toBeLessThan(20000)
    expect(totalChars(tree)).toBeLessThan(100000)
    const fold = buttons(tree).find(b => buttonLabel(b).includes('more blocks'))
    expect(fold).toBeDefined()
    expect(buttonLabel(fold!)).toMatch(/^… \d+ more blocks \(.+ (KB|B)\) · show all$/)
    press(fold!)
    expect(ctx.calls.toggles).toEqual(['m1:budget'])
  })

  test('expanded state stays under caps and offers show less', () => {
    const blocks = parse(huge())
    const ctx = makeCtx({ columns: 100, folded: new Set(['m1:budget']) })
    const tree = renderBlocks(blocks, ctx)
    expect(countNodes(tree)).toBeLessThan(40000)
    expect(buttons(tree).some(b => buttonLabel(b) === 'show less')).toBe(true)
  })

  test('small replies pass through untouched', () => {
    const blocks = parse('hello\n\n```ts\nconst a = 1\n```')
    const r = budgetBlocks(blocks)
    expect(r.blocks).toBe(blocks)
    expect(r.hiddenBlocks).toBe(0)
  })

  test('single huge code block is cut to 400 lines with a note', () => {
    const code = '```\n' + Array.from({ length: 5000 }, (_, i) => `line ${i}`).join('\n') + '\n```'
    const r = budgetBlocks(parse(code))
    const c = r.blocks[0] as Extract<Block, { type: 'code' }>
    expect(c.value.split('\n').length).toBe(400)
    expect((r.blocks[1] as Extract<Block, { type: 'html' }>).value).toContain('4600 more lines')
  })

  test('single huge paragraph is clipped', () => {
    const r = budgetBlocks(parse('word '.repeat(200000)))
    expect(r.blocks.length).toBe(1)
    expect(r.clipped).toBe(true)
    const tree = renderBlocks(parse('word '.repeat(200000)), makeCtx())
    expect(totalChars(tree)).toBeLessThan(100000)
  })

  test('label format', () => {
    expect(budgetLabel(1, 500)).toBe('… 1 more block (500 B) · show all')
    expect(budgetLabel(7, 20480)).toBe('… 7 more blocks (20 KB) · show all')
  })

  test('guardText keeps head 200 and tail 20', () => {
    const text = Array.from({ length: 1000 }, (_, i) => `l${i}`).join('\n')
    const out = guardText(text).split('\n')
    expect(out[0]).toBe('l0')
    expect(out[199]).toBe('l199')
    expect(out[200]).toContain('780 lines omitted')
    expect(out[out.length - 1]).toBe('l999')
    expect(out.length).toBe(221)
    expect(guardText('a\nb')).toBe('a\nb')
  })
})

describe('summary', () => {
  test('label, muted, quote bar', () => {
    const tree = renderSummary(parse('We discussed X.\n\n- a\n- b'), makeCtx())
    expect(textOf(tree)).toContain('⟳ Summary of earlier conversation')
    expect(textOf(tree)).toContain('We discussed X.')
    expect(findAll(tree, n => n.props.borderStyle === 'quote').length).toBe(1)
  })

  test('mono has no color props', () => {
    const tree = renderSummary(parse('plain'), makeCtx({ theme: monoTheme }))
    expect(colorProps(tree)).toEqual([])
  })
})

describe('guessLang', () => {
  const cases: [string, string | null][] = [
    ['#!/bin/bash\necho hi', 'bash'],
    ['$ npm install\nadded 3 packages', 'bash'],
    ['❯ git status', 'bash'],
    ['git commit -m "x"\ngit push', 'bash'],
    ['{"a": 1, "b": [1,2]}', 'json'],
    ['[1, 2, 3]', 'json'],
    ["import { a } from 'b'\nexport const x = () => 1", 'ts'],
    ['const x = 1;\nconsole.log(x)', 'ts'],
    ['def foo(x):\n    return x', 'python'],
    ['from os import path\nprint(path)', 'python'],
    ['package main\n\nfunc main() {}', 'go'],
    ['fn main() {\n    let mut x = 1;\n}', 'rust'],
    ['impl Foo for Bar {}', 'rust'],
    ['SELECT id FROM users WHERE id = 1', 'sql'],
    ['CREATE TABLE t (id int)', 'sql'],
    ['<div class="a">\n  <p>x</p>\n</div>', 'html'],
    ['name: app\nversion: 1\nitems:\n  - a\n  - b', 'yaml'],
    ['[server]\nport = 8080\nhost = "x"', 'toml'],
    ['@@ -1,2 +1,2 @@\n-a\n+b', 'diff'],
    ['--- a/f\n+++ b/f\n@@ -1 +1 @@\n-a\n+b', 'diff'],
    ['Error: boom\n    at foo (/a/b.js:1:2)\n    at bar (/a/b.js:3:4)', null],
    ['just some words here', null],
    ['', null],
  ]
  for (const [src, want] of cases) {
    test(JSON.stringify(src.slice(0, 30)), () => {
      expect(guessLang(src)).toBe(want)
    })
  }

  test('untagged fence header shows dimmed ~lang', () => {
    const tree = renderBlocks(parse('```\n$ ls -la\n```'), makeCtx())
    expect(textOf(tree)).toContain('~bash')
    const tagged = renderBlocks(parse('```bash\nls\n```'), makeCtx())
    expect(textOf(tagged)).not.toContain('~')
  })

  test('open fences are not guessed while streaming', () => {
    const tree = renderBlocks(parse('```\n$ ls'), makeCtx())
    expect(textOf(tree)).not.toContain('~bash')
  })
})

describe('json viewer', () => {
  const big = JSON.stringify({ name: 'x', list: Array.from({ length: 30 }, (_, i) => ({ id: i, tags: ['a', 'b'] })), deep: { a: { b: { c: 1 } } } }, null, 2)

  test('long json fence renders a tree with copy of raw', () => {
    const ctx = makeCtx()
    const tree = renderBlocks(parse('```json\n' + big + '\n```'), ctx)
    expect(textOf(tree)).toContain('list [30]')
    expect(textOf(tree)).not.toContain('"tags"')
    const copy = buttons(tree).find(b => buttonLabel(b) === '⧉ copy')!
    press(copy)
    expect(JSON.parse(ctx.calls.copies[0]!)).toEqual(JSON.parse(big))
  })

  test('collapsed folds toggle via onToggleFold and expand when set', () => {
    const ctx = makeCtx()
    const tree = renderBlocks(parse('```json\n' + big + '\n```'), ctx)
    const fold = buttons(tree).find(b => buttonLabel(b).includes('{2}'))
    expect(fold).toBeDefined()
    press(fold!)
    expect(ctx.calls.toggles.length).toBe(1)
    const opened = renderBlocks(parse('```json\n' + big + '\n```'), makeCtx({ folded: new Set([ctx.calls.toggles[0]!]) }))
    expect(textOf(opened).length).toBeGreaterThan(textOf(tree).length)
  })

  test('untagged json is detected and labelled', () => {
    const tree = renderBlocks(parse('```\n' + big + '\n```'), makeCtx())
    expect(textOf(tree)).toContain('~json')
  })

  test('short json stays a code block', () => {
    const tree = renderBlocks(parse('```json\n{"a":1}\n```'), makeCtx())
    expect(textOf(tree)).toContain('json')
    expect(textOf(tree)).not.toContain('{1}')
  })

  test('jsonOutputCard', () => {
    expect(jsonOutputCard('not json', makeCtx())).toBeNull()
    expect(jsonOutputCard('"str"', makeCtx())).toBeNull()
    const card = jsonOutputCard(JSON.stringify({ a: { b: 1 }, c: [1, 2] }), makeCtx())!
    expect(textOf(card)).toContain('a {1}')
    expect(textOf(card)).toContain('c [2]')
  })

  test('mono has no color props', () => {
    const card = jsonOutputCard(big, makeCtx({ theme: monoTheme }))!
    expect(colorProps(card)).toEqual([])
  })
})

describe('latex', () => {
  test('conversion table', () => {
    expect(texToUnicode('\\frac{a}{b}')).toBe('a/b')
    expect(texToUnicode('\\frac{x+1}{y}')).toBe('(x+1)/y')
    expect(texToUnicode('\\frac{x^{2}}{y}')).toBe('(x²)/y')
    expect(texToUnicode('\\sqrt{x}')).toBe('√x')
    expect(texToUnicode('\\sqrt{x+1}')).toBe('√(x+1)')
    expect(texToUnicode('\\sum_{i=1}^{n} i')).toBe('Σᵢ₌₁ⁿ i')
    expect(texToUnicode('\\int_0^1 x\\,dx')).toBe('∫₀¹ x dx')
    expect(texToUnicode('\\alpha + \\beta \\leq \\infty')).toBe('α + β ≤ ∞')
    expect(texToUnicode('a \\cdot b \\times c')).toBe('a · b × c')
    expect(texToUnicode('x^{2}+y_{1}')).toBe('x²+y₁')
  })

  test('matrices become rows', () => {
    expect(texToUnicode('\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}')).toBe('(a  b)\n(c  d)')
  })

  test('completeness detection', () => {
    expect(texIsComplete(texToUnicode('\\alpha^2'))).toBe(true)
    expect(texIsComplete(texToUnicode('\\foo{x}'))).toBe(false)
  })

  test('math block renders centered italic with copy of raw tex', () => {
    const ctx = makeCtx()
    const tree = renderBlocks(parse('$$\n\\frac{a}{b} = \\sqrt{x}\n$$'), ctx)
    expect(textOf(tree)).toContain('a/b = √x')
    expect(textOf(tree)).toContain('math')
    expect(ofType(tree, 'Code').length).toBe(0)
    expect(findAll(tree, n => n.type === 'Text' && n.props.italic === true).length).toBeGreaterThan(0)
    expect(findAll(tree, n => n.props.alignItems === 'center').length).toBeGreaterThan(0)
    press(buttons(tree)[0]!)
    expect(ctx.calls.copies[0]).toContain('\\frac{a}{b}')
  })

  test('unknown commands keep the raw Code fallback', () => {
    const tree = renderBlocks(parse('$$\n\\weird{x}\n$$'), makeCtx())
    expect(ofType(tree, 'Code').length).toBe(1)
  })
})

describe('inline html tags', () => {
  const kids = (md: string): Block => parse(md)[0]!
  const types = (md: string): string[] => ((kids(md) as Extract<Block, { type: 'paragraph' }>).children).map(i => i.type)

  test('br becomes break', () => {
    expect(types('a<br>b<br/>c')).toEqual(['text', 'break', 'text', 'break', 'text'])
  })

  test('kbd chip', () => {
    const tree = renderBlocks(parse('Press <kbd>Ctrl</kbd>+<kbd>C</kbd> now'), makeCtx())
    expect(textOf(tree)).toBe('Press [Ctrl]+[C] now')
    expect(findAll(tree, n => n.props.bold === true).length).toBe(2)
  })

  test('sub and sup', () => {
    expect(textOf(renderBlocks(parse('H<sub>2</sub>O and x<sup>2</sup> and a<sup>q!</sup>'), makeCtx()))).toBe('H₂O and x² and a^(q!)')
  })

  test('b, i, code, a, img', () => {
    expect(types('<b>x</b> <i>y</i> <em>z</em> <code>c</code>')).toEqual(['strong', 'text', 'emphasis', 'text', 'emphasis', 'text', 'code'])
    const link = (kids('<a href="https://example.com/x">hi</a>') as Extract<Block, { type: 'paragraph' }>).children[0]!
    expect(link).toEqual({ type: 'link', href: 'https://example.com/x', children: [{ type: 'text', value: 'hi' }] })
    expect(textOf(renderBlocks(parse('see <img src="a.png" alt="Logo"> here'), makeCtx()))).toBe('see [image: Logo] here')
  })

  test('scripts and unknown tags stay escaped muted text', () => {
    const tree = renderBlocks(parse('x <script>alert(1)</script> <span style="a">y</span>'), makeCtx())
    expect(textOf(tree)).toContain('<script>')
    expect(textOf(tree)).toContain('<span style="a">')
    expect(ofType(tree, 'Link').length).toBe(0)
  })

  test('unclosed tags degrade to raw text while streaming', () => {
    expect(textOf(renderBlocks(parse('a <b>bold'), makeCtx()))).toBe('a <b>bold')
  })

  test('javascript href is not a link', () => {
    const tree = renderBlocks(parse('<a href="javascript:alert(1)">x</a>'), makeCtx())
    expect(ofType(tree, 'Link').length).toBe(0)
  })
})

describe('rtl', () => {
  const ar = 'مرحبا بالعالم هذا نص عربي طويل'

  test('block direction', () => {
    expect(isRtlBlock(parse(ar)[0]!)).toBe(true)
    expect(isRtlBlock(parse('hello world')[0]!)).toBe(false)
    expect(isRtlBlock(parse('```\n' + ar + '\n```')[0]!)).toBe(false)
  })

  test('paragraph is right aligned', () => {
    const tree = renderBlocks(parse(ar), makeCtx())
    expect(findAll(tree, n => n.props.justifyContent === 'flex-end').length).toBe(1)
    const ltr = renderBlocks(parse('hello'), makeCtx())
    expect(findAll(ltr, n => n.props.justifyContent === 'flex-end').length).toBe(0)
  })

  test('list bullets move to the right', () => {
    const tree = renderBlocks(parse(`- ${ar}\n- ${ar}`), makeCtx())
    const rows = findAll(tree, n => n.type === 'Box' && n.props.flexDirection === 'row' && n.props.justifyContent === 'flex-end')
    expect(rows.length).toBe(2)
    expect(textOf(rows[0]!).endsWith('•')).toBe(true)
  })

  test('quote bar on the right', () => {
    const tree = renderBlocks(parse(`> ${ar}`), makeCtx())
    const row = findAll(tree, n => n.props.justifyContent === 'flex-end' && n.props.flexDirection === 'row')[0]!
    expect(row.children[row.children.length - 1]).toMatchObject({ props: { borderStyle: 'quote' } })
  })

  test('table columns mirror', () => {
    const md = '| أ | ب |\n| :-- | --: |\n| ج | د |'
    const b = parse(md)[0] as Extract<Block, { type: 'table' }>
    const m = mirrorTable(b)
    expect(m.header[0]).toEqual(b.header[1])
    expect(m.align).toEqual(['left', 'right'])
    expect(m.rows[0]![0]).toEqual(b.rows[0]![1])
    const tree = renderBlocks([b], makeCtx())
    const text = textOf(tree)
    expect(text.indexOf('ب')).toBeLessThan(text.indexOf('أ'))
  })

  test('code stays ltr inside rtl lists', () => {
    const tree = renderBlocks(parse(`- ${ar}\n\n  \`\`\`\n  const a = 1\n  \`\`\``), makeCtx())
    expect(textOf(tree)).toContain('const a = 1')
  })
})

describe('nesting', () => {
  test('table inside a list item', () => {
    const tree = renderBlocks(parse('- item\n\n  | a | b |\n  | - | - |\n  | 1 | 2 |'), makeCtx())
    expect(textOf(tree)).toContain('│ 1 │ 2 │')
  })

  test('table inside a quote', () => {
    const tree = renderBlocks(parse('> | a | b |\n> | - | - |\n> | 1 | 2 |'), makeCtx())
    expect(textOf(tree)).toContain('│ 1 │ 2 │')
    expect(findAll(tree, n => n.props.borderStyle === 'quote').length).toBe(1)
  })

  test('nested blockquotes', () => {
    const tree = renderBlocks(parse('> one\n>\n> > two\n> >\n> > > three'), makeCtx())
    expect(findAll(tree, n => n.props.borderStyle === 'quote').length).toBe(3)
    expect(textOf(tree)).toContain('three')
  })

  test('quote inside list inside quote', () => {
    const tree = renderBlocks(parse('> - a\n>   > deep'), makeCtx())
    expect(textOf(tree)).toContain('deep')
  })
})

describe('emoji width', () => {
  test('zwj, vs16, flags, modifiers', () => {
    expect(strWidth('👩‍💻')).toBe(2)
    expect(strWidth('👨‍👩‍👧')).toBe(2)
    expect(strWidth('❤️')).toBe(2)
    expect(strWidth('❤')).toBe(1)
    expect(strWidth('🇻🇳')).toBe(2)
    expect(strWidth('👍🏽')).toBe(2)
    expect(strWidth('🏳️‍🌈')).toBe(2)
    expect(strWidth('a👩‍💻b')).toBe(4)
  })

  test('sliceByWidth keeps zwj sequences whole', () => {
    expect(sliceByWidth('👩‍💻xy', 2)).toEqual(['👩‍💻', 'xy'])
  })
})
