const SEP = /│/
const RULE = /^[\s─━═┼┿╪├┤╞╡╭╮╰╯┬┴]*$/

const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim()

const columnOf = (fragment: string, tables: readonly (readonly (readonly string[])[])[]): number => {
  for (let t = tables.length - 1; t >= 0; t--) {
    for (const row of tables[t]!) {
      const c = row.findIndex(cell => tidy(cell).includes(fragment))
      if (c >= 0) return c
    }
  }
  return -1
}

export type CellCopy = { text: string; cells: number; isTable: boolean }

export const cellsFromSelection = (selection: string, tables: readonly (readonly (readonly string[])[])[] = []): CellCopy => {
  const lines = selection.replace(/\r/g, '').split('\n')
  if (!lines.some(l => SEP.test(l))) return { text: selection.trim(), cells: 0, isTable: false }
  const full = lines.find(l => /^\s*│.*│\s*$/.test(l))
  const ncols = full ? full.split(SEP).length - 2 : null
  const first = lines[0] ?? ''
  const firstParts = first.split(SEP)
  const startsOnBorder = /^\s*│/.test(first)
  const lead = tidy((startsOnBorder ? firstParts[1] : firstParts[0]) ?? '')
  const known = lead.length >= 3 ? columnOf(lead, tables) : -1
  let column: number
  if (known >= 0) column = known + 1
  else if (startsOnBorder) column = 1
  else if (ncols !== null) column = Math.max(1, ncols + 1 - (firstParts.length - 1))
  else column = -1
  const groups: string[][] = [[]]
  lines.forEach((line, i) => {
    if (RULE.test(line) && line.trim() !== '') {
      if (groups[groups.length - 1]!.length > 0) groups.push([])
      return
    }
    const parts = line.split(SEP)
    let piece: string | undefined
    if (i === 0 && !startsOnBorder) piece = parts[0]
    else if (/^\s*│/.test(line) && column > 0) piece = parts[column]
    else if (column < 0) piece = /│\s*$/.test(line) ? undefined : parts[parts.length - 1]
    else piece = parts.length === 1 ? parts[0] : undefined
    const text = tidy(piece ?? '')
    if (text !== '') groups[groups.length - 1]!.push(text)
  })
  const cells = groups.map(g => g.join(' ')).filter(t => t !== '')
  return { text: cells.join('\n'), cells: cells.length, isTable: true }
}
