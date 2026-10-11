import { setChartSize } from '../vendor/mermaid-text.js'
import { strWidth } from './text'

const CATEGORIES = /^(\s*x-axis\b[^[\n]*\[)([^\]\n]*)\]/m

export const categoryLabels = (source: string): string[] => {
  const raw = CATEGORIES.exec(source)?.[2]
  return raw === undefined ? [] : raw.split(',').map(s => s.trim().replace(/^"|"$/g, ''))
}

export const unquoteCategories = (source: string): string =>
  source.replace(CATEGORIES, (_m, head: string, items: string) => `${head}${items.replace(/"([^"]*)"/g, (_q, s: string) => s.replaceAll(',', ' '))}]`)

export const chartWidth = (columns: number, source = ''): number => {
  const base = Math.max(24, Math.min(60, columns - 12))
  const labels = categoryLabels(source).filter(l => l.length > 0)
  if (labels.length === 0) return base
  const fit = labels.length * (Math.max(...labels.map(l => strWidth(l))) + 1)
  return Math.max(base, Math.min(fit, Math.max(base, columns - 12)))
}

export const labelBars = (art: string, source: string): string => {
  const seriesLines = source.match(/^\s*(bar|line)\b.*$/gm) ?? []
  const values = /^\s*bar\b[^[\n]*\[([^\]\n]*)\]/m.exec(source)?.[1]?.split(',').map(v => v.trim())
  if (seriesLines.length !== 1 || !values || /^\s*xychart(-beta)?\s+horizontal/m.test(source)) return art
  const grid = art.split('\n').map(l => Array.from(l))
  const axis = grid.findLastIndex(row => row.includes('┬'))
  if (axis < 0) return art
  const ticks = grid[axis]!.flatMap((ch, x) => (ch === '┬' ? [x] : []))
  if (ticks.length !== values.length) return art
  ticks.forEach((x, k) => {
    const top = grid.findIndex(row => row[x] === '█')
    const y = top === -1 ? axis - 1 : top - 1
    const text = Array.from(values[k]!)
    const from = x - Math.floor((text.length - 1) / 2)
    const row = grid[y]
    if (!row || y < 0) return
    while (row.length < from + text.length) row.push(' ')
    if (!text.every((_, i) => /[ ·]/.test(row[from + i] ?? ' '))) return
    text.forEach((ch, i) => {
      row[from + i] = ch
    })
  })
  return grid.map(row => row.join('').trimEnd()).join('\n')
}

const evenTicks = (art: string): boolean => {
  const rows = art.split('\n').flatMap((line, i) => (/^\s*-?[\d.,]+[kMG%]?\s*[┤┼+|]/.test(line) ? [i] : []))
  return rows.slice(2).every((row, i) => row - rows[i + 1]! === rows[1]! - rows[0]!)
}

export const renderChart = (source: string, width: number, render: (text: string) => string): string => {
  const base = Math.max(8, Math.min(20, Math.round(width * 0.3)))
  let art = ''
  for (const delta of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
    if (base + delta < 6) continue
    setChartSize(width, base + delta)
    art = render(source)
    if (evenTicks(art)) return art
  }
  setChartSize(width, base)
  return render(source)
}
