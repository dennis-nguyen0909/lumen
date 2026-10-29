import { describe, expect, test } from 'bun:test'

import { cellsFromSelection } from '../../hooks/dev/selection'

describe('cellsFromSelection', () => {
  test('keeps only the column the drag started in, joining wrapped lines', () => {
    const sel = [
      'Take a screenshot of the preview and │ A preview_screenshot chip and a thumbnail │',
      '│    │                    │ describe what you see"',
    ].join('\n')
    const withRow = '│ 11 │ Skill mention      │ Install any skill │ A green chip │\n' + sel
    expect(cellsFromSelection(sel + '\n│ 13 │ Stock │ "Search │ A │').text).toContain('Take a screenshot of the preview and describe what you see"')
    expect(cellsFromSelection(withRow.split('\n').slice(1).join('\n') + '\n│ 13 │ Stock │ "Search │ A │').text.startsWith('Take a screenshot of the preview and describe what you see"')).toBe(true)
  })
  test('uses the reply tables to find the column when the drag starts mid-cell', () => {
    const sel = 'Take a screenshot of the preview and │ A preview_screenshot chip and a thumbnail │\n│    │                    │ describe what you see"'
    const tables = [[['#', 'Case', 'Steps', 'Expect'], ['12', 'Preview screenshot', '"Take a screenshot of the preview and describe what you see"', 'A preview_screenshot chip and a thumbnail in the chat']]]
    expect(cellsFromSelection(sel, tables)).toEqual({ text: 'Take a screenshot of the preview and describe what you see"', cells: 1, isTable: true })
  })
  test('a drag over several rows gives one line per cell', () => {
    const sel = [
      '│ 11 │ Skill mention │',
      '├────┼───────────────┤',
      '│ 12 │ Preview       │',
    ].join('\n')
    expect(cellsFromSelection(sel)).toEqual({ text: '11\n12', cells: 2, isTable: true })
  })
  test('plain text passes through', () => {
    expect(cellsFromSelection('  hello world \n')).toEqual({ text: 'hello world', cells: 0, isTable: false })
  })
})
