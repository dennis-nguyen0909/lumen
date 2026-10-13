import { beforeEach, describe, expect, test } from 'bun:test'
import type { DiagramResult } from '../../hooks/contracts'
import { clearDiagramCache, drawDiagram } from '../../hooks/diagram/index'
import { strWidth } from '../../hooks/diagram/text'
import { kindTitle } from '../../hooks/render/diagram'

const QUADRANT = `quadrantChart
  title Gia tri vs cong suc
  x-axis Cong suc thap --> Cong suc cao
  y-axis Gia tri thap --> Gia tri cao
  quadrant-1 Lam ngay
  quadrant-2 Len ke hoach
  quadrant-3 Bo qua
  quadrant-4 Can nhac
  Agent card: [0.35, 0.9]
  Spinner info: [0.2, 0.75]
  Strip cd prefix: [0.15, 0.7]
  Changes card: [0.6, 0.9]
  Plan card: [0.4, 0.8]
  Browser group: [0.45, 0.7]
  glab card: [0.5, 0.6]
  Burn rate: [0.55, 0.65]`

const SAMPLES: Record<string, string> = {
  quadrant: QUADRANT,
  journey: 'journey\n title My day\n section Work\n  Make tea: 5: Me\n  Do work: 1: Me, Cat\n section Home\n  Sleep: 4: Me',
  kanban: 'kanban\n  todo[Todo]\n    t1[Write the docs for the renderer]@{ ticket: MC-1, priority: \'High\' }\n    t2[Blog post]\n  doing[In progress]\n    t3[Renderer]@{ assigned: \'knsv\' }\n  done[Done]\n    t4[Ship]',
  packet: 'packet-beta\n  title TCP Packet\n  0-15: "Source Port"\n  16-31: "Destination Port"\n  32-63: "Sequence Number"\n  64-95: "Acknowledgment Number"\n  96-99: "Data Offset"\n  105-106: "URG"\n  107-111: "Flags"',
  sankey: 'sankey-beta\n\nAgriculture,Bio-conversion,124.729\nBio-conversion,Liquid,0.597\nBio-conversion,Solid,26.862\nCoal imports,Coal,11.606',
  requirement: 'requirementDiagram\n requirement test_req {\n id: 1\n text: the test text.\n risk: high\n verifymethod: test\n }\n element test_entity {\n type: simulation\n }\n test_entity - satisfies -> test_req',
  block: 'block-beta\n columns 3\n a b c\n d["Label"]:2 e\n space f',
  radar: 'radar-beta\n title Grades\n axis m["Math"], s["Science"], e["English"]\n curve a["Alice"]{85, 90, 80}\n curve b["Bob"]{70, 75, 85}\n max 100',
  treemap: 'treemap-beta\n"Section 1"\n    "Leaf 1.1": 12\n    "Section 1.2"\n        "Leaf 1.2.1": 12\n"Section 2"\n    "Leaf 2.1": 20',
  hxy: 'xychart-beta horizontal\n title "Sales"\n x-axis [jan, feb, mar]\n y-axis "Rev" 0 --> 100\n bar [30, 60, 90]\n line [20, 50, 70]',
}

const ok = (r: DiagramResult) => {
  if (!r.ok) throw new Error(r.reason)
  return r
}

describe('wave3 diagrams', () => {
  beforeEach(() => clearDiagramCache())

  for (const [name, src] of Object.entries(SAMPLES)) {
    for (const cols of [60, 100]) {
      test(`${name} fits ${cols} columns with matching colors and alt`, () => {
        const r = ok(drawDiagram('mermaid', src, cols))
        expect(r.lines.length).toBeGreaterThan(0)
        expect(r.alt.length).toBeGreaterThan(5)
        expect(r.colors).toBeDefined()
        expect(r.colors!.length).toBe(r.lines.length)
        r.lines.forEach((l, i) => {
          expect(strWidth(l)).toBeLessThanOrEqual(cols)
          expect(r.colors![i]!.length).toBe(Array.from(l).length)
        })
      })
    }
  }

  test('quadrant example from the user renders every point and label', () => {
    const r = ok(drawDiagram('mermaid', QUADRANT, 80))
    const text = r.lines.join('\n')
    expect(r.lines.join('').split('●').length - 1).toBe(8)
    for (const label of ['Agent card', 'Changes card', 'Plan card', 'Burn rate', 'glab card', 'Cong suc cao', 'Gia tri cao']) expect(text).toContain(label)
    expect(r.alt).toContain('Agent card')
  })

  test('quadrant works as a direct language and in narrow width', () => {
    ok(drawDiagram('quadrantChart', QUADRANT, 40))
    const bad = drawDiagram('mermaid', QUADRANT, 20)
    expect(bad.ok).toBe(false)
  })

  test('direct languages and beta aliases route to native drawers', () => {
    for (const [lang, key] of [['packet-beta', 'packet'], ['sankey', 'sankey'], ['radar-beta', 'radar'], ['treemap', 'treemap'], ['block', 'block'], ['journey', 'journey'], ['kanban', 'kanban']] as const) {
      const body = SAMPLES[key]!.split('\n').slice(1).join('\n')
      ok(drawDiagram(lang, body, 80))
    }
  })

  test('journey scores and actors', () => {
    const r = ok(drawDiagram('journey', SAMPLES.journey!, 80))
    const text = r.lines.join('\n')
    expect(text).toContain('●●●●●')
    expect(text).toContain('●○○○○')
    expect(text).toContain('‹Cat›')
    expect(r.colors!.flat()).toContain('danger')
    expect(r.colors!.flat()).toContain('success')
  })

  test('kanban goes side by side when wide and stacks when narrow', () => {
    const wide = ok(drawDiagram('kanban', SAMPLES.kanban!.split('\n').slice(1).join('\n'), 100))
    const narrow = ok(drawDiagram('kanban', SAMPLES.kanban!.split('\n').slice(1).join('\n'), 40))
    expect(wide.lines[0]).toContain('Todo')
    expect(wide.lines[0]).toContain('In progress')
    expect(narrow.lines.length).toBeGreaterThan(wide.lines.length)
    expect(wide.lines.join('\n')).toContain('MC-1')
  })

  test('packet draws 32-bit rows and splits wide fields', () => {
    const r = ok(drawDiagram('mermaid', SAMPLES.packet!, 100))
    const text = r.lines.join('\n')
    expect(text).toContain('Source Port')
    expect(text).toContain('Sequence Number')
    expect(text).toContain('URG')
    expect(drawDiagram('mermaid', 'packet-beta\n 0-15: "A"\n 10-20: "B"', 80).ok).toBe(false)
  })

  test('sankey sorts flows by value', () => {
    const r = ok(drawDiagram('mermaid', SAMPLES.sankey!, 90))
    const first = r.lines.findIndex(l => l.includes('Agriculture'))
    const last = r.lines.findIndex(l => l.includes('Liquid'))
    expect(first).toBeLessThan(last)
    expect(r.lines[0]).toContain('→')
  })

  test('requirement, block, radar, treemap content', () => {
    expect(ok(drawDiagram('mermaid', SAMPLES.requirement!, 80)).lines.join('\n')).toContain('satisfies')
    expect(ok(drawDiagram('mermaid', SAMPLES.block!, 80)).lines.join('\n')).toContain('Label')
    const radar = ok(drawDiagram('mermaid', SAMPLES.radar!, 80)).lines.join('\n')
    expect(radar).toContain('Math')
    expect(radar).toContain('Alice')
    const tree = ok(drawDiagram('mermaid', SAMPLES.treemap!, 80))
    expect(tree.lines.join('\n')).toContain('Leaf 2.1')
    expect(tree.lines[0]).toContain('Section 1')
  })

  test('horizontal xychart is text bars', () => {
    const r = ok(drawDiagram('mermaid', SAMPLES.hxy!, 80))
    expect(r.lines.join('\n')).toContain('jan')
    expect(r.lines.join('\n')).toContain('█')
    expect(r.kind).toBe('xychart')
  })

  test('malformed input fails with a reason and never throws', () => {
    const bad = [
      'quadrantChart\n  nonsense here',
      'quadrantChart\n  title only',
      'journey\n  Task without score',
      'journey\n  Task: abc: Me',
      'kanban\n',
      'packet-beta\n  zzz',
      'sankey-beta\n a,b',
      'sankey-beta\n a,b,-3',
      'requirementDiagram\n requirement r {\n id: 1',
      'block-beta\n',
      'radar-beta\n axis a\n curve x{1,2}',
      'treemap-beta\n',
      'xychart-beta horizontal\n title "x"',
    ]
    for (const src of bad) {
      const r = drawDiagram('mermaid', src, 80)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.reason.length).toBeGreaterThan(0)
    }
  })

  test('CJK labels stay width safe', () => {
    const srcs = [
      'quadrantChart\n x-axis 低 --> 高\n y-axis 低 --> 高\n 設計圖: [0.2, 0.8]\n 実装作業: [0.25, 0.75]',
      'journey\n section 仕事\n  お茶を入れる: 5: 私, 猫',
      'kanban\n a[未着手]\n  b[ドキュメントを書く]',
      'sankey-beta\n 農業,エネルギー,10\n 農業,食料,20',
      'radar-beta\n axis a["数学"], b["理科"]\n curve x["太郎"]{1, 2}',
      'treemap-beta\n"区分"\n  "葉": 3',
      'packet-beta\n 0-15: "送信元ポート"\n 16-31: "宛先ポート"',
    ]
    for (const src of srcs) {
      const r = ok(drawDiagram('mermaid', src, 60))
      r.lines.forEach((l, i) => {
        expect(strWidth(l)).toBeLessThanOrEqual(60)
        expect(r.colors![i]!.length).toBe(Array.from(l).length)
      })
    }
  })

  test('kind titles', () => {
    const t = (value: string, lang = 'mermaid') => kindTitle({ type: 'code', lang, value } as never)
    expect(t(QUADRANT)).toBe('Quadrant chart')
    expect(t(SAMPLES.journey!)).toBe('User journey')
    expect(t(SAMPLES.kanban!)).toBe('Kanban board')
    expect(t(SAMPLES.packet!)).toBe('Packet')
    expect(t(SAMPLES.sankey!)).toBe('Sankey')
    expect(t(SAMPLES.requirement!)).toBe('Requirements')
    expect(t(SAMPLES.block!)).toBe('Blocks')
    expect(t(SAMPLES.radar!)).toBe('Radar')
    expect(t(SAMPLES.treemap!)).toBe('Treemap')
  })
})
