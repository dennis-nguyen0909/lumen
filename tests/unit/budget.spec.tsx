import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { DEMO } from '../../hooks/help'
import { countNodes, type TNode } from './harness'
import { FIXTURE_DIR, SNAP_DIR, ctxFor, hasFile, readText, renderMarkdown, updating, writeText } from './snapshotKit'

const HARD_CAP = 20000
const TOLERANCE = 1.1
const BASELINE = join(SNAP_DIR, 'budget.json')

const tableMd = (rows: number): string => {
  const lines = ['| id | name | value | note |', '| ---: | :--- | ---: | :---: |']
  for (let i = 1; i <= rows; i++) lines.push(`| ${i} | item-${i} | ${i * 7} | ok |`)
  return lines.join('\n')
}

const codeMd = (lines: number): string => {
  const body = Array.from({ length: lines }, (_, i) => `const v${i} = ${i} + 1`).join('\n')
  return `\`\`\`ts\n${body}\n\`\`\``
}

const nestedListMd = (items: number): string => {
  const out: string[] = []
  for (let i = 0; i < items; i++) out.push(`${'  '.repeat(i % 4)}- item ${i}`)
  return out.join('\n')
}

const cases: Record<string, () => string> = {
  'demo@100': () => DEMO,
  'kitchen-sink@100': () => readText(join(FIXTURE_DIR, 'kitchen-sink.md')),
  'table-300-rows@100': () => tableMd(300),
  'code-500-lines@100': () => codeMd(500),
  'nested-list-200-items@100': () => nestedListMd(200),
}

const measure = (): { counts: Record<string, number>; ms: Record<string, number> } => {
  const counts: Record<string, number> = {}
  const ms: Record<string, number> = {}
  for (const [name, source] of Object.entries(cases)) {
    const ctx = ctxFor('catppuccin-mocha', 100, 'terminal')
    const text = source()
    const start = performance.now()
    const tree = renderMarkdown(text, ctx) as TNode
    ms[name] = Math.round((performance.now() - start) * 10) / 10
    counts[name] = countNodes(tree)
  }
  return { counts, ms }
}

describe('node budget', () => {
  test('counts stay within baseline and hard cap', () => {
    const { counts, ms } = measure()
    for (const name of Object.keys(counts)) console.log(`budget ${name}: ${counts[name]} nodes, ${ms[name]}ms`)
    if (updating()) {
      writeText(BASELINE, `${JSON.stringify(counts, null, 2)}\n`)
      return
    }
    expect(hasFile(BASELINE)).toBe(true)
    const baseline = JSON.parse(readText(BASELINE)) as Record<string, number>
    const failures: string[] = []
    for (const [name, count] of Object.entries(counts)) {
      const base = baseline[name]
      if (base === undefined) failures.push(`${name}: no baseline`)
      else if (count > base * TOLERANCE) failures.push(`${name}: ${count} > baseline ${base} x ${TOLERANCE}`)
      if (count > HARD_CAP) failures.push(`${name}: ${count} > hard cap ${HARD_CAP}`)
    }
    expect(failures).toEqual([])
  })
})
