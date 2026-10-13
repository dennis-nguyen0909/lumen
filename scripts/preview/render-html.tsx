import { parseColor, toHex } from '../../hooks/theme/color'
import type { Theme } from '../../hooks/contracts'
import type { TChild, TNode } from '../../tests/unit/harness'

export type Opts = { theme: Theme }

const NAMED: Record<string, string> = { gray: '#8b8b8b', grey: '#8b8b8b', orange: '#ff9e3b', pink: '#f78fb3', purple: '#a78bfa', white: '#e5e5e5', black: '#000000' }

export const css = (color: unknown): string | undefined => {
  if (typeof color !== 'string' || color === '') return undefined
  const rgb = parseColor(color)
  if (rgb) return toHex(rgb)
  return NAMED[color.toLowerCase()] ?? color
}

export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const isWide = (c: number): boolean =>
  (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xff60) || (c >= 0x1f300 && c <= 0x1faff)

const plainRange = (c: number): boolean => c < 0x250 || (c >= 0x1e00 && c <= 0x1eff) || (c >= 0x2500 && c <= 0x259f)

export const text = (s: string): string => {
  let out = ''
  for (const ch of s) {
    const c = ch.codePointAt(0) as number
    if (plainRange(c)) out += esc(ch)
    else if (isWide(c)) out += `<i class="g g2">${esc(ch)}</i>`
    else out += `<i class="g">${esc(ch)}</i>`
  }
  return out
}

const ch = (v: unknown): string | undefined => (typeof v === 'number' ? `${v}ch` : typeof v === 'string' ? v : undefined)

const ln = (v: unknown): string | undefined => (typeof v === 'number' ? `calc(${v} * var(--lh))` : typeof v === 'string' ? v : undefined)

const num = (v: unknown): number => (typeof v === 'number' ? v : 0)

const JUSTIFY: Record<string, string> = { 'flex-start': 'flex-start', 'flex-end': 'flex-end', center: 'center', 'space-between': 'space-between', 'space-around': 'space-around', 'space-evenly': 'space-evenly' }

const boxStyle = (p: Record<string, unknown>): { style: string; cls: string } => {
  const s: string[] = []
  const dir = typeof p.flexDirection === 'string' ? p.flexDirection : 'row'
  s.push(`flex-direction:${dir}`)
  if (p.flexWrap === 'wrap') s.push('flex-wrap:wrap')
  if (p.flexWrap === 'wrap-reverse') s.push('flex-wrap:wrap-reverse')
  if (typeof p.flexGrow === 'number') s.push(`flex-grow:${p.flexGrow}`)
  if (typeof p.flexShrink === 'number') s.push(`flex-shrink:${p.flexShrink}`)
  const basis = ch(p.flexBasis)
  if (basis) s.push(`flex-basis:${basis}`)
  const gap = typeof p.gap === 'number' ? p.gap : 0
  const col = typeof p.columnGap === 'number' ? p.columnGap : gap
  const row = typeof p.rowGap === 'number' ? p.rowGap : gap
  if (col) s.push(`column-gap:${col}ch`)
  if (row) s.push(`row-gap:calc(${row} * var(--lh))`)
  const bordered = typeof p.borderStyle === 'string' && p.borderStyle !== 'none'
  const pad = num(p.padding)
  const mar = num(p.margin)
  const padX = typeof p.paddingX === 'number' ? p.paddingX : pad
  const padY = typeof p.paddingY === 'number' ? p.paddingY : pad
  const marX = typeof p.marginX === 'number' ? p.marginX : mar
  const marY = typeof p.marginY === 'number' ? p.marginY : mar
  const pt = typeof p.paddingTop === 'number' ? p.paddingTop : padY
  const pb = typeof p.paddingBottom === 'number' ? p.paddingBottom : padY
  const pl = typeof p.paddingLeft === 'number' ? p.paddingLeft : padX
  const pr = typeof p.paddingRight === 'number' ? p.paddingRight : padX
  const mt = typeof p.marginTop === 'number' ? p.marginTop : marY
  const mb = typeof p.marginBottom === 'number' ? p.marginBottom : marY
  const ml = typeof p.marginLeft === 'number' ? p.marginLeft : marX
  const mr = typeof p.marginRight === 'number' ? p.marginRight : marX
  const vb = bordered ? ' + var(--lh)' : ''
  const hb = bordered ? ' + 1ch' : ''
  if (pt || bordered) s.push(`padding-top:calc(${pt} * var(--lh)${vb})`)
  if (pb || bordered) s.push(`padding-bottom:calc(${pb} * var(--lh)${vb})`)
  if (pl || bordered) s.push(`padding-left:calc(${pl} * 1ch${hb})`)
  if (pr || bordered) s.push(`padding-right:calc(${pr} * 1ch${hb})`)
  if (mt) s.push(`margin-top:calc(${mt} * var(--lh))`)
  if (mb) s.push(`margin-bottom:calc(${mb} * var(--lh))`)
  if (ml) s.push(`margin-left:${ml}ch`)
  if (mr) s.push(`margin-right:${mr}ch`)
  const w = ch(p.width)
  if (w) s.push(`width:${w}`)
  const h = ln(p.height)
  if (h) s.push(`height:${h}`)
  const minW = ch(p.minWidth)
  if (minW) s.push(`min-width:${minW}`)
  const maxW = ch(p.maxWidth)
  if (maxW) s.push(`max-width:${maxW}`)
  const minH = ln(p.minHeight)
  if (minH) s.push(`min-height:${minH}`)
  if (typeof p.justifyContent === 'string' && JUSTIFY[p.justifyContent]) s.push(`justify-content:${JUSTIFY[p.justifyContent]}`)
  if (typeof p.alignItems === 'string') s.push(`align-items:${p.alignItems}`)
  if (typeof p.alignSelf === 'string') s.push(`align-self:${p.alignSelf}`)
  const bg = css(p.backgroundColor)
  if (bg) s.push(`background:${bg}`)
  let cls = 'b'
  if (bordered) {
    cls += ` bd bd-${String(p.borderStyle)}`
    const bc = css(p.borderColor)
    if (bc) s.push(`--bc:${bc}`)
  }
  return { style: s.join(';'), cls }
}

const KEYWORDS = new Set(
  'const let var function return if else for while do switch case break continue new class extends import export from default async await try catch finally throw typeof instanceof in of as type interface enum implements public private protected readonly static def lambda None True False elif pass with yield not and or is fi then done esac echo cd ls git bun npm pnpm node sudo rm mv cp cat grep sed awk curl true false null undefined this void'.split(' '),
)

const HASH_LANGS = new Set(['bash', 'sh', 'shell', 'zsh', 'python', 'py', 'yaml', 'yml', 'toml', 'ruby', 'rb', 'dockerfile', 'make'])
const SLASH_LANGS = new Set(['ts', 'tsx', 'js', 'jsx', 'typescript', 'javascript', 'mjs', 'cjs', 'java', 'go', 'rust', 'rs', 'c', 'cpp', 'swift', 'kotlin', 'css', 'json'])

const EXT: Record<string, string> = { ts: 'ts', tsx: 'tsx', js: 'js', jsx: 'jsx', mjs: 'js', json: 'json', sh: 'bash', py: 'python', yml: 'yaml', yaml: 'yaml', go: 'go', rs: 'rust', css: 'css' }

const langOf = (language: unknown, path: unknown): string => {
  if (typeof language === 'string' && language !== '') return language.toLowerCase()
  if (typeof path === 'string') return EXT[path.split('.').pop() ?? ''] ?? ''
  return ''
}

export const highlight = (src: string, lang: string, theme: Theme): string => {
  const t = theme.tokens
  const color = (c: string, s: string, extra = ''): string => `<span style="color:${css(c)}${extra}">${text(s)}</span>`
  if (!HASH_LANGS.has(lang) && !SLASH_LANGS.has(lang)) return text(src)
  const comment = HASH_LANGS.has(lang) ? '#[^\\n]*' : '\\/\\/[^\\n]*|\\/\\*[^\\n]*?\\*\\/'
  const re = new RegExp(`(${comment})|("(?:[^"\\\\\\n]|\\\\.)*"?|'(?:[^'\\\\\\n]|\\\\.)*'?|\`(?:[^\`\\\\\\n]|\\\\.)*\`?)|(\\b\\d[\\d_.]*\\b)|([A-Za-z_$][\\w$]*)`, 'g')
  let out = ''
  let last = 0
  for (const m of src.matchAll(re)) {
    const at = m.index as number
    out += text(src.slice(last, at))
    last = at + m[0].length
    if (m[1] !== undefined) out += color(t.muted, m[0], ';font-style:italic')
    else if (m[2] !== undefined) out += color(t.success, m[0])
    else if (m[3] !== undefined) out += color(t.number, m[0])
    else if (m[4] !== undefined && KEYWORDS.has(m[4])) out += color(t.important, m[0])
    else out += text(m[0])
  }
  return out + text(src.slice(last))
}

const tint = (c: string, pct: number): string => `color-mix(in srgb, ${css(c)} ${pct}%, transparent)`

const diffHtml = (source: string, lang: string, theme: Theme): string => {
  const t = theme.tokens
  let oldNo = 0
  let newNo = 0
  const rows: string[] = []
  const gut = (n: number | null): string => `<span class="gut">${n === null ? '' : String(n).padStart(4, ' ')}</span>`
  for (const line of source.split('\n')) {
    const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
    if (head) {
      oldNo = Number(head[1])
      newNo = Number(head[2])
      rows.push(`<div class="dl" style="color:${css(t.info)}">${gut(null)}<span class="mk"> </span>${text(line)}</div>`)
      continue
    }
    if (line.startsWith('+') && !line.startsWith('+++')) {
      rows.push(`<div class="dl" style="background:${tint(t.success, 16)}">${gut(newNo)}<span class="mk" style="color:${css(t.success)}">+</span>${highlight(line.slice(1), lang, theme)}</div>`)
      newNo++
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      rows.push(`<div class="dl" style="background:${tint(t.danger, 16)}">${gut(oldNo)}<span class="mk" style="color:${css(t.danger)}">-</span>${highlight(line.slice(1), lang, theme)}</div>`)
      oldNo++
    } else {
      const body = line.startsWith(' ') ? line.slice(1) : line
      rows.push(`<div class="dl">${gut(newNo)}<span class="mk"> </span>${highlight(body, lang, theme)}</div>`)
      oldNo++
      newNo++
    }
  }
  return rows.join('')
}

const codeHtml = (p: Record<string, unknown>, theme: Theme): string => {
  const source = typeof p.source === 'string' ? p.source : ''
  const lang = langOf(p.language, p.path)
  if (p.format === 'diff' || lang === 'diff') return `<div class="code diff">${diffHtml(source, langOf(undefined, p.path), theme)}</div>`
  const start = typeof p.startLine === 'number' ? p.startLine : null
  const lines = source.replace(/\n$/, '').split('\n')
  const body = lines.map((l, i) => `<div class="dl">${start === null ? '' : `<span class="gut">${String(start + i).padStart(3, ' ')}</span> `}${highlight(l === '' ? ' ' : l, lang, theme)}</div>`).join('')
  return `<div class="code">${body}</div>`
}

const rasterHtml = (p: Record<string, unknown>): string => {
  const columns = Number(p.columns)
  const rows = Number(p.rows)
  const buf = Buffer.from(String(p.cells ?? ''), 'base64')
  const ab = new ArrayBuffer(buf.length - (buf.length % 4))
  new Uint8Array(ab).set(buf.subarray(0, ab.byteLength))
  const words = new Uint32Array(ab)
  const rgb = (n: number): string => `#${(n & 0xffffff).toString(16).padStart(6, '0')}`
  const bgOf = (n: number): string => (n === 0x01000000 ? 'transparent' : rgb(n))
  const out: string[] = []
  for (let r = 0; r < rows; r++) {
    const runs: { cp: number; fg: number; bg: number; n: number }[] = []
    for (let x = 0; x < columns; x++) {
      const i = (r * columns + x) * 3
      const cp = words[i] ?? 0x20
      const fg = words[i + 1] ?? 0
      const bg = words[i + 2] ?? 0x01000000
      const last = runs[runs.length - 1]
      if (last && last.cp === cp && last.fg === fg && last.bg === bg) last.n++
      else runs.push({ cp, fg, bg, n: 1 })
    }
    const cells = runs.map(({ cp, fg, bg, n }) => {
      const w = `width:${n}ch`
      if (cp === 0x2580) return `<i class="c" style="${w};background-image:linear-gradient(${rgb(fg)} 50%,${bgOf(bg)} 50%);background-size:1ch 100%"></i>`
      if (cp === 0x2584) return `<i class="c" style="${w};background-image:linear-gradient(${bgOf(bg)} 50%,${rgb(fg)} 50%);background-size:1ch 100%"></i>`
      if (cp === 0x2588) return `<i class="c" style="${w};background:${rgb(fg)}"></i>`
      if (cp === 0x20) return `<i class="c" style="${w};background:${bgOf(bg)}"></i>`
      return `<i class="c" style="${w};color:${rgb(fg)};background:${bgOf(bg)}">${String.fromCodePoint(cp).repeat(n)}</i>`
    })
    out.push(`<div class="rr">${cells.join('')}</div>`)
  }
  return `<div class="raster">${out.join('')}</div>`
}

const plainText = (n: TChild): string => (typeof n === 'string' ? n : n.children.map(plainText).join(''))

const textStyle = (p: Record<string, unknown>, theme: Theme): string => {
  const s: string[] = []
  let fg = css(p.color)
  let bg = css(p.backgroundColor)
  if (p.inverse === true) {
    const nf = bg ?? css(theme.tokens.background)
    const nb = fg ?? css(theme.tokens.text)
    fg = nf
    bg = nb
  }
  if (fg) s.push(`color:${fg}`)
  if (bg) s.push(`background:${bg}`)
  if (p.bold === true) s.push('font-weight:700')
  if (p.italic === true) s.push('font-style:italic')
  const deco = [p.underline === true ? 'underline' : '', p.strikethrough === true ? 'line-through' : ''].filter(Boolean).join(' ')
  if (deco) s.push(`text-decoration:${deco}`)
  if (p.dimColor === true) s.push('opacity:.6')
  return s.join(';')
}

const attr = (style: string): string => (style ? ` style="${style}"` : '')

const render = (node: TChild, theme: Theme, inText: boolean): string => {
  if (typeof node === 'string') return inText ? text(node) : `<span class="s">${text(node)}</span>`
  const p = node.props
  const kids = (inT: boolean): string => node.children.map(c => render(c, theme, inT)).join('')
  switch (node.type) {
    case 'Box': {
      const { style, cls } = boxStyle(p)
      return `<div class="${cls}"${attr(style)}>${kids(false)}</div>`
    }
    case 'Text': {
      const truncate = typeof p.wrap === 'string' && p.wrap.startsWith('truncate')
      const style = textStyle(p, theme)
      if (inText) return `<span${attr(style)}>${kids(true)}</span>`
      return `<div class="t${truncate ? ' tr' : ''}"${attr(style)}>${kids(true)}</div>`
    }
    case 'Button': {
      const label = String(p.label ?? plainText(node))
      const shown = p.plain === true || label.startsWith('[') ? label : `[ ${label} ]`
      const style = p.dimColor === true || p.plain !== true ? 'opacity:.6' : ''
      return `<span class="btn${p.plain === true ? ' plain' : ''}"${attr(style)}>${text(shown)}</span>`
    }
    case 'Link': {
      const label = String(p.label ?? plainText(node))
      return `<span style="color:${css(theme.tokens.link)};text-decoration:underline">${text(label)}</span>`
    }
    case 'Code':
      return codeHtml(p, theme)
    case 'Markdown':
      return `<div class="t">${text(String(p.source ?? p.text ?? plainText(node)))}</div>`
    case 'Raster':
      return rasterHtml(p)
    case 'Svg':
      return typeof p.source === 'string' && p.source.startsWith('<svg') ? `<div class="svg">${p.source}</div>` : `<div class="t">${text(String(p.alt ?? ''))}</div>`
    case 'Image':
      return `<div class="t" style="opacity:.6">${text(`[image: ${String(p.alt ?? p.src ?? '')}]`)}</div>`
    case 'Input': {
      const value = typeof p.value === 'string' && p.value !== '' ? text(p.value) : `<span style="opacity:.55">${text(String(p.placeholder ?? ''))}</span>`
      const submit = typeof p.submitLabel === 'string' ? `<span class="btn" style="opacity:.6">${text(`[ ${p.submitLabel} ]`)}</span>` : ''
      return `<div class="b" style="flex-direction:row;column-gap:1ch"><div class="b bd bd-round" style="--bc:${css(theme.tokens.border)};flex-grow:1;padding:var(--lh) 2ch"><div class="t">${value}</div></div>${submit}</div>`
    }
    default:
      return kids(inText)
  }
}

export const toHtml = (node: TChild | TNode, opts: Opts): string => render(node, opts.theme, false)

export const BASE_CSS = `
*{box-sizing:border-box}
html,body{margin:0}
.term{--lh:17px;font-family:"JetBrains Mono","SF Mono",Menlo,Monaco,Consolas,"DejaVu Sans Mono","Liberation Mono",monospace;font-size:14px;line-height:var(--lh);font-variant-ligatures:none;font-kerning:none;white-space:pre-wrap;-webkit-font-smoothing:antialiased;tab-size:4}
.term .b{display:flex;min-width:0;position:relative}
.term .t{min-width:0;white-space:pre-wrap;word-break:break-word}
.term .tr{white-space:pre;overflow:hidden;text-overflow:ellipsis}
.term .s{white-space:pre-wrap}
.term .g{display:inline-block;width:1ch;text-align:center;font-style:normal;overflow:visible;white-space:pre;vertical-align:top;height:var(--lh)}
.term .g2{width:2ch}
.term .bd::before{content:"";position:absolute;left:.5ch;right:.5ch;top:calc(var(--lh)/2);bottom:calc(var(--lh)/2);border:1px solid var(--bc,currentColor);border-radius:6px;pointer-events:none}
.term .bd-bold::before{border-width:2px}
.term .bd-double::before{border-width:3px;border-style:double;border-radius:2px}
.term .bd-single::before,.term .bd-classic::before{border-radius:1px}
.term .btn{white-space:pre}
.term .code{display:block;min-width:0;width:100%}
.term .dl{white-space:pre-wrap;min-height:var(--lh)}
.term .gut{opacity:.45;display:inline-block;width:4ch;white-space:pre}
.term .mk{display:inline-block;width:2ch;white-space:pre;text-align:left}
.term .raster{display:block}
.term .rr{display:flex;height:var(--lh);white-space:pre}
.term .c{display:inline-block;height:var(--lh);font-style:normal;overflow:hidden;white-space:pre;flex:none}
.term .svg svg{max-width:100%;height:auto}
`

export const PAGE_CSS = `
body{min-height:100vh;padding:28px;background:linear-gradient(135deg,#3b4262 0%,#232840 55%,#171a2b 100%);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.win{width:max-content;border-radius:10px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.45),0 0 0 1px rgba(255,255,255,.08)}
.bar{height:34px;display:flex;align-items:center;padding:0 14px;position:relative}
.dots{display:flex;gap:8px}
.dots i{width:12px;height:12px;border-radius:50%;display:block}
.ttl{position:absolute;left:0;right:0;text-align:center;font-size:12.5px;letter-spacing:.2px;pointer-events:none}
.pad{padding:14px 18px 18px}
`

const mix = (a: string, b: string, t: number): string => {
  const x = parseColor(a) ?? [0, 0, 0]
  const y = parseColor(b) ?? [0, 0, 0]
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t])
}

export const terminalBlock = (html: string, opts: { theme: Theme; columns: number; extraStyle?: string }): string => {
  const t = opts.theme.tokens
  return `<div class="term" style="width:${opts.columns}ch;background:${css(t.background)};color:${css(t.text)};${opts.extraStyle ?? ''}">${html}</div>`
}

export const page = (opts: { name: string; title: string; windowTitle: string; theme: Theme; columns: number; body: string; extraCss?: string }): string => {
  const t = opts.theme.tokens
  const bg = css(t.background) as string
  const barBg = opts.theme.isDark ? mix(bg, '#ffffff', 0.08) : mix(bg, '#000000', 0.07)
  const barFg = opts.theme.isDark ? mix(bg, '#ffffff', 0.55) : mix(bg, '#000000', 0.55)
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(opts.title)}</title>
<style>${BASE_CSS}${PAGE_CSS}${opts.extraCss ?? ''}</style></head>
<body>
<div class="win" id="win" data-scene="${esc(opts.name)}">
<div class="bar" style="background:${barBg};color:${barFg}"><div class="dots"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></div><div class="ttl">${esc(opts.windowTitle)}</div></div>
<div class="pad" style="background:${bg}"><div class="term" style="width:${opts.columns}ch;background:${bg};color:${css(t.text)}">${opts.body}</div></div>
</div>
</body></html>
`
}
