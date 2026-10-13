import { describe, expect, test } from 'bun:test'
import type { Block } from '../../hooks/contracts'
import { DEFAULT_STYLE } from '../../hooks/contracts'
import { editDiffCard, quietRow, writeCard } from '../../hooks/render/toolrows'
import { linearText, renderLinear } from '../../hooks/render/linear'
import { findAll, makeCtx, ofType, para, t, text, textOf, type TNode } from './harness'

const engine = { style: { ...DEFAULT_STYLE, codeHighlight: 'engine' as const } }

const doc: Block[] = [
  { type: 'heading', depth: 2, children: [t('Status')] },
  para(t('Hello '), { type: 'strong', children: [t('world')] }),
  {
    type: 'table',
    align: [null, null, null],
    header: [[t('Service')], [t('p95')], [t('err')]],
    rows: [
      [[t('api')], [t('120ms')], [t('0%')]],
      [[t('web')], [t('80ms')], [t('1%')]],
    ],
  },
  {
    type: 'list',
    ordered: true,
    start: 1,
    items: [
      { checked: null, children: [text('one')] },
      { checked: true, children: [text('two')] },
      { checked: false, children: [text('three')] },
    ],
  },
  { type: 'code', lang: 'typescript', meta: null, value: 'const a = 1\nconst b = 2\n', isOpen: false },
  { type: 'alert', kind: 'warning', children: [text('careful')] },
  { type: 'details', summary: 'More', children: [text('hidden')] },
  { type: 'code', lang: 'mermaid', meta: null, value: 'graph TD\nA-->B', isOpen: false },
  { type: 'quote', children: [text('quoted')] },
  { type: 'rule' },
]

describe('linearText', () => {
  const out = linearText(doc)
  test('no box drawing', () => {
    expect(/[─│┌┐└┘╭╮╰╯═║]/.test(out)).toBe(false)
  })
  test('content', () => {
    expect(out).toContain('Heading level 2: Status')
    expect(out).toContain('Hello world')
    expect(out).toContain('Table, 3 columns, 2 rows.')
    expect(out).toContain('Row 1: Service api, p95 120ms, err 0%')
    expect(out).toContain('List, 3 items.')
    expect(out).toContain('1. one')
    expect(out).toContain('2. done: two')
    expect(out).toContain('3. not done: three')
    expect(out).toContain('Code block, typescript, 2 lines:\nconst a = 1\nconst b = 2')
    expect(out).toContain('Warning: careful')
    expect(out).toContain('Collapsed section: More\nhidden')
    expect(out).toContain('Diagram (mermaid)\nDiagram source follows:\ngraph TD\nA-->B')
  })
  test('renderLinear is plain', () => {
    const ctx = makeCtx()
    const tree = renderLinear(doc, ctx) as unknown as TNode
    expect(findAll(tree, n => n.type === 'Box' && 'borderStyle' in n.props).length).toBe(0)
    expect(findAll(tree, n => 'color' in n.props).length).toBe(0)
    expect(ofType(tree, 'Text').map(textOf).join('\n')).toContain('Heading level 2: Status')
  })
})

describe('toolrows', () => {
  test('editDiffCard', () => {
    const tree = editDiffCard('src/a.ts', 'a\nb\nc', 'a\nx\nc\nd', makeCtx(engine)) as unknown as TNode
    const code = ofType(tree, 'Code')[0]!
    expect(code.props.format).toBe('diff')
    expect(code.props.path).toBe('src/a.ts')
    expect(String(code.props.source)).toContain('@@ -1,3 +1,4 @@')
    const all = textOf(tree)
    expect(all).toContain('src/a.ts')
    expect(all).toContain('+2')
    expect(all).toContain('−1')
  })
  test('writeCard', () => {
    const content = Array.from({ length: 55 }, (_, i) => `l${i}`).join('\n')
    const tree = writeCard('a.ts', content, makeCtx(engine)) as unknown as TNode
    const code = ofType(tree, 'Code')[0]!
    expect(code.props.startLine).toBe(1)
    expect(String(code.props.source).split('\n').length).toBe(40)
    expect(textOf(tree)).toContain('+15 more lines')
  })
  test('quietRow', () => {
    const tree = quietRow('Read a.ts', makeCtx()) as unknown as TNode
    expect(textOf(tree)).toBe('✓ Read a.ts')
  })
})
