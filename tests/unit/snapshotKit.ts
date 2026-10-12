import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_STYLE } from '../../hooks/contracts'
import type { RenderCtx } from '../../hooks/contracts'
import { drawDiagram, drawGraphic } from '../../hooks/diagram'
import { parse } from '../../hooks/parse'
import { renderBlocks, renderReply } from '../../hooks/render'
import { PRESETS, resolveTheme } from '../../hooks/theme'
import { fakeElements, type TChild, type TNode } from './harness'

export const ROOT = join(import.meta.dir, '..')
export const SNAP_DIR = join(ROOT, 'snapshots')
export const FIXTURE_DIR = join(ROOT, 'fixtures')

export type Surface = 'terminal' | 'desktop'

export const hash = (s: string): string => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

export const ctxFor = (themeName: string, columns: number, surface: Surface): RenderCtx => {
  const theme = resolveTheme({ name: themeName, env: { COLORTERM: 'truecolor' } })
  return {
    el: fakeElements as unknown as RenderCtx['el'],
    theme,
    columns,
    surface,
    messageId: 'snap',
    isStreaming: false,
    folded: new Set<string>(),
    onToggleFold: () => undefined,
    onCopy: () => undefined,
    drawDiagram,
    drawGraphic: (lang, source, cols) => {
      const raw = (PRESETS[theme.name] ?? theme).tokens
      return drawGraphic(lang, source, cols, surface, { series: [...raw.series], muted: raw.muted, text: raw.text, background: raw.background })
    },
    isLinear: false,
    style: DEFAULT_STYLE,
  }
}

export const renderMarkdown = (source: string, ctx: RenderCtx): TNode => renderReply(parse(source), ctx, { isFirstOfReply: true }) as unknown as TNode

export const renderPlain = (source: string, ctx: RenderCtx): TNode => renderBlocks(parse(source), ctx) as unknown as TNode

const fmtValue = (key: string, v: unknown): string => {
  if (typeof v === 'function') return 'fn'
  if (key === 'cells' && typeof v === 'string') return `#${hash(v)}`
  if (key === 'source' && typeof v === 'string' && v.length > 120) return `#${hash(v)}`
  if (typeof v === 'string') return JSON.stringify(v)
  return JSON.stringify(v) ?? String(v)
}

const fmtProps = (props: Record<string, unknown>): string => {
  const parts = Object.keys(props)
    .filter(k => k !== 'key')
    .sort()
    .map(k => (props[k] === true ? k : `${k}=${fmtValue(k, props[k])}`))
  return parts.length ? `{${parts.join(',')}}` : ''
}

const serializeInto = (n: TChild, depth: number, out: string[]): void => {
  const pad = '  '.repeat(depth)
  if (typeof n === 'string') {
    out.push(`${pad}${JSON.stringify(n)}`)
    return
  }
  const head = `${n.type}${fmtProps(n.props)}`
  if (n.children.length > 0 && n.children.every(c => typeof c === 'string')) {
    out.push(`${pad}${head}: ${JSON.stringify(n.children.join(''))}`)
    return
  }
  out.push(`${pad}${head}`)
  for (const c of n.children) serializeInto(c, depth + 1, out)
}

export const serialize = (tree: TNode): string => {
  const out: string[] = []
  serializeInto(tree, 0, out)
  return `${out.join('\n')}\n`
}

export const updating = (): boolean => process.env.UPDATE_SNAPSHOTS === '1'

export const readText = (path: string): string => readFileSync(path, 'utf8')

export const writeText = (path: string, text: string): void => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
}

export const hasFile = (path: string): boolean => existsSync(path)
