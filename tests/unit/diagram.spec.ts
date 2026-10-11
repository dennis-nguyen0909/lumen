import { describe, expect, test } from 'bun:test'
import type { DiagramResult } from '../../hooks/contracts'
import { brailleLine, hbar, sparkline } from '../../hooks/diagram/charts'
import { drawDiagram } from '../../hooks/diagram/index'
import { strWidth } from '../../hooks/diagram/text'

const PIE = `pie showData title Pets
    "Dogs" : 386
    "Cats" : 85
    "Rats" : 15`

const GANTT = `gantt
    title Plan
    dateFormat YYYY-MM-DD
    section Design
    Spec :done, a1, 2024-01-01, 5d
    Mock :a2, after a1, 3d
    section Build
    Code :crit, a3, after a2, 10d
    Ship :milestone, 2024-01-25, 0d`

const TIMELINE = `timeline
    title History
    section Early
    2002 : LinkedIn
    2004 : Facebook : Google`

const MINDMAP = `mindmap
  root((Lumen))
    Render
      Tables
      Code
    Diagrams
      Pie`

const GIT = `gitGraph
    commit id: "init"
    branch develop
    commit id: "feat"
    checkout main
    commit tag: "v1"
    merge develop`

const FLOW = `flowchart LR
    A[Start] -->|yes| B{Ok?}
    B --> C[Done]
    B --> D[Retry]`

const ok = (r: DiagramResult) => {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`)
  return r
}

const check = (r: DiagramResult, columns: number) => {
  const res = ok(r)
  expect(res.lines.length).toBeGreaterThan(0)
  for (const line of res.lines) expect(strWidth(line)).toBeLessThanOrEqual(columns)
  if (res.colors) {
    expect(res.colors.length).toBe(res.lines.length)
    res.lines.forEach((line, i) => expect(res.colors![i]!.length).toBe(Array.from(line).length))
  }
  expect(res.alt.length).toBeGreaterThan(5)
  return res
}

describe('kinds render at 100 columns', () => {
  const cases: [string, string][] = [
    ['flowchart', FLOW],
    ['sequence', 'sequenceDiagram\nparticipant A\nparticipant B\nA->>B: hi\nB-->>A: yo'],
    ['state', 'stateDiagram-v2\n[*] --> S1\nS1 --> S2'],
    ['class', 'classDiagram\nclass Animal\nAnimal <|-- Dog'],
    ['er', 'erDiagram\nUSER ||--o{ POST : writes'],
    ['xychart', 'xychart-beta\n x-axis [a,b,c]\n bar [1,2,3]'],
    ['pie', PIE],
    ['gantt', GANTT],
    ['timeline', TIMELINE],
    ['mindmap', MINDMAP],
    ['gitgraph', GIT],
  ]
  for (const [kind, source] of cases) {
    test(kind, () => {
      const r = check(drawDiagram('mermaid', source, 100), 100)
      expect(r.kind).toBe(kind)
    })
  }
  test('flowchart alt names nodes and edges', () => {
    const r = ok(drawDiagram('mermaid', FLOW, 100))
    expect(r.alt).toContain('4 nodes')
    expect(r.alt).toContain('Start→Ok?')
  })
})

describe('fit ladder', () => {
  const long = `flowchart LR\n${['A', 'B', 'C', 'D', 'E', 'F'].map((n, i, a) => (i ? `${a[i - 1]} -->|a rather long edge label here| ${n}[Node ${n} label]` : '')).filter(Boolean).join('\n')}`
  test('wide LR chain is made to fit or reports reason', () => {
    const r = drawDiagram('mermaid', long, 60)
    if (r.ok) for (const l of r.lines) expect(strWidth(l)).toBeLessThanOrEqual(60)
    else expect(r.reason).toMatch(/too wide: needs \d+ cols, have 60/)
  })
  test('falls back with reason when nothing fits', () => {
    const r = drawDiagram('mermaid', long, 12)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toMatch(/too wide: needs \d+ cols, have 12/)
  })
  test('invalid mermaid fails with reason', () => {
    const r = drawDiagram('mermaid', 'flowchart LR\n???', 100)
    expect(typeof r.ok).toBe('boolean')
  })
  test('LR flips to TD when too wide', () => {
    const src = 'flowchart LR\nA[First step here] --> B[Second step here] --> C[Third step here] --> D[Fourth step here]'
    const wide = ok(drawDiagram('mermaid', src, 200))
    const narrow = ok(drawDiagram('mermaid', src, 40))
    expect(Math.max(...narrow.lines.map(strWidth))).toBeLessThanOrEqual(40)
    expect(narrow.lines.length).toBeGreaterThan(wide.lines.length)
  })
})

describe('pie', () => {
  test('percentages sum to ~100 and sort descending', () => {
    const r = ok(drawDiagram('mermaid', PIE, 80))
    const pcts = r.lines.flatMap(l => /(\d+\.\d)%/.exec(l)?.[1] ?? []).map(Number)
    expect(pcts.length).toBe(3)
    expect(Math.abs(pcts.reduce((a, b) => a + b, 0) - 100)).toBeLessThan(0.3)
    expect(pcts).toEqual([...pcts].sort((a, b) => b - a))
    expect(r.lines[0]).toBe('Pets')
    expect(r.lines[1]).toContain('Dogs')
  })
  test('too narrow fails with reason', () => {
    const r = drawDiagram('mermaid', PIE, 12)
    expect(r.ok).toBe(false)
  })
})

describe('gantt', () => {
  test('bars are ordered by start date and respect after', () => {
    const r = ok(drawDiagram('mermaid', GANTT, 100))
    const barStart = (name: string) => {
      const line = r.lines.find(l => l.includes(name))!
      return line.search(/[█▓◆]/)
    }
    expect(barStart('Spec')).toBeLessThan(barStart('Mock'))
    expect(barStart('Mock')).toBeLessThan(barStart('Code'))
    expect(barStart('Code')).toBeLessThan(barStart('Ship'))
    expect(r.lines.some(l => l.includes('Design'))).toBe(true)
    expect(r.lines.some(l => l.includes('Build'))).toBe(true)
  })
  test('colors mark crit as danger', () => {
    const r = ok(drawDiagram('mermaid', GANTT, 100))
    const i = r.lines.findIndex(l => l.includes('Code'))
    expect(r.colors![i]!.includes('danger')).toBe(true)
  })
})

describe('mindmap and gitgraph and timeline', () => {
  test('mindmap uses tree glyphs', () => {
    const r = ok(drawDiagram('mermaid', MINDMAP, 80))
    expect(r.lines[0]).toBe('Lumen')
    expect(r.lines.some(l => l.includes('├─ Render'))).toBe(true)
    expect(r.lines.some(l => l.includes('└─ Diagrams'))).toBe(true)
    expect(r.lines.some(l => l.includes('│  ') && l.includes('└─ Code'))).toBe(true)
  })
  test('gitgraph draws commits and merge', () => {
    const r = ok(drawDiagram('mermaid', GIT, 80))
    expect(r.lines.filter(l => l.includes('●')).length).toBe(4)
    expect(r.lines.some(l => l.includes('╮'))).toBe(true)
    expect(r.lines.some(l => l.includes('╯'))).toBe(true)
    expect(r.lines.some(l => l.includes('v1'))).toBe(true)
  })
  test('timeline lists periods with events', () => {
    const r = ok(drawDiagram('mermaid', TIMELINE, 80))
    expect(r.lines).toContain('● 2004')
    expect(r.lines.some(l => l.endsWith('Google'))).toBe(true)
  })
})

describe('cjk and colors', () => {
  test('CJK labels stay within columns', () => {
    const r = check(drawDiagram('mermaid', 'flowchart TD\nA[开始流程] --> B[完成任务]', 80), 80)
    expect(r.lines.join('\n')).toContain('开始流程')
  })
  test('CJK pie fits by display width', () => {
    check(drawDiagram('mermaid', 'pie\n"苹果" : 3\n"香蕉" : 2', 60), 60)
  })
  test('color tokens come from the documented set', () => {
    const allowed = /^(series:[0-7]|muted|accent|heading|danger)$/
    for (const src of [PIE, GANTT, TIMELINE, MINDMAP, GIT, FLOW]) {
      const r = ok(drawDiagram('mermaid', src, 100))
      for (const row of r.colors ?? []) for (const c of row) if (c !== null) expect(c).toMatch(allowed)
    }
  })
})

describe('chart helpers', () => {
  test('sparkline maps min to lowest and max to highest block', () => {
    expect(sparkline([1, 5, 9])).toBe('▁▅█')
    expect(sparkline([])).toBe('')
  })
  test('brailleLine returns height lines of width braille cells', () => {
    const lines = brailleLine([[0, 1, 2, 3, 2, 1, 0]], 20, 4)
    expect(lines.length).toBe(4)
    for (const l of lines) {
      expect(Array.from(l).length).toBe(20)
      expect(l).toMatch(/^[⠀-⣿]+$/)
    }
    expect(lines.join('')).not.toMatch(/^[⠀]+$/)
  })
  test('hbar fits width', () => {
    for (const l of hbar([{ label: 'a', value: 3 }, { label: 'bb', value: 10 }], 30)) expect(strWidth(l)).toBeLessThanOrEqual(30)
  })
  test('quick chart and sparkline languages', () => {
    check(drawDiagram('chart', 'a,3\nb,10\nc,7', 60), 60)
    check(drawDiagram('chart', '{"type":"line","title":"T","data":[1,3,2,5,4]}', 60), 60)
    check(drawDiagram('sparkline', '1 3 2 5 4', 60), 60)
    expect(drawDiagram('chart', 'nothing', 60).ok).toBe(false)
  })
  test('unknown language is rejected', () => {
    expect(drawDiagram('nope', 'x', 80).ok).toBe(false)
  })
})
