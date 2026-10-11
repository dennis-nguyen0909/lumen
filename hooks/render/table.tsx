import type { RenderNode } from 'claude-code'
import type { Block, Inline, RenderCtx } from '../contracts'
import { flattenInline, inlineMarkdown, inlinePlain, segNodes } from './inline'
import { segsLongestWord, segsPlain, segsWidth, wrapSegs, type Seg } from './seg'
import { borderProps, mutedProps, tint } from './style'
import { padSplit, repeat, spaces, widestChar } from './width'

type TableBlock = Extract<Block, { type: 'table' }>

export const MIN_WORD_CAP = 12
export const NODE_BUDGET = 12000
export const CHAR_BUDGET = 80000
export const BUTTONS_WIDTH = 24

type Prepared = {
  ncols: number
  header: Seg[][]
  rows: Seg[][][]
  links: string[]
}

const prepare = (node: TableBlock, ctx: RenderCtx): Prepared => {
  const tk = ctx.theme.tokens
  const links: string[] = []
  const opts = { links, flat: true }
  const ncols = Math.max(node.header.length, node.align.length, ...node.rows.map(r => r.length), 1)
  const fill = (cells: Seg[][]): Seg[][] => {
    while (cells.length < ncols) cells.push([])
    return cells
  }
  const header = fill(node.header.map(c => flattenInline(c, ctx, { bold: true, color: tk.tableHeader }, opts)))
  const rows = node.rows.map(r => fill(r.map(c => flattenInline(c, ctx, {}, opts))))
  return { ncols, header, rows, links }
}

type Measure = { naturals: number[]; mins: number[] }

const measure = (p: Prepared): Measure => {
  const naturals: number[] = []
  const mins: number[] = []
  for (let c = 0; c < p.ncols; c++) {
    let nat = 1
    let word = 1
    let wide = 1
    const all = [p.header[c]!, ...p.rows.map(r => r[c]!)]
    for (const segs of all) {
      nat = Math.max(nat, segsWidth(segs))
      word = Math.max(word, segsLongestWord(segs))
      wide = Math.max(wide, widestChar(segsPlain(segs)))
    }
    naturals.push(nat)
    mins.push(Math.min(nat, Math.max(Math.min(word, MIN_WORD_CAP), wide)))
  }
  return { naturals, mins }
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0)

export const fitWidths = (naturals: readonly number[], mins: readonly number[], avail: number): number[] | null => {
  if (sum(naturals) <= avail) return [...naturals]
  if (sum(mins) > avail) return null
  const w = [...naturals]
  let total = sum(w)
  while (total > avail) {
    let idx = -1
    for (let i = 0; i < w.length; i++) {
      if (w[i]! > mins[i]! && (idx < 0 || w[i]! > w[idx]!)) idx = i
    }
    if (idx < 0) return null
    const second = w.reduce((best, v, i) => (i !== idx && v > mins[i]! && v > best ? v : best), 0)
    const target = Math.max(mins[idx]!, second, w[idx]! - (total - avail))
    const cut = Math.max(1, w[idx]! - target)
    w[idx] = w[idx]! - cut
    total -= cut
  }
  return w
}

const chrome = (n: number): number => 3 * n + 1

export const tableNaturalWidth = (node: TableBlock, ctx: RenderCtx): number => {
  const p = prepare(node, ctx)
  return sum(measure(p).naturals) + chrome(p.ncols)
}

const tableMarkdown = (node: TableBlock): string => {
  const cell = (c: readonly Inline[]): string => inlineMarkdown(c).replace(/\|/g, '\\|').replace(/\n/g, ' ')
  const n = Math.max(node.header.length, 1)
  const sep = Array.from({ length: n }, (_, i) => {
    const a = node.align[i] ?? null
    return a === 'left' ? ':---' : a === 'right' ? '---:' : a === 'center' ? ':---:' : '---'
  })
  const line = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`
  return [line(node.header.map(cell)), line(sep), ...node.rows.map(r => line(r.map(cell)))].join('\n')
}

const tableTsv = (node: TableBlock): string => {
  const cell = (c: readonly Inline[]): string => inlinePlain(c).replace(/[\t\n\r]+/g, ' ')
  return [node.header.map(cell).join('\t'), ...node.rows.map(r => r.map(cell).join('\t'))].join('\n')
}

export const renderTable = (node: TableBlock, ctx: RenderCtx, path: string): RenderNode => {
  const { Box, Text, Button } = ctx.el
  const tk = ctx.theme.tokens
  const p = prepare(node, ctx)
  const { naturals, mins } = measure(p)
  const avail = ctx.columns - chrome(p.ncols)
  const widths = fitWidths(naturals, mins, avail)
  const key = `${ctx.messageId}:table:${path}`

  const copyRow = (
    <Box flexDirection="row" columnGap={2}>
      <Button key={`${key}:md`} dimColor label="⧉ md" onPress={() => ctx.onCopy(tableMarkdown(node))} />
      <Button key={`${key}:tsv`} dimColor label="⧉ tsv" onPress={() => ctx.onCopy(tableTsv(node))} />
    </Box>
  )
  const linkLines =
    p.links.length === 0 ? null : (
      <Box flexDirection="column">
        {p.links.map((href, i) => (
          <Text {...mutedProps(ctx)}>
            [{i + 1}] {href}
          </Text>
        ))}
      </Box>
    )

  let nodes = 0
  let chars = 0
  const rowsOut: RenderNode[] = []
  let shown = 0

  if (widths === null) {
    const headLabels = p.header
    const labelNodes = headLabels.map(h => segNodes(h, ctx))
    for (const row of p.rows) {
      const lines: RenderNode[] = []
      let cost = 3
      let cc = 0
      row.forEach((cell, c) => {
        if (cell.length === 0 && headLabels[c]!.length === 0) return
        const body = segNodes(cell, ctx)
        cost += 3 + labelNodes[c]!.length + body.length
        cc += segsWidth(cell) + segsWidth(headLabels[c]!) + 2
        lines.push(
          <Text>
            {labelNodes[c]}
            {': '}
            {body}
          </Text>,
        )
      })
      if (nodes + cost > NODE_BUDGET || chars + cc > CHAR_BUDGET) break
      nodes += cost
      chars += cc
      shown++
      rowsOut.push(
        <Box flexDirection="column" borderStyle="round" paddingX={1} {...borderProps(ctx, tk.border)}>
          {lines}
        </Box>,
      )
    }
  } else {
    const border = (s: string): RenderNode => <Text {...tint(ctx, tk.border)}>{s}</Text>
    const rule = (l: string, m: string, r: string): RenderNode => border(l + widths.map(w => repeat('─', w + 2)).join(m) + r)
    const wrapped = (cells: readonly Seg[][]): Seg[][][] => cells.map((cell, c) => wrapSegs(cell, widths[c]!))
    const multi = p.rows.some(r => r.some((cell, c) => segsWidth(cell) > widths[c]!))
    const buildLines = (cells: readonly Seg[][]): RenderNode[] => {
      const cols = wrapped(cells)
      const height = Math.max(1, ...cols.map(l => l.length))
      const out: RenderNode[] = []
      for (let k = 0; k < height; k++) {
        const kids: RenderNode[] = []
        const push = (s: string): void => {
          const last = kids[kids.length - 1]
          if (typeof last === 'string') kids[kids.length - 1] = last + s
          else kids.push(s)
        }
        for (let c = 0; c < p.ncols; c++) {
          const line = cols[c]![k] ?? []
          const [l, r] = padSplit(widths[c]! - segsWidth(line), node.align[c] ?? null)
          kids.push(border('│'))
          push(' ' + spaces(l))
          for (const n of segNodes(line, ctx)) {
            if (typeof n === 'string') push(n)
            else kids.push(n)
          }
          push(spaces(r) + ' ')
        }
        kids.push(border('│'))
        out.push(<Text wrap="truncate-end">{kids}</Text>)
      }
      return out
    }
    const chunks: RenderNode[] = [rule('╭', '┬', '╮')]
    const head = buildLines(p.header)
    chunks.push(...head, rule('├', '┼', '┤'))
    nodes += head.length * (2 + 3 * p.ncols) + sum(p.header.map(c => c.length)) + 2
    for (let i = 0; i < p.rows.length; i++) {
      const row = p.rows[i]!
      const lines = buildLines(row)
      const rowChars = sum(widths) + chrome(p.ncols)
      const rowCost = lines.length * (2 + 3 * p.ncols) + sum(row.map(c => c.length)) + (multi ? 1 : 0)
      if (nodes + rowCost > NODE_BUDGET || chars + rowChars * lines.length > CHAR_BUDGET) break
      nodes += rowCost
      chars += rowChars * lines.length
      if (multi && i > 0) chunks.push(rule('├', '┼', '┤'))
      chunks.push(...lines)
      shown++
    }
    chunks.push(rule('╰', '┴', '╯'))
    rowsOut.push(...chunks)
  }

  const hidden = p.rows.length - shown
  return (
    <Box flexDirection="column">
      <Box flexDirection="column">{rowsOut}</Box>
      {hidden > 0 ? <Text {...mutedProps(ctx)}>… {hidden} more rows not drawn (copy md / tsv has all)</Text> : null}
      {linkLines}
      {copyRow}
    </Box>
  )
}
