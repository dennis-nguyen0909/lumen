import { describe, expect, test } from 'bun:test'
import { DEFAULT_STYLE, type Block, type DiagramResult, type GraphicResult, type RenderCtx } from '../../hooks/contracts'
import { clearGraphicCache, drawGraphic, graphicAxis } from '../../hooks/diagram/index'
import { cellWidth } from '../../hooks/diagram/text'
import { renderBlocks } from '../../hooks/render'
import { fakeElements, makeCtx, ofType, textOf, type TNode } from './harness'

const palette = { series: ['#ff0001', '#00ff02', '#0000ff'], muted: '#777777', text: '#eeeeee', background: '#101010' }
const allowed = new Set([0xff0001, 0x00ff02, 0x0000ff, 0x777777, 0x0, 0x01000000])

type Cell = { cp: number; fg: number; bg: number }
type Raster = Extract<GraphicResult, { kind: 'raster' }>

const decode = (r: Raster): Cell[][] => {
  const bin = atob(r.cells)
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0))
  const words = new Uint32Array(bytes.buffer)
  expect(words.length).toBe(r.columns * r.rows * 3)
  return Array.from({ length: r.rows }, (_, y) =>
    Array.from({ length: r.columns }, (_, x) => {
      const i = (y * r.columns + x) * 3
      return { cp: words[i]!, fg: words[i + 1]!, bg: words[i + 2]! }
    }),
  )
}

const pixelsOf = (grid: Cell[][]): number[][] => {
  const px: number[][] = []
  for (const row of grid) {
    const top: number[] = []
    const bottom: number[] = []
    for (const c of row) {
      top.push(c.cp === 0x2580 ? c.fg : -1)
      bottom.push(c.cp === 0x2580 ? (c.bg === 0x01000000 ? -1 : c.bg) : c.cp === 0x2584 ? c.fg : -1)
    }
    px.push(top, bottom)
  }
  return px
}

const dump = (grid: Cell[][]): string =>
  grid.map(row => row.map(c => (c.cp === 0x20 ? ' ' : c.cp === 0x2580 && c.bg !== 0x01000000 ? '█' : String.fromCodePoint(c.cp))).join('')).join('\n')

const raster = (lang: string, source: string, columns = 80): Raster => {
  const r = drawGraphic(lang, source, columns, 'terminal', palette)
  expect(r?.kind).toBe('raster')
  return r as Raster
}

const BAR = 'xychart-beta\n title "Sales"\n x-axis [a, b, c, d]\n y-axis "USD" 0 --> 100\n bar [10, 50, 100, 30]'

describe('terminal raster', () => {
  test('bar chart dimensions, cells and palette', () => {
    const r = raster('mermaid', BAR)
    expect(r.title).toBe('Sales')
    expect(r.columns).toBeLessThanOrEqual(80)
    expect(r.rows).toBeGreaterThanOrEqual(8)
    expect(r.rows).toBeLessThanOrEqual(14)
    const grid = decode(r)
    for (const row of grid)
      for (const c of row) {
        expect(cellWidth(c.cp)).toBe(1)
        expect(c.cp).toBeLessThanOrEqual(0xffff)
        expect(allowed.has(c.fg)).toBe(true)
        expect(allowed.has(c.bg)).toBe(true)
      }
  })

  test('bars rise in the right columns', () => {
    const r = raster('mermaid', BAR)
    const px = pixelsOf(decode(r))
    const group = r.columns / 4
    const height = (g: number): number => {
      const x = Math.floor(g * group + group / 2)
      let n = 0
      for (const row of px) if (row[x] === 0xff0001) n++
      return n
    }
    const hs = [0, 1, 2, 3].map(height)
    expect(hs[2]!).toBeGreaterThan(hs[1]!)
    expect(hs[1]!).toBeGreaterThan(hs[3]!)
    expect(hs[3]!).toBeGreaterThan(hs[0]!)
    expect(hs[2]).toBe(px.length)
  })

  test('axis and legend', () => {
    const r = drawGraphic('mermaid', BAR, 80, 'terminal', palette)!
    const axis = graphicAxis(r)!
    expect(axis.x).toContain('a')
    expect(axis.y).toBe('USD 0..100')
    const multi = raster('mermaid', 'xychart-beta\n x-axis [a,b,c]\n bar [1,2,3]\n line [3,2,1]')
    expect(multi.legend.map(l => l.color)).toEqual(['#ff0001', '#00ff02'])
  })

  test('line pixels are continuous', () => {
    const r = raster('mermaid', 'xychart-beta\n x-axis [a,b,c,d,e]\n line [1,9,2,8,5]', 60)
    const px = pixelsOf(decode(r))
    const w = r.columns
    const ys: number[][] = Array.from({ length: w }, () => [])
    px.forEach((row, y) => row.forEach((v, x) => v === 0xff0001 && ys[x]!.push(y)))
    for (let x = 0; x < w; x++) expect(ys[x]!.length).toBeGreaterThan(0)
    for (let x = 1; x < w; x++) {
      const gap = Math.min(...ys[x]!.map(a => Math.min(...ys[x - 1]!.map(b => Math.abs(a - b)))))
      expect(gap).toBeLessThanOrEqual(1)
    }
  })

  test('two line series use two palette colors', () => {
    const r = raster('chart', '{"type":"line","series":[[1,2,3,4],[4,3,2,1]]}')
    const colors = new Set(pixelsOf(decode(r)).flat().filter(v => v >= 0 && v !== 0x777777))
    expect([...colors].sort()).toEqual([0x00ff02, 0xff0001].sort())
  })

  test('pie is a filled circle with legend', () => {
    const r = raster('mermaid', 'pie title Pets\n "Dogs" : 60\n "Cats" : 30\n "Rats" : 10')
    expect(r.rows).toBeLessThanOrEqual(12)
    expect(r.legend.map(l => l.label)).toEqual(['Dogs 60.0%', 'Cats 30.0%', 'Rats 10.0%'])
    const px = pixelsOf(decode(r)).flat()
    const dogs = px.filter(v => v === 0xff0001).length
    const cats = px.filter(v => v === 0x00ff02).length
    expect(dogs).toBeGreaterThan(cats)
    expect(px[0]).toBe(-1)
  })

  test('quick charts and sparkline', () => {
    expect(raster('chart', 'a,3\nb,5\nc,2').columns).toBeGreaterThan(0)
    const s = raster('sparkline', '1 3 2 8 5 9')
    expect(s.rows).toBeLessThanOrEqual(4)
  })

  test('size limits', () => {
    const many = `xychart-beta\n x-axis [${Array.from({ length: 150 }, (_, i) => i).join(',')}]\n line [${Array.from({ length: 150 }, (_, i) => i % 7).join(',')}]`
    const r = raster('mermaid', many, 1000)
    expect(r.columns).toBeLessThanOrEqual(512)
    expect(r.rows).toBeLessThanOrEqual(256)
    expect(raster('mermaid', BAR, 30).columns).toBeLessThanOrEqual(30)
  })

  test('text kinds and bad input stay null', () => {
    expect(drawGraphic('mermaid', 'graph TD\n A-->B', 80, 'terminal', palette)).toBeNull()
    expect(drawGraphic('mermaid', 'sequenceDiagram\n A->>B: hi', 80, 'desktop', palette)).toBeNull()
    expect(drawGraphic('mermaid', 'xychart-beta\n x-axis [a]', 80, 'terminal', palette)).toBeNull()
    expect(drawGraphic('chart', '{bad', 80, 'terminal', palette)).toBeNull()
  })
})

describe('svg', () => {
  test('desktop xychart and pie', () => {
    const a = drawGraphic('mermaid', BAR, 80, 'desktop', palette)!
    expect(a.kind).toBe('svg')
    if (a.kind === 'svg') {
      expect(a.source.startsWith('<svg')).toBe(true)
      expect(a.source.length).toBeLessThanOrEqual(131072)
      expect(a.source).toContain('Sales')
    }
    const p = drawGraphic('pie', 'pie\n "a": 1\n "b": 2', 80, 'vscode', palette)!
    expect(p.kind).toBe('svg')
  })
})

describe('render branch', () => {
  const block: Block = { type: 'code', lang: 'mermaid', meta: null, value: BAR, isOpen: false }
  const el = {
    ...fakeElements,
    Raster: (p: Record<string, unknown>): TNode => ({ type: 'Raster', props: p, children: [] }),
    Svg: (p: Record<string, unknown>): TNode => ({ type: 'Svg', props: p, children: [] }),
  } as unknown as RenderCtx['el']
  const draw = (surface: RenderCtx['surface']) => (lang: string, source: string, columns: number) => drawGraphic(lang, source, columns, surface, palette)
  const run = (over: Partial<RenderCtx>) => {
    const ctx = makeCtx({ el, ...over })
    return { ctx, tree: renderBlocks([block], ctx) as unknown as TNode }
  }

  test('terminal draws title, raster, axis, button', () => {
    const { tree, ctx } = run({ drawGraphic: draw('terminal') })
    const r = ofType(tree, 'Raster')
    expect(r.length).toBe(1)
    expect(r[0]!.props.key).toMatch(/^m1:raster:/)
    expect(textOf(tree)).toContain('Sales')
    expect(textOf(tree)).toContain('USD')
    expect(textOf(tree)).toMatch(/100\s*\n/)
    expect(ctx.calls.diagrams.length).toBe(0)
    expect(ofType(tree, 'Button').length).toBe(1)
  })

  test('desktop draws Svg', () => {
    const { tree } = run({ surface: 'desktop', drawGraphic: draw('desktop') })
    expect(ofType(tree, 'Svg').length).toBe(1)
    expect(ofType(tree, 'Raster').length).toBe(0)
  })

  test('null result, linear mode and surface mismatch fall back to text', () => {
    expect(ofType(run({ drawGraphic: () => null }).tree, 'Raster').length).toBe(0)
    const linear = run({ isLinear: true, drawGraphic: draw('terminal') })
    expect(ofType(linear.tree, 'Raster').length).toBe(0)
    expect(linear.ctx.calls.diagrams.length).toBe(1)
    const mismatch = run({ surface: 'desktop', drawGraphic: draw('terminal') })
    expect(ofType(mismatch.tree, 'Raster').length).toBe(0)
    expect(mismatch.ctx.calls.diagrams.length).toBe(1)
    const throws = run({ drawGraphic: () => { throw new Error('x') } })
    expect(throws.ctx.calls.diagrams.length).toBe(1)
  })
})

describe('ascii dump', () => {
  test('bar chart', () => {
    const r = raster('mermaid', BAR, 40)
    console.log(dump(decode(r)))
  })
})

describe('diagram render modes', () => {
  const flow = (isOpen: boolean): Block => ({ type: 'code', lang: 'mermaid', meta: null, value: 'flowchart TD\nA --> B', isOpen })
  const art: DiagramResult = { ok: true, kind: 'flowchart', lines: ['┌─┐', '│A│', '└─┘'], colors: null, alt: 'a box' }
  const run = (block: Block, over: Partial<RenderCtx> = {}) => {
    const ctx = makeCtx({ drawDiagram: () => art, ...over })
    return { ctx, tree: renderBlocks([block], ctx) as unknown as TNode }
  }

  test('open fence shows source without a note or drawing', () => {
    const { tree, ctx } = run(flow(true))
    expect(textOf(tree)).not.toContain('drawing')
    expect(ofType(tree, 'Code').length).toBe(1)
    expect(ctx.calls.diagrams.length).toBe(0)
  })

  test('mermaid=false renders plain code with no note and no draw', () => {
    let drawn = 0
    const { tree } = run(flow(false), { style: { ...DEFAULT_STYLE, mermaid: false }, drawDiagram: () => { drawn++; return art } })
    expect(drawn).toBe(0)
    expect(ofType(tree, 'Code').length).toBe(1)
    expect(textOf(tree)).not.toContain('diagram not drawn')
  })

  test('mermaidAscii swaps box drawing characters', () => {
    const plain = run(flow(false))
    expect(textOf(plain.tree)).toContain('┌─┐')
    const ascii = run(flow(false), { style: { ...DEFAULT_STYLE, mermaidAscii: true } })
    expect(textOf(ascii.tree)).toContain('+-+')
    expect(textOf(ascii.tree)).not.toContain('┌')
  })
})

describe('graphic cache', () => {
  test('same inputs return the memoized object, different surface does not', () => {
    clearGraphicCache()
    const a = drawGraphic('mermaid', BAR, 80, 'terminal', palette)
    expect(drawGraphic('mermaid', BAR, 80, 'terminal', palette)).toBe(a)
    expect(drawGraphic('mermaid', BAR, 80, 'desktop', palette)).not.toBe(a)
    expect(drawGraphic('mermaid', BAR, 80, 'terminal', { ...palette, text: '#000000' })).not.toBe(a)
    clearGraphicCache()
    expect(drawGraphic('mermaid', BAR, 80, 'terminal', palette)).not.toBe(a)
  })
})
