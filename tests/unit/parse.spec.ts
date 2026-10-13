/// <reference types="bun" />
import { beforeEach, describe, expect, test } from 'bun:test'
import type { Block, Inline } from '../../hooks/contracts'
import { clearParseCache, parse, parseFull } from '../../hooks/parse'
import { texToUnicode } from '../../hooks/parse/tex'

const first = (text: string): Block => parseFull(text)[0]!
const plain = (inl: Inline[]): string =>
  inl.map((i) => ('value' in i ? i.value : 'children' in i ? plain(i.children) : '')).join('')

beforeEach(() => clearParseCache())

describe('block constructs', () => {
  test('headings with depth', () => {
    const blocks = parseFull('# One\n\n### Three\n')
    expect(blocks.map((b) => (b.type === 'heading' ? b.depth : 0))).toEqual([1, 3])
  })

  test('paragraph with inlines', () => {
    const b = first('a **b** *c* ~~d~~ `e` [f](http://x.y) ![g](i.png "t") h  \ni <span>j</span> $k$')
    expect(b.type).toBe('paragraph')
    const types = (b as Extract<Block, { type: 'paragraph' }>).children.map((i) => i.type)
    expect(types).toContain('strong')
    expect(types).toContain('emphasis')
    expect(types).toContain('delete')
    expect(types).toContain('code')
    expect(types).toContain('link')
    expect(types).toContain('image')
    expect(types).toContain('break')
    expect(types).toContain('html')
    const kids = (b as Extract<Block, { type: 'paragraph' }>).children
    expect(kids.find((i) => i.type === 'link')).toEqual({
      type: 'link',
      href: 'http://x.y',
      children: [{ type: 'text', value: 'f' }],
    })
    expect(kids.find((i) => i.type === 'image')).toEqual({ type: 'image', src: 'i.png', alt: 'g' })
  })

  test('inline math becomes italic unicode without dollars', () => {
    const b = first('see $x^2 + \\alpha \\le \\rho_1$ now') as Extract<Block, { type: 'paragraph' }>
    expect(plain(b.children)).toBe('see x² + α ≤ ρ₁ now')
    expect(b.children.some((i) => i.type === 'emphasis')).toBe(true)
  })

  test('tex commands map to unicode', () => {
    expect(texToUnicode('\\sum_{i=1}^{n} x_i \\times \\infty \\to \\pm\\approx')).toBe('Σᵢ₌₁ⁿ xᵢ × ∞ → ±≈')
    expect(texToUnicode('\\frac{a}{b+c}')).toBe('a/(b+c)')
    expect(texToUnicode('\\sqrt{x}')).toBe('√x')
    expect(texToUnicode('\\cdot \\ne \\ge')).toBe('· ≠ ≥')
  })

  test('amounts and shell vars stay literal', () => {
    const a = first('costs $5 and $6 now') as Extract<Block, { type: 'paragraph' }>
    expect(plain(a.children)).toBe('costs $5 and $6 now')
    expect(a.children.some((i) => i.type === 'emphasis')).toBe(false)
    const b = first('use $HOME dir') as Extract<Block, { type: 'paragraph' }>
    expect(plain(b.children)).toBe('use $HOME dir')
  })

  test('fenced code with lang and meta', () => {
    const b = first('```ts title="a.ts"\nconst x = 1\n```\n')
    expect(b).toEqual({ type: 'code', lang: 'ts', meta: 'title="a.ts"', value: 'const x = 1', isOpen: false })
  })

  test('indented code is closed', () => {
    const b = first('    plain\n    code\n') as Extract<Block, { type: 'code' }>
    expect(b.type).toBe('code')
    expect(b.lang).toBeNull()
    expect(b.isOpen).toBe(false)
  })

  test('blockquote', () => {
    const b = first('> hello\n> world') as Extract<Block, { type: 'quote' }>
    expect(b.type).toBe('quote')
    expect(b.children[0]!.type).toBe('paragraph')
  })

  test('thematic break and math block', () => {
    const blocks = parseFull('---\n\n$$\nE = mc^2\n$$\n')
    expect(blocks[0]).toEqual({ type: 'rule' })
    expect(blocks[1]).toEqual({ type: 'math', value: 'E = mc^2' })
  })

  test('html block', () => {
    expect(first('<div>hi</div>\n')).toEqual({ type: 'html', value: '<div>hi</div>' })
  })
})

describe('alerts', () => {
  for (const kind of ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION']) {
    test(kind, () => {
      const b = first(`> [!${kind}]\n> Body text here`) as Extract<Block, { type: 'alert' }>
      expect(b.type).toBe('alert')
      expect(b.kind as string).toBe(kind.toLowerCase())
      expect(b.children).toHaveLength(1)
      expect(plain((b.children[0] as Extract<Block, { type: 'paragraph' }>).children)).toBe('Body text here')
    })
  }

  test('marker on same line as text and multi paragraph', () => {
    const b = first('> [!tip] inline\n>\n> second') as Extract<Block, { type: 'alert' }>
    expect(b.kind).toBe('tip')
    expect(b.children).toHaveLength(2)
    expect(plain((b.children[0] as Extract<Block, { type: 'paragraph' }>).children)).toBe('inline')
  })

  test('marker only', () => {
    const b = first('> [!NOTE]') as Extract<Block, { type: 'alert' }>
    expect(b.type).toBe('alert')
    expect(b.children).toEqual([])
  })

  test('unknown marker stays a quote', () => {
    expect(first('> [!FOO]\n> x').type).toBe('quote')
  })
})

describe('lists', () => {
  test('ordered start and task items', () => {
    const b = first('3. a\n4. b') as Extract<Block, { type: 'list' }>
    expect(b.ordered).toBe(true)
    expect(b.start).toBe(3)
    const t = first('- [x] done\n- [ ] todo\n- plain') as Extract<Block, { type: 'list' }>
    expect(t.ordered).toBe(false)
    expect(t.start).toBe(1)
    expect(t.items.map((i) => i.checked)).toEqual([true, false, null])
  })

  test('nested list with code fence inside item', () => {
    const md = '- outer\n  - inner\n\n    ```js\n    let a = 1\n    ```\n- second\n'
    const b = first(md) as Extract<Block, { type: 'list' }>
    expect(b.items).toHaveLength(2)
    const inner = b.items[0]!.children.find((c) => c.type === 'list') as Extract<Block, { type: 'list' }>
    const code = inner.items[0]!.children.find((c) => c.type === 'code') as Extract<Block, { type: 'code' }>
    expect(code.lang).toBe('js')
    expect(code.value).toBe('let a = 1')
    expect(code.isOpen).toBe(false)
  })

  test('open fence inside a list item', () => {
    const b = first('1. step\n\n   ```sh\n   npm i') as Extract<Block, { type: 'list' }>
    const code = b.items[0]!.children.find((c) => c.type === 'code') as Extract<Block, { type: 'code' }>
    expect(code.isOpen).toBe(true)
  })
})

describe('tables', () => {
  test('align, header, rows', () => {
    const b = first('| a | b | c | d |\n|:--|:-:|--:|---|\n| 1 | 2 | 3 | 4 |\n| **x** | y | z | w |') as Extract<
      Block,
      { type: 'table' }
    >
    expect(b.align).toEqual(['left', 'center', 'right', null])
    expect(b.header.map(plain)).toEqual(['a', 'b', 'c', 'd'])
    expect(b.rows).toHaveLength(2)
    expect(b.rows[1]![0]![0]!.type).toBe('strong')
  })

  test('escaped pipe inside inline code', () => {
    const b = first('| expr | desc |\n|---|---|\n| `a \\| b` | or |\n| x \\| y | z |') as Extract<
      Block,
      { type: 'table' }
    >
    expect(b.rows).toHaveLength(2)
    expect(b.rows[0]).toHaveLength(2)
    const cell = b.rows[0]![0]![0]! as Extract<Inline, { type: 'code' }>
    expect(cell.type).toBe('code')
    expect(cell.value).toBe('a | b')
    expect(plain(b.rows[1]![0]!)).toBe('x | y')
  })
})

describe('details', () => {
  test('single html node details', () => {
    const b = first('<details><summary>Title</summary>Body **bold**</details>') as Extract<Block, { type: 'details' }>
    expect(b.type).toBe('details')
    expect(b.summary).toBe('Title')
    expect(b.children[0]!.type).toBe('paragraph')
  })

  test('multi block details with fence and blank lines', () => {
    const md =
      'before\n\n<details>\n<summary>More info</summary>\n\nParagraph one\n\n```py\nprint(1)\n```\n\n- a\n- b\n\n</details>\n\nafter'
    const blocks = parseFull(md)
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'details', 'paragraph'])
    const d = blocks[1] as Extract<Block, { type: 'details' }>
    expect(d.summary).toBe('More info')
    expect(d.children.map((c) => c.type)).toEqual(['paragraph', 'code', 'list'])
  })

  test('unclosed details while streaming', () => {
    const blocks = parseFull('<details>\n<summary>S</summary>\n\nbody')
    expect(blocks).toHaveLength(1)
    const d = blocks[0] as Extract<Block, { type: 'details' }>
    expect(d.type).toBe('details')
    expect(d.children.map((c) => c.type)).toEqual(['paragraph'])
  })

  test('nested details', () => {
    const md = '<details>\n<summary>A</summary>\n\n<details>\n<summary>B</summary>\n\ninner\n\n</details>\n\n</details>\n'
    const d = first(md) as Extract<Block, { type: 'details' }>
    expect(d.summary).toBe('A')
    const inner = d.children[0] as Extract<Block, { type: 'details' }>
    expect(inner.type).toBe('details')
    expect(inner.summary).toBe('B')
  })
})

describe('footnotes', () => {
  test('collected into one trailing block', () => {
    const md = 'Text[^1] and more[^note].\n\n[^1]: First.\n\n[^note]: Second\n\n    continued.\n\nTail para'
    const blocks = parseFull(md)
    const last = blocks[blocks.length - 1] as Extract<Block, { type: 'footnotes' }>
    expect(last.type).toBe('footnotes')
    expect(last.items.map((i) => i.label)).toEqual(['1', 'note'])
    expect(blocks.filter((b) => b.type === 'footnotes')).toHaveLength(1)
    const para = blocks[0] as Extract<Block, { type: 'paragraph' }>
    expect(para.children.filter((i) => i.type === 'footnoteRef').map((i) => (i as { label: string }).label)).toEqual([
      '1',
      'note',
    ])
  })
})

describe('streaming open fences', () => {
  test('open then closed', () => {
    const open = first('```ts\nconst a = 1\nconst b') as Extract<Block, { type: 'code' }>
    expect(open.isOpen).toBe(true)
    expect(open.value).toBe('const a = 1\nconst b')
    const closed = first('```ts\nconst a = 1\n```') as Extract<Block, { type: 'code' }>
    expect(closed.isOpen).toBe(false)
  })

  test('just an opening fence', () => {
    expect((first('```') as Extract<Block, { type: 'code' }>).isOpen).toBe(true)
    expect((first('```python\n') as Extract<Block, { type: 'code' }>).isOpen).toBe(true)
  })

  test('longer fence needs longer close', () => {
    const b = first('````md\n```\ninner\n```\n') as Extract<Block, { type: 'code' }>
    expect(b.isOpen).toBe(true)
    const c = first('````md\n```\ninner\n```\n````') as Extract<Block, { type: 'code' }>
    expect(c.isOpen).toBe(false)
  })

  test('tilde fence', () => {
    expect((first('~~~\nx') as Extract<Block, { type: 'code' }>).isOpen).toBe(true)
    expect((first('~~~\nx\n~~~') as Extract<Block, { type: 'code' }>).isOpen).toBe(false)
  })
})

describe('cjk', () => {
  test('text, headings, tables', () => {
    const blocks = parseFull('# 你好，世界\n\n日本語の**太字**です。한국어 텍스트\n\n| 列 | 値 |\n|---|---|\n| あ | い |\n')
    expect(plain((blocks[0] as Extract<Block, { type: 'heading' }>).children)).toBe('你好，世界')
    expect(plain((blocks[1] as Extract<Block, { type: 'paragraph' }>).children)).toBe('日本語の太字です。한국어 텍스트')
    expect((blocks[2] as Extract<Block, { type: 'table' }>).header.map(plain)).toEqual(['列', '値'])
  })
})

describe('cache and references', () => {
  test('same text returns same reference', () => {
    const a = parse('# hi\n\ntext')
    expect(parse('# hi\n\ntext')).toBe(a)
  })

  test('empty text', () => {
    expect(parse('')).toEqual([])
  })

  test('reference definitions resolve', () => {
    const b = parse('see [site][s]\n\n[s]: http://example.com')
    const p = b[0] as Extract<Block, { type: 'paragraph' }>
    expect(p.children.find((i) => i.type === 'link')).toBeTruthy()
  })

  test('cache is bounded', () => {
    for (let i = 0; i < 260; i++) parse(`para ${i}`)
    const a = parse('para 259')
    expect(parse('para 259')).toBe(a)
  })
})

const SAMPLE = [
  '# Release notes',
  '',
  'Intro paragraph with **bold**, `code`, and a [link](https://example.com).',
  '日本語の段落です。',
  '',
  '> [!WARNING]',
  '> Be careful with this.',
  '',
  '## Steps',
  '',
  '1. Install',
  '',
  '   ```sh',
  '   bun install',
  '   ```',
  '',
  '2. Run',
  '   - nested a',
  '   - nested b',
  '',
  '- [x] done',
  '- [ ] todo',
  '',
  '| name | value |',
  '|:-----|------:|',
  '| `a \\| b` | 1 |',
  '| second | 2 |',
  '',
  '<details>',
  '<summary>Extra</summary>',
  '',
  'Hidden **text**.',
  '',
  '```ts',
  'const x = 1',
  '',
  'const y = 2',
  '```',
  '',
  '</details>',
  '',
  '---',
  '',
  '$$',
  'a^2 + b^2 = c^2',
  '$$',
  '',
  '> quote line',
  '> still quote',
  '',
  'Setext heading',
  '---',
  '',
  '    indented code',
  '',
  '<div>',
  'raw html',
  '</div>',
  '',
  '~~~',
  'tilde fence',
  '',
  'with blank',
  '~~~',
  '',
  'Final paragraph line one',
  'line two.',
  '',
  '1. a',
  '2. b',
  '',
  '3. c',
  '',
  'The end.',
].join('\n')

describe('incremental equals full', () => {
  test('every prefix of the sample, growing', () => {
    clearParseCache()
    for (let i = 0; i <= SAMPLE.length; i++) {
      const prefix = SAMPLE.slice(0, i)
      expect(parse(prefix)).toEqual(parseFull(prefix))
    }
  })

  test('chunked growth with sizes 1..37', () => {
    for (const step of [1, 3, 7, 13, 37]) {
      clearParseCache()
      for (let i = 0; i <= SAMPLE.length; i += step) {
        const prefix = SAMPLE.slice(0, i)
        expect(parse(prefix)).toEqual(parseFull(prefix))
      }
      expect(parse(SAMPLE)).toEqual(parseFull(SAMPLE))
    }
  })

  test('interleaved streams and non-extending text', () => {
    clearParseCache()
    const other = '# Other\n\nfoo\n\nbar\n\n```js\nx\n'
    for (let i = 0; i <= SAMPLE.length; i += 5) {
      const a = SAMPLE.slice(0, i)
      const b = other.slice(0, Math.min(other.length, i))
      expect(parse(a)).toEqual(parseFull(a))
      expect(parse(b)).toEqual(parseFull(b))
    }
  })

  test('documents with reference definitions fall back', () => {
    const doc = 'one\n\ntwo [x]\n\nthree\n\n[x]: http://a.b\n\nfour'
    clearParseCache()
    for (let i = 0; i <= doc.length; i++) {
      const p = doc.slice(0, i)
      expect(parse(p)).toEqual(parseFull(p))
    }
  })

  test('footnote documents', () => {
    const doc = 'a[^1]\n\nb\n\n[^1]: note\n\nc'
    clearParseCache()
    for (let i = 0; i <= doc.length; i++) {
      const p = doc.slice(0, i)
      expect(parse(p)).toEqual(parseFull(p))
    }
  })

  test('actually reuses the stable prefix', () => {
    clearParseCache()
    const big = Array.from({ length: 40 }, (_, i) => `paragraph ${i}`).join('\n\n')
    const a = parse(big)
    const b = parse(big + '\n\nmore')
    expect(b.slice(0, a.length - 1)).toEqual(a.slice(0, a.length - 1))
    expect(b[0]).toBe(a[0])
  })
})
