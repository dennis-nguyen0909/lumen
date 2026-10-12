import type { Block, DiagramResult, Inline, RenderCtx, Theme } from '../../hooks/contracts'

export type TNode = { type: string; props: Record<string, unknown>; children: TChild[] }
export type TChild = TNode | string

const flatten = (xs: unknown, out: TChild[] = []): TChild[] => {
  if (Array.isArray(xs)) {
    for (const x of xs) flatten(x, out)
  } else if (typeof xs === 'number') out.push(String(xs))
  else if (typeof xs === 'string') out.push(xs)
  else if (xs && typeof xs === 'object') out.push(xs as TNode)
  return out
}

const g = globalThis as unknown as Record<string, unknown>

g.h = (tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): TChild => {
  if (typeof tag === 'function') return (tag as (p: unknown) => TChild)({ ...(props ?? {}), children: flatten(children) })
  return { type: String(tag), props: props ?? {}, children: flatten(children) }
}
g.Fragment = (p: { children?: unknown }): TNode => ({ type: 'Box', props: { flexDirection: 'column' }, children: flatten(p.children) })

const make =
  (type: string) =>
  (all: Record<string, unknown>): TNode => {
    const { children, ...props } = all
    return { type, props, children: flatten(children) }
  }

export const fakeElements = {
  Box: make('Box'),
  Text: make('Text'),
  Button: make('Button'),
  Link: make('Link'),
  Code: make('Code'),
  Raster: make('Raster'),
  Svg: make('Svg'),
  Input: make('Input'),
  Image: make('Image'),
}

export const fixtureTheme: Theme = {
  name: 'fixture',
  isDark: true,
  isMono: false,
  tokens: {
    background: '#101010',
    accent: '#a1a1a1',
    text: '#eeeeee',
    muted: '#777777',
    heading: '#b2b2b2',
    tableHeader: '#c3c3c3',
    border: '#444444',
    number: '#d4d4d4',
    path: '#e5e5e5',
    link: '#1166ff',
    inlineCode: '#f6f6f6',
    success: '#22cc22',
    warning: '#ccaa22',
    danger: '#cc2222',
    info: '#2288cc',
    tip: '#22cccc',
    important: '#aa22cc',
    series: ['#ff0001', '#ff0002', '#ff0003'],
  },
}

export const monoTheme: Theme = { ...fixtureTheme, name: 'mono', isMono: true }

export type Calls = { copies: string[]; toggles: string[]; diagrams: string[] }
export type TestCtx = RenderCtx & { calls: Calls }

const defaultDiagram = (): DiagramResult => ({
  ok: true,
  kind: 'flowchart',
  lines: ['┌───┐', '│ A │', '└───┘'],
  colors: null,
  alt: 'A',
})

export const makeCtx = (over: Partial<RenderCtx> = {}): TestCtx => {
  const calls: Calls = { copies: [], toggles: [], diagrams: [] }
  const ctx: RenderCtx = {
    el: fakeElements as unknown as RenderCtx['el'],
    theme: fixtureTheme,
    columns: 80,
    surface: 'terminal',
    messageId: 'm1',
    isStreaming: false,
    folded: new Set<string>(),
    onToggleFold: key => void calls.toggles.push(key),
    onCopy: text => void calls.copies.push(text),
    drawDiagram: (lang, source) => {
      calls.diagrams.push(`${lang}:${source}`)
      return defaultDiagram()
    },
    ...over,
  }
  return Object.assign(ctx, { calls })
}

export const t = (value: string): Inline => ({ type: 'text', value })
export const para = (...children: Inline[]): Block => ({ type: 'paragraph', children })
export const text = (value: string): Block => para(t(value))

export const textOf = (n: TChild): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''))

export const walk = (n: TChild, fn: (n: TNode) => void): void => {
  if (typeof n === 'string') return
  fn(n)
  for (const c of n.children) walk(c, fn)
}

export const findAll = (n: TChild, pred: (n: TNode) => boolean): TNode[] => {
  const out: TNode[] = []
  walk(n, x => {
    if (pred(x)) out.push(x)
  })
  return out
}

export const ofType = (n: TChild, type: string): TNode[] => findAll(n, x => x.type === type)

export const countNodes = (n: TChild): number => {
  if (typeof n === 'string') return 1
  let total = 1
  for (const c of n.children) total += countNodes(c)
  return total
}

export const totalChars = (n: TChild): number => {
  let total = 0
  const visit = (x: TChild): void => {
    if (typeof x === 'string') total += x.length
    else {
      for (const v of Object.values(x.props)) if (typeof v === 'string') total += v.length
      x.children.forEach(visit)
    }
  }
  visit(n)
  return total
}

export const buttons = (n: TChild): TNode[] => ofType(n, 'Button')

export const buttonLabel = (b: TNode): string => String(b.props.label ?? textOf(b))

export const press = (b: TNode): void => (b.props.onPress as () => void)()

export const COLOR_KEYS = ['color', 'borderColor', 'backgroundColor']

export const colorProps = (n: TChild): { type: string; key: string; value: unknown }[] => {
  const out: { type: string; key: string; value: unknown }[] = []
  walk(n, x => {
    for (const k of COLOR_KEYS) if (k in x.props) out.push({ type: x.type, key: k, value: x.props[k] })
  })
  return out
}

export const hasUndefinedProps = (n: TChild): boolean => findAll(n, x => Object.values(x.props).some(v => v === undefined)).length > 0
