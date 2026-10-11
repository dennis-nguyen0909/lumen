import { styleOf, type RenderCtx } from '../contracts'

export type Base = {
  bold?: boolean
  italic?: boolean
  strike?: boolean
  dim?: boolean
  underline?: boolean
  color?: string
}

export const tint = (ctx: RenderCtx, rgb: string): { color?: string } => (ctx.theme.isMono ? {} : { color: rgb })

export const mutedProps = (ctx: RenderCtx): { color?: string; dimColor?: boolean } =>
  ctx.theme.isMono ? { dimColor: true } : { color: ctx.theme.tokens.muted }

export const borderProps = (ctx: RenderCtx, rgb: string): { borderColor?: string } =>
  ctx.theme.isMono ? {} : { borderColor: rgb }

export const mutedBase = (ctx: RenderCtx): Base => (ctx.theme.isMono ? { dim: true } : { color: ctx.theme.tokens.muted })

export const withColumns = (ctx: RenderCtx, less: number): RenderCtx => ({ ...ctx, columns: Math.max(1, ctx.columns - less) })

export const resolveColorToken = (ctx: RenderCtx, token: string | null | undefined): string | undefined => {
  if (!token || ctx.theme.isMono) return undefined
  const t = ctx.theme.tokens
  if (token.startsWith('series:')) {
    const n = Number(token.slice(7))
    const len = t.series.length
    if (!Number.isFinite(n) || len === 0) return undefined
    return t.series[((n % len) + len) % len]
  }
  const named = (t as unknown as Record<string, unknown>)[token]
  if (typeof named === 'string') return named
  return token.startsWith('#') ? token : undefined
}

export type NoteCtx = RenderCtx & { notes?: ReadonlyMap<string, number> }

export const copyEnabled = (ctx: RenderCtx): boolean => styleOf(ctx).copyButtons && !ctx.isStreaming

const SUPERSCRIPT = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹']

export const superscript = (n: number): string =>
  String(n)
    .split('')
    .map(d => SUPERSCRIPT[Number(d)] ?? d)
    .join('')
