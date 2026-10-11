import type { RenderNode } from 'claude-code'

import type { RenderCtx } from '../contracts'
import { describeShell, programsOf } from '../dev/describeShell'
import { failureLine } from '../dev/failure'
import { placesOf, shortenPaths, shortPath } from '../dev/places'
import type { Places, PlacesLike } from '../dev/places'
import { isReadOnlyCommand } from '../dev/shell'
import { failureRow, quietShellResult, shellTokens } from './toolrows'
import type { ToolStyle } from './toolrows'
import { tint } from './style'
import { strWidth } from './width'

export { promptBubble } from './prompt'
export type { PromptStyle } from './prompt'
export type { ToolStyle } from './toolrows'

export type ToolCallLike = {
  tool: string
  input: unknown
  isRunning: boolean
  isErrored: boolean
  isInterrupted: boolean
  output?: unknown
}

export type SegKind = 'verb' | 'command' | 'path' | 'plain'

export type Seg = { text: string; kind: SegKind }

export type LabelMode = 'full' | 'quiet'

const GROUPS: [RegExp, string, string][] = [
  [/^(Bash|PowerShell)$/, 'ran', 'command'],
  [/^Read$/, 'read', 'file'],
  [/^(Write|Edit|MultiEdit|NotebookEdit)$/, 'edited', 'file'],
  [/^(Grep|Glob|LS)$/, 'searched', 'pattern'],
  [/^WebFetch$/, 'fetched', 'page'],
  [/^WebSearch$/, 'searched the web', 'time'],
  [/^(Agent|Task)$/, 'delegated', 'task'],
  [/^Skill$/, 'loaded', 'skill'],
  [/^(TodoWrite|TaskCreate|TaskUpdate)$/, 'updated', 'task list'],
]

const VERBS: Record<string, string> = {
  Bash: 'Ran', PowerShell: 'Ran', Read: 'Read', Write: 'Wrote', Edit: 'Edited', MultiEdit: 'Edited', NotebookEdit: 'Edited',
  Grep: 'Searched', Glob: 'Listed', LS: 'Listed', WebFetch: 'Fetched', WebSearch: 'Searched the web for', Agent: 'Delegated', Task: 'Delegated', Skill: 'Loaded skill',
}

export const TARGETS = ['command', 'file_path', 'notebook_path', 'path', 'pattern', 'url', 'query', 'description', 'skill', 'prompt'] as const

const PATH_FIELDS = new Set(['file_path', 'notebook_path', 'path'])

export const mcpName = (tool: string): string | null => {
  const m = /^mcp__(.+?)__(.+)$/.exec(tool)
  if (!m) return null
  return `${m[1]!.replace(/^plugin_[^_]+_/, '').replace(/_/g, '-')} ${m[2]!.replace(/_/g, ' ')}`
}

const pluralize = (noun: string, n: number): string => {
  if (n === 1) return noun
  if (/(s|x|ch|sh)$/.test(noun)) return `${noun}es`
  if (/[^aeiou]y$/.test(noun)) return `${noun.slice(0, -1)}ies`
  return `${noun}s`
}

export const groupSummary = (calls: readonly { tool: string }[]): string => {
  const counts = new Map<string, { verb: string; noun: string; n: number }>()
  for (const call of calls) {
    const hit = GROUPS.find(([re]) => re.test(call.tool))
    const verb = hit ? hit[1] : 'used'
    const noun = hit ? hit[2] : mcpName(call.tool) ?? call.tool
    const key = `${verb}\u0000${noun}`
    const prev = counts.get(key)
    counts.set(key, { verb, noun, n: (prev?.n ?? 0) + 1 })
  }
  const text = [...counts.values()].map(({ verb, noun, n }) => `${verb} ${n} ${pluralize(noun, n)}`).join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const field = (input: unknown, keys: readonly string[]): { key: string; value: string } | undefined => {
  if (input === null || typeof input !== 'object') return undefined
  for (const k of keys) {
    const v = (input as Record<string, unknown>)[k]
    if (typeof v === 'string' && v.trim() !== '') return { key: k, value: v }
  }
  return undefined
}

const one = (input: unknown, key: string): string | undefined => field(input, [key])?.value

const num = (input: unknown, key: string): number | undefined => {
  const v = input !== null && typeof input === 'object' ? (input as Record<string, unknown>)[key] : undefined
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

const firstLine = (raw: string): { head: string; more: string } => {
  const lines = raw.trim().split('\n')
  const extra = lines.length - 1
  return { head: lines[0]!.trim(), more: extra > 0 ? ` (+${extra} more line${extra === 1 ? '' : 's'})` : '' }
}

const isShellTool = (tool: string): boolean => tool === 'Bash' || tool === 'PowerShell'

const verbOf = (tool: string): string => VERBS[tool] ?? (mcpName(tool) ? `Used ${mcpName(tool)}` : tool)

const withMarker = (segs: Seg[], more: string): Seg[] => (more === '' ? segs : [...segs, { text: more, kind: 'plain' }])

const quietShellSegs = (call: ToolCallLike, places: Places): Seg[] => {
  const command = one(call.input, 'command') ?? ''
  const plain = call.tool === 'Bash' ? describeShell(command, places) : undefined
  if (plain !== undefined) {
    const at = plain.indexOf(' ')
    return at < 0 ? [{ text: plain, kind: 'verb' }] : [{ text: plain.slice(0, at), kind: 'verb' }, { text: plain.slice(at), kind: 'plain' }]
  }
  const description = one(call.input, 'description')
  if (description === undefined) return fullShellSegs(command, places)
  const programs = call.tool === 'Bash' ? programsOf(command) : []
  const d = firstLine(description)
  return withMarker([{ text: programs.length > 0 ? `${d.head} · ${programs.join(', ')}` : d.head, kind: 'plain' }], d.more)
}

const fullShellSegs = (command: string, places: Places): Seg[] => {
  const c = firstLine(command)
  return withMarker([{ text: 'Ran', kind: 'verb' }, { text: ` ${shortenPaths(c.head, places)}`, kind: 'command' }], c.more)
}

export const callSegments = (call: { tool: string; input: unknown }, placesIn: PlacesLike, mode: LabelMode = 'full'): Seg[] => {
  const places = placesOf(placesIn)
  const { tool, input } = call
  if (isShellTool(tool)) {
    if (mode === 'quiet') return quietShellSegs(call as ToolCallLike, places)
    const command = one(input, 'command')
    return command === undefined ? [{ text: verbOf(tool), kind: 'verb' }] : fullShellSegs(command, places)
  }
  const verb: Seg = { text: verbOf(tool), kind: 'verb' }
  if (tool.startsWith('mcp__')) return [verb]
  if (tool === 'Grep') {
    const pattern = one(input, 'pattern')
    const path = one(input, 'path')
    if (pattern !== undefined) {
      const p = firstLine(pattern)
      return withMarker([verb, { text: ` ${path === undefined ? '.' : shortPath(path, places)}`, kind: 'path' }, { text: ` for "${p.head}"`, kind: 'plain' }], p.more)
    }
  }
  if (tool === 'Read') {
    const path = field(input, ['file_path', 'path'])
    const offset = num(input, 'offset')
    const limit = num(input, 'limit')
    if (path !== undefined && (offset !== undefined || limit !== undefined)) {
      const from = offset ?? 1
      const range = limit !== undefined ? ` lines ${from}–${from + limit - 1}` : ` from line ${from}`
      return [verb, { text: ` ${shortPath(path.value, places)}`, kind: 'path' }, { text: range, kind: 'plain' }]
    }
  }
  const hit = field(input, tool === 'Skill' ? ['skill', ...TARGETS] : TARGETS)
  if (hit === undefined) return [verb]
  const t = firstLine(hit.value)
  const isPath = PATH_FIELDS.has(hit.key)
  const segs: Seg[] = [verb, { text: ` ${isPath ? shortPath(t.head, places) : t.head}`, kind: isPath ? 'path' : 'plain' }]
  const args = tool === 'Skill' ? one(input, 'args') : undefined
  if (args !== undefined) segs.push({ text: ` ${firstLine(args).head}`, kind: 'plain' })
  return withMarker(segs, t.more)
}

export const segsText = (segs: readonly Seg[]): string => segs.map(s => s.text).join('')

export const callLabel = (call: { tool: string; input: unknown }, places: PlacesLike, mode: LabelMode = 'full'): string =>
  segsText(callSegments(call, places, mode))

export const callTarget = (input: unknown, places: PlacesLike): string | undefined => {
  const hit = field(input, TARGETS)
  if (hit === undefined) return undefined
  const p = placesOf(places)
  const t = firstLine(hit.value)
  return (PATH_FIELDS.has(hit.key) ? shortPath(t.head, p) : t.head) + t.more
}

type Status = { color: string; glyph: string; suffix: 'failed' | 'interrupted' | null }

const statusOf = (ctx: RenderCtx, failed: boolean, running: boolean, interrupted: boolean): Status => {
  const t = ctx.theme.tokens
  if (failed) return { color: t.danger, glyph: '●', suffix: 'failed' }
  if (running) return { color: t.accent, glyph: '◌', suffix: null }
  if (interrupted) return { color: t.muted, glyph: '○', suffix: 'interrupted' }
  return { color: t.success, glyph: '●', suffix: null }
}

type Role = 'verb' | 'plain' | 'path' | 'cmd' | 'flag' | 'string'

const isDim = (style: ToolStyle): boolean => style === 'chat' || style === 'tree-dim'

const roleProps = (ctx: RenderCtx, style: ToolStyle, role: Role): Record<string, unknown> => {
  const t = ctx.theme.tokens
  const dim = isDim(style)
  const bold = style === 'tree-bold' || (style === 'classic' && role === 'verb')
  const out: Record<string, unknown> = bold ? { bold: true } : {}
  if (role === 'path') return { ...out, ...tint(ctx, t.path) }
  if (role === 'cmd') return { ...out, ...tint(ctx, t.accent) }
  if (role === 'string') return { ...out, ...tint(ctx, t.success) }
  if (role === 'flag') return { ...out, ...(ctx.theme.isMono ? { dimColor: true } : { color: t.muted }) }
  if (ctx.theme.isMono) return dim ? { ...out, dimColor: true } : out
  return { ...out, color: dim ? t.muted : t.text }
}

const segNodes = (seg: Seg, ctx: RenderCtx, style: ToolStyle): RenderNode => {
  const { Text } = ctx.el
  if (seg.kind === 'command') {
    return (
      <Text>
        {shellTokens(seg.text).map(tok => <Text {...roleProps(ctx, style, tok.role)}>{tok.text}</Text>)}
      </Text>
    )
  }
  return <Text {...roleProps(ctx, style, seg.kind === 'verb' ? 'verb' : seg.kind === 'path' ? 'path' : 'plain')}>{seg.text}</Text>
}

const frame = (ctx: RenderCtx, style: ToolStyle, status: Status, segs: readonly Seg[], tail: readonly Seg[] = []): RenderNode => {
  const { Box, Text } = ctx.el
  const t = ctx.theme.tokens
  const suffix = status.suffix === null ? null : <Text {...(status.suffix === 'failed' ? tint(ctx, t.danger) : roleProps(ctx, 'chat', 'plain'))}>{` ${status.suffix}`}</Text>
  const plain = segsText(segs) + segsText(tail) + (status.suffix === null ? '' : ` ${status.suffix}`)
  const label = (
    <Text wrap="truncate-end">
      {segs.map(s => segNodes(s, ctx, style))}
      {tail.map(s => segNodes(s, ctx, style))}
      {suffix}
    </Text>
  )
  const dot = <Text {...tint(ctx, status.color)}>{status.glyph}</Text>
  if (style === 'chat') {
    const cap = Math.max(20, Math.floor(ctx.columns * 0.6))
    const w = Math.min(strWidth(plain) + 2, cap)
    return (
      <Box flexDirection="row" justifyContent="flex-end" width="100%">
        <Box width={w} flexDirection="row" justifyContent="flex-end">
          {label}
          <Text> </Text>
          {dot}
        </Box>
      </Box>
    )
  }
  if (style === 'classic') {
    return (
      <Box flexDirection="row">
        <Box width={2} flexShrink={0}>
          {dot}
        </Box>
        {label}
      </Box>
    )
  }
  return (
    <Box flexDirection="row">
      <Box width={4} flexShrink={0}>
        <Text {...tint(ctx, status.color)}>{'  ⎿ '}</Text>
      </Box>
      {label}
    </Box>
  )
}

export const toolCallRow = (call: ToolCallLike, ctx: RenderCtx, places: PlacesLike, toolStyle: ToolStyle = 'chat', mode: LabelMode = 'full'): RenderNode =>
  frame(ctx, toolStyle, statusOf(ctx, call.isErrored, call.isRunning, call.isInterrupted), callSegments(call, places, mode))

export const toolGroupRow = (calls: readonly ToolCallLike[], isActive: boolean, ctx: RenderCtx, places: PlacesLike, toolStyle: ToolStyle = 'chat'): RenderNode => {
  const p = placesOf(places)
  const failed = calls.filter(c => c.isErrored).length
  const running = isActive && calls.some(c => c.isRunning)
  const interrupted = failed === 0 && !running && calls.some(c => c.isInterrupted)
  const last = calls[calls.length - 1]
  const lastTarget = last && !last.tool.startsWith('mcp__') ? callTarget(last.input, p) : undefined
  const segs: Seg[] = [{ text: groupSummary(calls), kind: 'verb' }]
  const tail: Seg[] = []
  if (failed > 0) tail.push({ text: ` · ${failed} failed`, kind: 'plain' })
  if (lastTarget !== undefined) tail.push({ text: ` · last: ${lastTarget}`, kind: 'plain' })
  const status = { ...statusOf(ctx, failed > 0, running, interrupted), suffix: null }
  return frame(ctx, toolStyle, status, segs, tail)
}

export const quietGroup = (calls: readonly ToolCallLike[], isActive: boolean, ctx: RenderCtx, places: PlacesLike, toolStyle: ToolStyle = 'chat'): RenderNode => {
  const { Box } = ctx.el
  const failed = calls.filter(c => c.isErrored)
  const running = isActive && calls.some(c => c.isRunning)
  const labelled = calls.map(c => callSegments(c, places, 'quiet'))
  const kept = labelled.filter((s, i) => i === 0 || segsText(s) !== segsText(labelled[i - 1]!))
  const segs: Seg[] = []
  kept.forEach((s, i) => {
    if (i > 0) segs.push({ text: ' · ', kind: 'plain' })
    segs.push(...s)
  })
  const row = frame(ctx, toolStyle, statusOf(ctx, failed.length > 0, running, false), segs)
  const failures = failed.flatMap(c => {
    const f = failureLine(c.output)
    return f === null ? [] : [failureRow(f, ctx, toolStyle)]
  })
  const results = calls.flatMap(c => {
    const command = isShellTool(c.tool) ? one(c.input, 'command') : undefined
    if (command === undefined || c.isErrored || c.output === undefined || isReadOnlyCommand(command)) return []
    const r = quietShellResult(c.output, ctx)
    return r === null ? [] : [r]
  })
  if (failures.length === 0 && results.length === 0) return row
  return (
    <Box flexDirection="column">
      {row}
      {failures}
      {results}
    </Box>
  )
}
