import { describe, expect, test } from 'bun:test'
import { exportHtml, searchTranscript, toggleBookmark, type Bookmark, type Hit, type Msg } from '../../hooks/dev'
import { searchPane } from '../../hooks/render/searchPane'
import { buttonLabel, buttons, countNodes, fakeElements, findAll, hasUndefinedProps, makeCtx, ofType, press, textOf, type TNode } from './harness'

const theme = {
  background: '#101010',
  text: '#eeeeee',
  muted: '#777777',
  accent: '#a1a1a1',
  heading: '#b2b2b2',
  border: '#444444',
  inlineCode: '#f6f6f6',
  link: '#1166ff',
  success: '#22cc22',
  danger: '#cc2222',
  warning: '#ccaa22',
  info: '#2288cc',
}

const u = (text: string): Msg => ({ role: 'user', text, toolUses: [] })
const a = (text: string, toolUses: Msg['toolUses'] = []): Msg => ({ role: 'assistant', text, toolUses })
const html = (msgs: Msg[]) => exportHtml(msgs, { title: 'T <b>', theme, generatedAt: '2026-10-11' })

describe('exportHtml', () => {
  test('structure', () => {
    const out = html([u('hi'), a('hello')])
    expect(out.startsWith('<!doctype html>')).toBe(true)
    expect(out).toContain('<title>T &lt;b&gt;</title>')
    expect(out).toContain('2026-10-11')
    expect(out).not.toContain('<script')
    expect(out).not.toMatch(/https?:\/\/[^"' ]*\.(css|js|png)/)
  })

  test('escapes everything and never emits script', () => {
    const out = html([
      u('<script>alert(1)</script> & "q" \'s\''),
      a('Reply <script>alert(1)</script>\n\n<script>alert(2)</script>\n\n<div onclick="x()">hi</div>\n\n`<script>`', [
        { tool: 'Bash', input: { command: '<script>alert(3)</script>' } },
      ]),
    ])
    expect(out.toLowerCase()).not.toContain('<script')
    expect(out).toContain('&lt;script&gt;')
    expect(out).toContain('&amp; &quot;q&quot; &#39;s&#39;')
    expect(out).not.toContain('<div onclick')
  })

  test('only safe link schemes are linked', () => {
    const out = html([a('[bad](javascript:alert(1)) [data](data:text/html,x) [ok](https://example.com/a) [mail](mailto:a@b.co)')])
    expect(out).not.toContain('javascript:')
    expect(out).not.toContain('data:text')
    expect(out).toContain('<a href="https://example.com/a" rel="noopener noreferrer">ok</a>')
    expect(out).toContain('href="mailto:a@b.co"')
  })

  test('tables, code, alerts, lists, details, hr, quote', () => {
    const md = [
      '# Title',
      '',
      '| a | b |',
      '|:--|--:|',
      '| 1 | 2 |',
      '',
      '```ts',
      'const x = 1 < 2',
      '```',
      '',
      '> [!WARNING]',
      '> careful',
      '',
      '- [x] done',
      '- [ ] todo',
      '',
      '1. one',
      '',
      '> quoted',
      '',
      '---',
      '',
      '<details><summary>More</summary>',
      '',
      'inner',
      '',
      '</details>',
    ].join('\n')
    const out = html([a(md)])
    expect(out).toContain('<h1>Title</h1>')
    expect(out).toContain('<table>')
    expect(out).toContain('text-align:left')
    expect(out).toContain('text-align:right')
    expect(out).toContain('<pre><code class="language-ts">const x = 1 &lt; 2</code></pre>')
    expect(out).toContain('<aside class="alert warning">')
    expect(out).toContain('<input type="checkbox" disabled checked>')
    expect(out).toContain('<input type="checkbox" disabled>')
    expect(out).toContain('<ol>')
    expect(out).toContain('<blockquote>')
    expect(out).toContain('<hr>')
    expect(out).toContain('<details><summary>More</summary>')
  })

  test('tool uses are collapsed and summarized; tool-result user turns skipped', () => {
    const out = exportHtml(
      [u('go'), a('', [{ tool: 'Read', input: { file_path: '/a/b.ts' } }]), { role: 'user', text: 'result text', toolUses: [], toolResults: [{}] }],
      { title: 't', theme, generatedAt: 'now' },
    )
    expect(out).toContain('<details class="tools"><summary>1 tool call</summary>')
    expect(out).toContain('/a/b.ts')
    expect(out).not.toContain('result text')
  })
})

const withInput = () => makeCtx({ el: { ...fakeElements, Input: (all: Record<string, unknown>) => ({ type: 'Input', props: (({ children: _c, ...p }) => p)(all), children: [] }) } as never })

const convo: Msg[] = [u('find the needle here'), a('no match'), u('another needle in a haystack'), a('needle again')]

describe('searchPane', () => {
  const actions = () => {
    const log: string[] = []
    return {
      log,
      a: {
        onQuery: (q: string) => void log.push(`q:${q}`),
        onCopy: (h: Hit) => void log.push(`c:${h.messageIndex}`),
        onBookmark: (h: Hit) => void log.push(`b:${h.messageIndex}`),
        onRemoveBookmark: (id: string) => void log.push(`r:${id}`),
      },
    }
  }

  test('input, highlight, buttons and bookmarks', () => {
    const hits = searchTranscript(convo, 'needle')
    const marked: Bookmark[] = toggleBookmark([], hits[0]!, 1)
    const { log, a: acts } = actions()
    const tree = searchPane({ query: 'needle', hits, bookmarks: marked }, withInput(), acts, 20) as unknown as TNode
    const input = ofType(tree, 'Input')[0]!
    expect(input.props.key).toBe('lumen-search')
    expect(input.props.placeholder).toBe('search this session…')
    expect(input.props.value).toBe('needle')
    expect(input.props.submitLabel).toBe('search')
    ;(input.props.onSubmit as (v: string) => void)('x')
    const bold = findAll(tree, n => n.type === 'Text' && n.props.bold === true && textOf(n).toLowerCase() === 'needle')
    expect(bold.length).toBeGreaterThanOrEqual(hits.length)
    const labels = buttons(tree).map(buttonLabel)
    expect(labels).toContain('⧉')
    expect(labels).toContain('◆')
    expect(labels).toContain('◇')
    expect(labels).toContain('✕')
    expect(textOf(tree)).toContain('Bookmarks (1)')
    press(buttons(tree).find(b => buttonLabel(b) === '⧉')!)
    press(buttons(tree).find(b => buttonLabel(b) === '✕')!)
    expect(log).toEqual(['q:x', `c:${hits[0]!.messageIndex}`, `r:${marked[0]!.id}`])
    expect(hasUndefinedProps(tree)).toBe(false)
  })

  test('respects room', () => {
    const many: Msg[] = Array.from({ length: 40 }, (_, i) => u(`needle ${i}`))
    const hits = searchTranscript(many, 'needle', { limit: 100 })
    const { a: acts } = actions()
    const small = searchPane({ query: 'needle', hits, bookmarks: [] }, withInput(), acts, 6) as unknown as TNode
    const big = searchPane({ query: 'needle', hits, bookmarks: [] }, withInput(), acts, 30) as unknown as TNode
    expect(buttons(small).filter(b => buttonLabel(b) === '⧉').length).toBeLessThanOrEqual(6)
    expect(buttons(small).length).toBeLessThan(buttons(big).length)
    expect(countNodes(small)).toBeLessThan(countNodes(big))
  })

  test('empty query renders only the input', () => {
    const { a: acts } = actions()
    const tree = searchPane({ query: '', hits: [], bookmarks: [] }, withInput(), acts, 10) as unknown as TNode
    expect(ofType(tree, 'Input').length).toBe(1)
    expect(buttons(tree).length).toBe(0)
  })
})
