import type { RenderNode } from 'claude-code'
import type { Inline, RenderCtx } from '../contracts'
import { pushSeg, type Seg } from './seg'
import { mutedBase, type Base } from './style'

const WEB_HREF = /^https?:\/\/[^\s\u0000-\u001f\u007f]+$/i
const FILE_HREF = /^file:\/\/\/[^\s\u0000-\u001f\u007f?#]*$/i

const hostOf = (href: string): string => {
  if (/^file:/i.test(href)) return href.slice(7)
  const m = /^https?:\/\/([^/?#]+)/i.exec(href)
  return (m?.[1] ?? href).replace(/^www\./i, '').toLowerCase()
}

export const linkTarget = (href: string, label: string): string | null => {
  const host = hostOf(href)
  const plain = label.trim().toLowerCase()
  if (plain === href.toLowerCase() || plain.includes(host)) return null
  return host
}

export const isSafeHref = (href: string): boolean =>
  WEB_HREF.test(href) || (FILE_HREF.test(href) && !href.slice(7).split('/').includes('..'))

const TOKEN =
  /(?:~|\.{1,2})?\/[\w.@+~-]+(?:\/[\w.@+~-]+)*(?::\d+(?::\d+)?)?|[\w.@+-]+(?:\/[\w.@+-]+)+(?::\d+(?::\d+)?)?|v?\d+(?:[.,]\d+)*(?:ms|ns|us|µs|min|[smhd]|%|[KMGT]i?B?|x)?/g

const WORD = /[A-Za-z0-9_]/

type Kind = 'number' | 'path'

const classify = (m: string, before: string, after: string): Kind | null => {
  if (before !== '' && (WORD.test(before) || before === '.' || before === '-')) return null
  if (after !== '' && WORD.test(after)) return null
  const startsDigit = /^v?\d/.test(m)
  if (startsDigit && !m.includes('/')) return 'number'
  if (m.includes('/')) {
    if (/^(~|\.{1,2})?\//.test(m)) return m.length > 1 && /[\w]/.test(m.slice(1)) ? 'path' : null
    const last = m.split('/').pop() ?? ''
    if (/\.[A-Za-z0-9]+(:\d+)*$/.test(last) || m.split('/').length > 2) return 'path'
    return null
  }
  return null
}

export const tokenizePlain = (text: string): { t: string; kind: Kind | null }[] => {
  const out: { t: string; kind: Kind | null }[] = []
  let pos = 0
  TOKEN.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = TOKEN.exec(text)) !== null) {
    const start = m.index
    const end = start + m[0].length
    const kind = classify(m[0], start > 0 ? text[start - 1]! : '', end < text.length ? text[end]! : '')
    if (m[0] === '') {
      TOKEN.lastIndex++
      continue
    }
    if (kind === null) continue
    if (start > pos) out.push({ t: text.slice(pos, start), kind: null })
    out.push({ t: m[0], kind })
    pos = end
  }
  if (pos < text.length) out.push({ t: text.slice(pos), kind: null })
  return out
}

export type FlattenOpts = { links?: string[]; flat?: boolean }

type Style = Omit<Seg, 't' | 'href'>

const walk = (inl: readonly Inline[], ctx: RenderCtx, style: Style, segs: Seg[], opts: FlattenOpts, autoColor: boolean): void => {
  const tk = ctx.theme.tokens
  const mono = ctx.theme.isMono
  for (const n of inl) {
    switch (n.type) {
      case 'text': {
        if (!autoColor || mono || style.color) {
          pushSeg(segs, { ...style, t: n.value })
          break
        }
        for (const piece of tokenizePlain(n.value)) {
          const color = piece.kind === 'number' ? tk.number : piece.kind === 'path' ? tk.path : undefined
          pushSeg(segs, color ? { ...style, color, t: piece.t } : { ...style, t: piece.t })
        }
        break
      }
      case 'strong':
        walk(n.children, ctx, { ...style, bold: true }, segs, opts, autoColor)
        break
      case 'emphasis':
        walk(n.children, ctx, { ...style, italic: true }, segs, opts, autoColor)
        break
      case 'delete':
        walk(n.children, ctx, { ...style, strike: true }, segs, opts, autoColor)
        break
      case 'code':
        if (mono) pushSeg(segs, { ...style, t: '`' + n.value + '`' })
        else pushSeg(segs, { ...style, color: tk.inlineCode, t: n.value })
        break
      case 'link': {
        if (!isSafeHref(n.href)) {
          walk(n.children, ctx, style, segs, opts, autoColor)
          break
        }
        const linkStyle: Style = mono ? { ...style, underline: true } : { ...style, color: tk.link, underline: true }
        const inner: Seg[] = []
        walk(n.children, ctx, linkStyle, inner, opts, false)
        for (const s of inner) segs.push({ ...s, href: n.href })
        const target = opts.links ? null : linkTarget(n.href, inner.map(x => x.t).join(''))
        if (target) pushSeg(segs, { ...(mono ? { dim: true } : { color: tk.muted }), t: ` (${target})` })
        if (opts.links) {
          let idx = opts.links.indexOf(n.href)
          if (idx < 0) idx = opts.links.push(n.href) - 1
          pushSeg(segs, { ...(mono ? { dim: true } : { color: tk.muted }), t: ` [${idx + 1}]` })
        }
        break
      }
      case 'image':
        pushSeg(segs, { ...style, ...(mono ? { dim: true } : { color: tk.muted }), t: `[image: ${n.alt || n.src}]` })
        break
      case 'break':
        pushSeg(segs, { ...style, t: opts.flat ? ' ' : '\n' })
        break
      case 'footnoteRef':
        pushSeg(segs, { ...(mono ? { dim: true } : { color: tk.muted }), t: `[^${n.label}]` })
        break
      case 'html':
        pushSeg(segs, { ...style, ...(mono ? { dim: true } : { color: tk.muted }), t: n.value })
        break
    }
  }
}

export const flattenInline = (inl: readonly Inline[], ctx: RenderCtx, base: Base = {}, opts: FlattenOpts = {}): Seg[] => {
  const style: Style = {}
  if (base.bold) style.bold = true
  if (base.italic) style.italic = true
  if (base.strike) style.strike = true
  if (base.dim) style.dim = true
  if (base.underline) style.underline = true
  if (base.color && !ctx.theme.isMono) style.color = base.color
  const segs: Seg[] = []
  walk(inl, ctx, style, segs, opts, !base.color)
  return segs
}

type TextStyleProps = {
  bold?: boolean
  italic?: boolean
  strikethrough?: boolean
  dimColor?: boolean
  underline?: boolean
  color?: string
}

const segProps = (s: Seg): TextStyleProps => {
  const p: TextStyleProps = {}
  if (s.bold) p.bold = true
  if (s.italic) p.italic = true
  if (s.strike) p.strikethrough = true
  if (s.dim) p.dimColor = true
  if (s.underline) p.underline = true
  if (s.color) p.color = s.color
  return p
}

export const segNodes = (segs: readonly Seg[], ctx: RenderCtx): RenderNode[] => {
  const { Text, Link } = ctx.el
  const out: RenderNode[] = []
  for (const s of segs) {
    const props = segProps(s)
    const styled = Object.keys(props).length > 0
    if (s.href) {
      out.push(
        <Text {...props}>
          <Link href={s.href} label={s.t} />
        </Text>,
      )
    } else if (styled) {
      out.push(<Text {...props}>{s.t}</Text>)
    } else {
      const last = out[out.length - 1]
      if (typeof last === 'string') out[out.length - 1] = last + s.t
      else out.push(s.t)
    }
  }
  return out
}

export const renderInline = (inl: readonly Inline[], ctx: RenderCtx, base: Base = {}): RenderNode => {
  const { Text } = ctx.el
  return <Text>{segNodes(flattenInline(inl, ctx, base), ctx)}</Text>
}

export const inlinePlain = (inl: readonly Inline[]): string => {
  let out = ''
  for (const n of inl) {
    switch (n.type) {
      case 'text':
      case 'code':
      case 'html':
        out += n.value
        break
      case 'strong':
      case 'emphasis':
      case 'delete':
      case 'link':
        out += inlinePlain(n.children)
        break
      case 'image':
        out += n.alt
        break
      case 'break':
        out += '\n'
        break
      case 'footnoteRef':
        out += `[^${n.label}]`
        break
    }
  }
  return out
}

export const inlineMarkdown = (inl: readonly Inline[]): string => {
  let out = ''
  for (const n of inl) {
    switch (n.type) {
      case 'text':
        out += n.value
        break
      case 'html':
        out += n.value
        break
      case 'code':
        out += '`' + n.value + '`'
        break
      case 'strong':
        out += '**' + inlineMarkdown(n.children) + '**'
        break
      case 'emphasis':
        out += '*' + inlineMarkdown(n.children) + '*'
        break
      case 'delete':
        out += '~~' + inlineMarkdown(n.children) + '~~'
        break
      case 'link':
        out += '[' + inlineMarkdown(n.children) + '](' + n.href + ')'
        break
      case 'image':
        out += '![' + n.alt + '](' + n.src + ')'
        break
      case 'break':
        out += '<br>'
        break
      case 'footnoteRef':
        out += `[^${n.label}]`
        break
    }
  }
  return out
}

export const mutedInline = (inl: readonly Inline[], ctx: RenderCtx): RenderNode => renderInline(inl, ctx, mutedBase(ctx))
