import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { DEMO } from '../../hooks/help'
import { strWidth } from '../../hooks/render/width'
import { findAll, textOf, walk, type TNode } from './harness'
import { FIXTURE_DIR, SNAP_DIR, ctxFor, hasFile, readText, renderMarkdown, serialize, updating, writeText } from './snapshotKit'
import type { Surface } from './snapshotKit'

const THEMES = ['catppuccin-mocha', 'github-light', 'okabe-ito', 'mono']
const WIDTHS = [60, 100, 160]
const PICTO = /\p{Extended_Pictographic}/u
const BORDER = /^[╭│├╞╰┌└─]/
const COLOR_PROPS = ['color', 'backgroundColor', 'borderColor']

const FIXTURES: Record<string, string> = {
  demo: DEMO,
  'kitchen-sink': readText(join(FIXTURE_DIR, 'kitchen-sink.md')),
}

type Case = { fixture: string; theme: string; width: number; surface: Surface }

const cases: Case[] = []
for (const fixture of Object.keys(FIXTURES)) {
  for (const theme of THEMES) for (const width of WIDTHS) cases.push({ fixture, theme, width, surface: 'terminal' })
  cases.push({ fixture, theme: 'catppuccin-mocha', width: 100, surface: 'desktop' })
}

const fileOf = (c: Case): string => join(SNAP_DIR, `${c.fixture}.${c.theme}.${c.width}.${c.surface}.txt`)

const sourceGlyphs = (source: string): Set<number> => {
  const set = new Set<number>()
  for (const ch of source) if (PICTO.test(ch)) set.add(ch.codePointAt(0)!)
  return set
}

const checkInvariants = (tree: TNode, c: Case): void => {
  const source = FIXTURES[c.fixture]!
  const allowed = sourceGlyphs(source)
  const tag = `${c.fixture}.${c.theme}.${c.width}.${c.surface}`

  const strays = new Set<string>()
  const undef: string[] = []
  const overflow: string[] = []
  const monoColors: string[] = []

  walk(tree, n => {
    for (const [k, v] of Object.entries(n.props)) {
      if (v === undefined) undef.push(`${n.type}.${k}`)
      if (c.theme === 'mono' && COLOR_PROPS.includes(k) && v !== undefined) monoColors.push(`${n.type}.${k}=${String(v)}`)
    }
    for (const child of n.children) {
      if (typeof child !== 'string') continue
      for (const ch of child) if (PICTO.test(ch) && !allowed.has(ch.codePointAt(0)!)) strays.add(ch)
    }
  })

  for (const n of findAll(tree, x => x.type === 'Text' && x.children.length > 0 && x.children.every(ch => typeof ch === 'string'))) {
    const s = textOf(n)
    if (!s.includes('\n') && BORDER.test(s) && strWidth(s) > c.width) overflow.push(`${strWidth(s)}>${c.width}: ${s}`)
  }

  expect({ tag, undef }).toEqual({ tag, undef: [] })
  expect({ tag, strays: [...strays] }).toEqual({ tag, strays: [] })
  expect({ tag, overflow }).toEqual({ tag, overflow: [] })
  expect({ tag, monoColors }).toEqual({ tag, monoColors: [] })
}

describe('snapshots', () => {
  for (const c of cases) {
    const name = `${c.fixture} ${c.theme} ${c.width} ${c.surface}`
    test(name, () => {
      const tree = renderMarkdown(FIXTURES[c.fixture]!, ctxFor(c.theme, c.width, c.surface))
      checkInvariants(tree, c)
      const actual = serialize(tree)
      const file = fileOf(c)
      if (updating()) {
        writeText(file, actual)
        return
      }
      expect(hasFile(file)).toBe(true)
      expect(actual === readText(file)).toBe(true)
    })
  }

  test('kitchen-sink 12-column table is cards at 60 columns and a grid at 160', () => {
    const cards = textOf(renderMarkdown(FIXTURES['kitchen-sink']!, ctxFor('catppuccin-mocha', 60, 'terminal')))
    expect(cards).toContain('C12: v112-data')
    const grid = textOf(renderMarkdown(FIXTURES['kitchen-sink']!, ctxFor('catppuccin-mocha', 160, 'terminal')))
    expect(grid).not.toContain('C12: v112-data')
  })
})
