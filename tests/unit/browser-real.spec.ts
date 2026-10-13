import { describe, expect, test } from 'bun:test'

import { browserLabel, browserRunText } from '../../hooks/dev/browser'

const C = 'mcp__claude-in-chrome__'

describe('browser labels from the real claude-in-chrome schema', () => {
  test('clicks use action_summary', () => {
    expect(browserLabel(`${C}computer`, { action: 'left_click', coordinate: [512, 300], tabId: 1, action_summary: 'Opens the Filters menu' })).toBe('Clicked · Opens the Filters menu')
  })
  test('typing never echoes the typed text', () => {
    expect(browserLabel(`${C}computer`, { action: 'type', text: 'hunter2-secret', tabId: 1 })).toBe('Typed 14 chars')
    expect(browserLabel(`${C}computer`, { action: 'type', text: 'hunter2-secret', tabId: 1, action_summary: 'Fills the search box' })).toBe('Typed · Fills the search box')
  })
  test('form_input never shows the value', () => {
    const label = browserLabel(`${C}form_input`, { ref: 'ref_3', value: 'my-password', tabId: 1, action_summary: 'Sets the delivery date' })!
    expect(label).toBe('Filled field · Sets the delivery date')
    expect(label).not.toContain('my-password')
  })
  test('browser_batch counts inner steps', () => {
    const input = { actions: [
      { name: 'navigate', input: { url: 'https://app.dev/login', tabId: 1 } },
      { name: 'computer', input: { action: 'left_click', coordinate: [1, 2], tabId: 1 } },
      { name: 'computer', input: { action: 'type', text: 'x', tabId: 1 } },
      { name: 'computer', input: { action: 'screenshot', tabId: 1 } },
    ] }
    expect(browserLabel(`${C}browser_batch`, input)).toBe('Ran 4 browser steps (1 click, 1 typed, 1 screenshot, 1 navigation)')
    expect(browserRunText([{ tool: `${C}browser_batch`, input }])).toContain('Browsed app.dev · 4 actions')
  })
  test('navigate back/forward and zoom', () => {
    expect(browserLabel(`${C}navigate`, { url: 'back', tabId: 1 })).toBe('Went back')
    expect(browserLabel(`${C}computer`, { action: 'zoom', region: [0, 0, 10, 10], tabId: 1 })).toBe('Zoomed in on screenshot')
  })
})
