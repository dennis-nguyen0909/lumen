import type { RenderNode } from 'claude-code'

import type { RenderCtx } from '../contracts'
import { mutedProps, tint } from './style'
import { strWidth } from './width'

export type ToolCallLike = { tool: string; input: unknown; isRunning: boolean; isErrored: boolean; isInterrupted: boolean }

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

const TARGETS = ['command', 'file_path', 'notebook_path', 'path', 'pattern', 'url', 'query', 'description', 'skill', 'prompt']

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

const field = (input: unknown, keys: readonly string[]): string | undefined => {
  if (input === null || typeof input !== 'object') return undefined
  for (const k of keys) {
    const v = (input as Record<string, unknown>)[k]
    if (typeof v === 'string' && v.trim() !== '') return v
  }
  return undefined
}

export const shortenPath = (path: string, cwd: string, home: string): string => {
  if (cwd && path.startsWith(`${cwd}/`)) return path.slice(cwd.length + 1)
  if (home && path.startsWith(`${home}/`)) return `~${path.slice(home.length)}`
  return path
}

export const callTarget = (input: unknown, places: { cwd: string; home: string }): string | undefined => {
  const raw = field(input, TARGETS)
  if (raw === undefined) return undefined
  const lines = raw.trim().split('\n')
  const first = lines[0]!.trim()
  const more = lines.length > 1 ? ` (+${lines.length - 1} more line${lines.length === 2 ? '' : 's'})` : ''
  return (first.startsWith('/') ? shortenPath(first, places.cwd, places.home) : first) + more
}

export const callLabel = (call: { tool: string; input: unknown }, places: { cwd: string; home: string }): string => {
  const verb = VERBS[call.tool] ?? (mcpName(call.tool) ? `Used ${mcpName(call.tool)}` : call.tool)
  const target = call.tool.startsWith('mcp__') ? undefined : callTarget(call.input, places)
  return target ? `${verb} ${target}` : verb
}

const statusOf = (ctx: RenderCtx, failed: boolean, running: boolean, interrupted: boolean): { color: string | undefined; glyph: string } => {
  const t = ctx.theme.tokens
  if (failed) return { color: t.danger, glyph: '●' }
  if (running) return { color: t.accent, glyph: '◌' }
  if (interrupted) return { color: t.muted, glyph: '○' }
  return { color: t.success, glyph: '●' }
}

const row = (ctx: RenderCtx, parts: RenderNode[], plainLength: number, status: { color: string | undefined; glyph: string }): RenderNode => {
  const { Box, Text } = ctx.el
  const cap = Math.max(20, Math.floor(ctx.columns * 0.7))
  const w = Math.min(plainLength + 2, cap)
  return (
    <Box flexDirection="row" justifyContent="flex-end" width="100%">
      <Box width={w} flexDirection="row" justifyContent="flex-end">
        <Text wrap="truncate-end" {...mutedProps(ctx)}>{parts}</Text>
        <Text {...tint(ctx, status.color ?? ctx.theme.tokens.muted)}> {status.glyph}</Text>
      </Box>
    </Box>
  )
}

export const toolGroupRow = (calls: readonly ToolCallLike[], isActive: boolean, ctx: RenderCtx, places: { cwd: string; home: string }): RenderNode => {
  const { Text } = ctx.el
  const failed = calls.filter(c => c.isErrored).length
  const running = isActive && calls.some(c => c.isRunning)
  const last = calls[calls.length - 1]
  const lastTarget = last ? callTarget(last.input, places) : undefined
  const summary = groupSummary(calls)
  const parts: RenderNode[] = [summary]
  let plain = summary
  if (failed) {
    parts.push(<Text {...tint(ctx, ctx.theme.tokens.danger)}>{` · ${failed} failed`}</Text>)
    plain += ` · ${failed} failed`
  }
  if (lastTarget && !last!.tool.startsWith('mcp__')) {
    parts.push(` · last: ${lastTarget}`)
    plain += ` · last: ${lastTarget}`
  }
  return row(ctx, parts, strWidth(plain), statusOf(ctx, failed > 0, running, false))
}

export const toolCallRow = (call: ToolCallLike, ctx: RenderCtx, places: { cwd: string; home: string }): RenderNode => {
  const label = callLabel(call, places)
  return row(ctx, [label], strWidth(label), statusOf(ctx, call.isErrored, call.isRunning, call.isInterrupted))
}

export type PromptStyle = 'bubble' | 'bar' | 'off'

export const promptBubble = (text: string, style: PromptStyle, ctx: RenderCtx): RenderNode => {
  const { Box, Text } = ctx.el
  const t = ctx.theme.tokens
  const lines = text.replace(/\s+$/, '').split('\n')
  const body = (
    <Box flexDirection="column">
      {lines.map(line => <Text {...tint(ctx, t.text)}>{line === '' ? ' ' : line}</Text>)}
    </Box>
  )
  if (style === 'bar') {
    return (
      <Box flexDirection="row">
        <Text bold {...tint(ctx, t.accent)}>▌ </Text>
        {body}
      </Box>
    )
  }
  return (
    <Box borderStyle="round" paddingX={1} alignSelf="flex-start" {...(ctx.theme.isMono ? {} : { borderColor: t.accent })}>
      {body}
    </Box>
  )
}
