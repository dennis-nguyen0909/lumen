import { setChartSize } from '../vendor/mermaid-text.js'

export const chartWidth = (columns: number): number => Math.max(24, Math.min(60, columns - 12))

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
