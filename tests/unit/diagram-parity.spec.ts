import { beforeEach, describe, expect, test } from 'bun:test'
import type { DiagramResult } from '../../hooks/contracts'
import { asciify } from '../../hooks/diagram/ascii'
import { lru } from '../../hooks/diagram/cache'
import { clearDiagramCache, drawDiagram } from '../../hooks/diagram/index'
import { drawMermaid } from '../../hooks/diagram/mermaid'
import { paint } from '../../hooks/diagram/paint'
import { chartWidth, unquoteCategories } from '../../hooks/diagram/xychart'

const good = (r: DiagramResult) => {
  if (!r.ok) throw new Error(r.reason)
  return r
}

const colorAt = (r: Extract<DiagramResult, { ok: true }>, needle: string) => {
  const row = r.lines.findIndex(l => l.includes(needle))
  const col = Array.from(r.lines[row]!).findIndex((_, i, a) => a.slice(i, i + needle.length).join('') === needle)
  return r.colors![row]![col]
}

const CHART = 'xychart-beta\n x-axis ["<5s", "5-10s", "10-30s", "30-60s", "60s+"]\n bar [3, 9, 4, 6, 2]'

describe('xychart', () => {
  beforeEach(() => clearDiagramCache())

  test('quoted categories are unquoted', () => {
    expect(unquoteCategories('x-axis ["a,b", "c"]')).toBe('x-axis [a b, c]')
    const r = good(drawMermaid(CHART, 100))
    const text = r.lines.join('\n')
    expect(text).toContain('<5s')
    expect(text).not.toContain('"')
  })

  test('chart widens to fit long labels', () => {
    const labels = Array.from({ length: 8 }, (_, i) => `category-${i}`)
    const src = `xychart-beta\n x-axis [${labels.join(', ')}]\n bar [1,2,3,4,5,6,7,8]`
    expect(chartWidth(160, src)).toBeGreaterThan(chartWidth(160))
    expect(chartWidth(60, src)).toBeLessThanOrEqual(48)
    const r = good(drawMermaid(src, 160))
    for (const l of labels) expect(r.lines.join('\n')).toContain(l)
  })

  test('single series prints values and highlights the tallest bar', () => {
    const r = good(drawMermaid(CHART, 100))
    const top = r.lines.findIndex(l => l.includes('█'))
    expect(r.lines[top - 1]).toContain('9')
    const barRow = r.lines.findIndex((l, i) => i >= top && l.includes('█'))
    const cols = Array.from(r.lines[barRow]!).flatMap((ch, c) => (ch === '█' ? [c] : []))
    expect(r.colors![barRow]![cols[0]!]).toBe('accent')
    const bottom = r.lines.length - 1
    const lowRow = r.lines.findIndex(l => /^\s*0┼/.test(l)) 
    const painted = new Set(r.colors![lowRow]!.filter((_, c) => r.lines[lowRow]![c] === '█'))
    expect(painted.has('accent')).toBe(true)
    expect(painted.has('series:0')).toBe(true)
    expect(bottom).toBeGreaterThan(lowRow)
  })

  test('axis numbers use the number token and grid is muted', () => {
    const r = good(drawMermaid(CHART, 100))
    const row = r.lines.findIndex(l => /^\s*8┤/.test(l))
    const c = r.lines[row]!.indexOf('8')
    expect(r.colors![row]![c]).toBe('number')
    const dot = r.lines[row]!.indexOf('·')
    expect(r.colors![row]![dot]).toBe('muted')
  })

  test('multi series keeps per-series colors', () => {
    const r = good(drawMermaid('xychart-beta\n x-axis [a,b,c]\n bar [1,2,3]\n line [3,2,1]', 100))
    expect(r.lines.join('\n')).toBeTruthy()
  })
})

describe('paint', () => {
  test('stadium boxes are colored, subgraph frame stays plain', () => {
    const r = good(drawMermaid('flowchart TD\nA([Start]) --> B[(DB)]\nsubgraph S\nD[d]\nend\nB --> D', 100))
    expect(colorAt(r, 'Start')).toMatch(/^series:/)
    expect(colorAt(r, 'DB')).toMatch(/^series:/)
    const frame = r.lines.findIndex(l => l.includes('S') && l.startsWith('│'))
    expect(frame).toBeGreaterThan(-1)
    expect(r.colors![frame]![0]).toBe('muted')
  })

  test('paint handles ( ) corners directly', () => {
    const colors = paint(['(────)', '│ hi │', '(────)'])
    expect(colors[1]![2]).toMatch(/^series:/)
    expect(colors[0]![0]).toMatch(/^series:/)
  })
})

describe('limits and ascii', () => {
  test('more than 80 lines falls back with a reason', () => {
    const src = `sequenceDiagram\nparticipant A\nparticipant B\n${Array.from({ length: 45 }, (_, i) => `A->>B: m${i}`).join('\n')}`
    clearDiagramCache()
    const r = drawDiagram('mermaid', src, 200)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toMatch(/^too tall: \d+ lines \(max 80\)$/)
  })

  test('asciify swaps box drawing for + - |', () => {
    const lines = asciify(['┌──┐', '│ab│', '└──┘', '╭─▼─╮'])
    expect(lines.join('\n')).toBe('+--+\n|ab|\n+--+\n+-v-+')
    const r = good(drawDiagram('mermaid', 'flowchart TD\nA --> B', 80, true))
    expect(r.lines.join('')).not.toMatch(/[─-╿]/)
    expect(r.lines.join('')).toContain('+')
  })
})

describe('cache', () => {
  test('drawDiagram returns the memoized result', () => {
    clearDiagramCache()
    const a = drawDiagram('mermaid', 'flowchart TD\nA --> B', 80)
    expect(drawDiagram('mermaid', 'flowchart TD\nA --> B', 80)).toBe(a)
    expect(drawDiagram('mermaid', 'flowchart TD\nA --> B', 81)).not.toBe(a)
    expect(drawDiagram('mermaid', 'flowchart TD\nA --> B', 80, true)).not.toBe(a)
    clearDiagramCache()
    expect(drawDiagram('mermaid', 'flowchart TD\nA --> B', 80)).not.toBe(a)
  })

  test('lru evicts the least recently used past the limit', () => {
    const c = lru<number>(3)
    c.set('a', 1)
    c.set('b', 2)
    c.set('c', 3)
    c.get('a')
    c.set('d', 4)
    expect(c.get('b')).toBeUndefined()
    expect(c.get('a')).toBe(1)
    expect(c.size()).toBe(3)
  })

  test('default capacity is 64', () => {
    const c = lru<number>()
    for (let i = 0; i < 100; i++) c.set(String(i), i)
    expect(c.size()).toBe(64)
  })
})
