/// <reference types="bun" />
import { describe, expect, test } from 'bun:test'
import { PRESETS, contrastRatio, detectDepth, downsample, ensureContrast, parseColor, resolveTheme } from '../../hooks/theme'
import type { ThemeTokens } from '../../hooks/contracts'

const TOKEN_KEYS: (keyof ThemeTokens)[] = [
  'background', 'accent', 'text', 'muted', 'heading', 'tableHeader', 'border', 'number', 'path', 'link',
  'inlineCode', 'success', 'warning', 'danger', 'info', 'tip', 'important', 'series',
]
const READABLE: (keyof ThemeTokens)[] = ['text', 'heading', 'tableHeader', 'link', 'number', 'path', 'success', 'warning', 'danger']
const NAMES = [
  'catppuccin-mocha', 'catppuccin-latte', 'tokyo-night', 'dracula', 'nord', 'gruvbox-dark',
  'github-dark', 'github-light', 'okabe-ito', 'high-contrast', 'mono',
]
const nonMono = Object.values(PRESETS).filter(t => !t.isMono)

describe('presets', () => {
  test('exactly the expected names', () => {
    expect(Object.keys(PRESETS).sort()).toEqual([...NAMES].sort())
  })

  test('every preset defines all tokens as parseable colors', () => {
    for (const theme of Object.values(PRESETS)) {
      for (const key of TOKEN_KEYS) {
        const value = theme.tokens[key]
        expect(value).toBeDefined()
        const list = Array.isArray(value) ? value : [value]
        for (const c of list) expect(parseColor(c as string)).not.toBeNull()
      }
      expect(theme.tokens.series.length).toBeGreaterThanOrEqual(6)
      expect(theme.tokens.series.length).toBeLessThanOrEqual(8)
    }
  })

  test('only mono is mono', () => {
    expect(Object.values(PRESETS).filter(t => t.isMono).map(t => t.name)).toEqual(['mono'])
  })

  test('readable tokens reach 4.5:1 on background', () => {
    for (const theme of nonMono) {
      for (const key of READABLE) {
        const ratio = contrastRatio(theme.tokens[key] as string, theme.tokens.background)
        expect(ratio, `${theme.name}.${key}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  test('okabe-ito and high-contrast pass for all tokens', () => {
    for (const name of ['okabe-ito', 'high-contrast']) {
      const t = PRESETS[name]!.tokens
      for (const key of TOKEN_KEYS) {
        if (key === 'background') continue
        const min = key === 'border' || key === 'muted' ? 3 : 4.5
        const list = Array.isArray(t[key]) ? (t[key] as readonly string[]) : [t[key] as string]
        for (const c of list) expect(contrastRatio(c, t.background), `${name}.${key} ${c}`).toBeGreaterThanOrEqual(min)
      }
    }
  })
})

describe('color', () => {
  test('parse formats', () => {
    expect(parseColor('#fff')).toEqual([255, 255, 255])
    expect(parseColor('#1e1e2e')).toEqual([30, 30, 46])
    expect(parseColor('rgb(10, 20, 30)')).toEqual([10, 20, 30])
    expect(parseColor('red')).not.toBeNull()
    expect(parseColor('nope')).toBeNull()
  })

  test('contrast ratio extremes', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(contrastRatio('#777', '#777')).toBeCloseTo(1, 5)
  })

  test('ensureContrast lightens on dark and darkens on light', () => {
    const lighter = ensureContrast('#333333', '#000000', 4.5)
    expect(contrastRatio(lighter, '#000000')).toBeGreaterThanOrEqual(4.5)
    const darker = ensureContrast('#cccccc', '#ffffff', 4.5)
    expect(contrastRatio(darker, '#ffffff')).toBeGreaterThanOrEqual(4.5)
    expect(ensureContrast('#ffffff', '#000000', 4.5)).toBe('#ffffff')
  })

  test('downsample', () => {
    expect(downsample('#1E1E2E', 'truecolor')).toBe('#1e1e2e')
    expect(downsample('#ff0000', '256')).toBe('ansi256(196)')
    expect(downsample('#fa8072', '256')).toMatch(/^ansi256\(\d{1,3}\)$/)
    expect(parseColor('ansi256(196)')).toEqual([255, 0, 0])
    expect(downsample('#ff0000', '16')).toMatch(/^red/)
    expect(downsample('#000000', '16')).toBe('black')
    expect(downsample('#ffffff', '16')).toBe('whiteBright')
    expect(downsample('#0dbc79', '16')).toMatch(/green/i)
  })
})

describe('resolveTheme', () => {
  test('unknown name falls back to catppuccin-mocha', () => {
    const t = resolveTheme({ name: 'nope', env: { COLORTERM: 'truecolor' } })
    expect(t.name).toBe('catppuccin-mocha')
  })

  test('named theme', () => {
    expect(resolveTheme({ name: 'dracula', env: { COLORTERM: 'truecolor' } }).tokens.background).toBe('#282a36')
  })

  test('NO_COLOR forces mono', () => {
    const t = resolveTheme({ name: 'dracula', env: { NO_COLOR: '1', COLORTERM: 'truecolor' } })
    expect(t.isMono).toBe(true)
    expect(t.name).toBe('mono')
    expect(resolveTheme({ name: 'dracula', env: { NO_COLOR: '', COLORTERM: 'truecolor' } }).isMono).toBe(false)
  })

  test('depth detection', () => {
    expect(detectDepth({ COLORTERM: 'truecolor' })).toBe('truecolor')
    expect(detectDepth({ COLORTERM: '24bit' })).toBe('truecolor')
    expect(detectDepth({ TERM_PROGRAM: 'Apple_Terminal', TERM: 'xterm-256color' })).toBe('256')
    expect(detectDepth({ TERM: 'xterm-256color' })).toBe('256')
    expect(detectDepth({ TERM: 'xterm' })).toBe('16')
    expect(detectDepth({})).toBe('16')
    expect(detectDepth({ FORCE_COLOR: '3' })).toBe('truecolor')
    expect(detectDepth({ FORCE_COLOR: '2', COLORTERM: 'truecolor' })).toBe('256')
    expect(detectDepth({ FORCE_COLOR: '1', COLORTERM: 'truecolor' })).toBe('16')
  })

  test('tokens are downsampled to the depth', () => {
    const t16 = resolveTheme({ env: { TERM: 'xterm' } })
    expect(t16.depth).toBe('16')
    expect(t16.tokens.text).toMatch(/^[a-z]+(Bright)?$/i)
    expect(t16.tokens.series.every(c => /^[a-z]+(Bright)?$/i.test(c))).toBe(true)
    const t256 = resolveTheme({ env: { TERM: 'xterm-256color' } })
    expect(t256.tokens.text).toMatch(/^ansi256\(\d{1,3}\)$/)
  })

  test('overrides apply before downsampling', () => {
    const t = resolveTheme({ env: { COLORTERM: 'truecolor' }, overrides: { accent: '#123456' } })
    expect(t.tokens.accent).toBe('#123456')
  })
})
