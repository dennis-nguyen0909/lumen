import type { RenderNode } from 'claude-code'

import type { RenderCtx } from '../contracts'
import type { BranchStatus, Danger, HttpResponse, StackFrame, TestSummary } from '../dev'
import { bar } from '../diagram'
import { borderProps, mutedProps, tint } from './style'

const shortPath = (file: string, max: number): string => (file.length <= max ? file : `…${file.slice(file.length - max + 1)}`)

const fileHref = (file: string, line?: number): string | null =>
  /^\/[^\s\u0000-\u001f\u007f:?#]*$/.test(file) && !file.split('/').includes('..') ? `file://${encodeURI(file)}${line ? `#L${line}` : ''}` : null

export const dangerRow = (dangers: readonly Danger[], ctx: RenderCtx): RenderNode => {
  const { Text } = ctx.el
  const t = ctx.theme.tokens
  const top = dangers[0]!
  const color = top.level === 'high' ? t.danger : t.warning
  const rest = dangers.length > 1 ? ` (+${dangers.length - 1} more)` : ''
  return (
    <Text bold {...tint(ctx, color)}>
      {top.level === 'high' ? '⚠ DANGER' : '⚠ careful'}: {top.reason}{rest}
    </Text>
  )
}

export const testCard = (summary: TestSummary, ctx: RenderCtx): RenderNode => {
  const { Box, Text } = ctx.el
  const t = ctx.theme.tokens
  const total = summary.passed + summary.failed + summary.skipped
  const ok = summary.failed === 0
  const width = Math.max(10, Math.min(30, ctx.columns - 40))
  const ratio = total === 0 ? 0 : summary.passed / total
  const shown = summary.failures.slice(0, 8)
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1} {...borderProps(ctx, ok ? t.success : t.danger)}>
      <Text>
        <Text bold {...tint(ctx, ok ? t.success : t.danger)}>{ok ? '✓' : '✗'} {summary.runner}</Text>
        <Text>  </Text>
        <Text {...tint(ctx, t.success)}>{bar(ratio, width)}</Text>
        <Text {...mutedProps(ctx)}>{' '.repeat(Math.max(0, width - Math.ceil(ratio * width)))}</Text>
        <Text>  {summary.passed} passed</Text>
        {summary.failed > 0 ? <Text {...tint(ctx, t.danger)}> · {summary.failed} failed</Text> : ''}
        {summary.skipped > 0 ? <Text {...mutedProps(ctx)}> · {summary.skipped} skipped</Text> : ''}
        {summary.durationMs !== undefined ? <Text {...mutedProps(ctx)}> · {(summary.durationMs / 1000).toFixed(1)}s</Text> : ''}
      </Text>
      {shown.map(f => (
        <Text wrap="truncate-end">
          <Text {...tint(ctx, t.danger)}>✗ </Text>
          <Text>{f.name}</Text>
          {f.file ? <Text {...tint(ctx, t.path)}>  {shortPath(f.file, 50)}{f.line ? `:${f.line}` : ''}</Text> : ''}
          {f.message ? <Text {...mutedProps(ctx)}>  {f.message.split('\n')[0]}</Text> : ''}
        </Text>
      ))}
      {summary.failures.length > shown.length ? <Text {...mutedProps(ctx)}>… {summary.failures.length - shown.length} more failures</Text> : ''}
    </Box>
  )
}

export const stackCard = (headline: string | null, frames: readonly StackFrame[], ctx: RenderCtx): RenderNode => {
  const { Box, Text, Link } = ctx.el
  const t = ctx.theme.tokens
  const own = frames.filter(f => !f.isLibrary)
  const shown = (own.length > 0 ? own : frames).slice(0, 8)
  const hidden = frames.length - shown.length
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1} {...borderProps(ctx, t.danger)}>
      {headline ? <Text bold {...tint(ctx, t.danger)} wrap="truncate-end">{headline}</Text> : ''}
      {shown.map(f => {
        const where = `${shortPath(f.file, 60)}${f.line ? `:${f.line}` : ''}${f.col ? `:${f.col}` : ''}`
        const href = fileHref(f.file, f.line)
        return (
          <Text wrap="truncate-end">
            <Text {...mutedProps(ctx)}>  at </Text>
            {f.fn ? <Text>{f.fn} </Text> : ''}
            {href ? <Link href={href} label={where} /> : <Text {...tint(ctx, t.path)}>{where}</Text>}
          </Text>
        )
      })}
      {hidden > 0 ? <Text {...mutedProps(ctx)}>  … {hidden} library frames hidden</Text> : ''}
    </Box>
  )
}

export const httpCard = (res: HttpResponse, ctx: RenderCtx): RenderNode => {
  const { Text } = ctx.el
  const t = ctx.theme.tokens
  const color = res.status >= 500 ? t.danger : res.status >= 400 ? t.warning : res.status >= 300 ? t.info : t.success
  const type = res.headers.find(h => h.name.toLowerCase() === 'content-type')?.value ?? res.bodyKind
  return (
    <Text>
      <Text bold {...tint(ctx, color)}>● HTTP {res.status} {res.statusText}</Text>
      <Text {...mutedProps(ctx)}>  {type} · {res.body.length} bytes</Text>
    </Text>
  )
}

export const turnFooter = (word: string, duration: string, summary: string, ctx: RenderCtx): RenderNode => {
  const { Text } = ctx.el
  const t = ctx.theme.tokens
  return (
    <Text>
      <Text {...tint(ctx, t.accent)}>✻ </Text>
      <Text {...mutedProps(ctx)}>{word} for </Text>
      <Text {...tint(ctx, t.number)}>{duration}</Text>
      {summary ? <Text {...mutedProps(ctx)}> · {summary}</Text> : ''}
    </Text>
  )
}

export type BandData = {
  contextPercent: number | null
  contextTokens: string | null
  costUsd: number | null
  limits: { label: string; percent: number; resetsIn: string | null }[]
  git: BranchStatus | null
  edits: { files: number; added: number; removed: number }
}

const levelColor = (ctx: RenderCtx, percent: number): string => {
  const t = ctx.theme.tokens
  return percent >= 85 ? t.danger : percent >= 70 ? t.warning : t.success
}

export const band = (data: BandData, ctx: RenderCtx, meter: (p: number, w: number) => string): RenderNode => {
  const { Box, Text } = ctx.el
  const t = ctx.theme.tokens
  const narrow = ctx.columns < 90
  const parts: RenderNode[] = []
  const p = data.contextPercent
  parts.push(
    <Text>
      <Text {...mutedProps(ctx)}>ctx </Text>
      <Text {...tint(ctx, levelColor(ctx, p ?? 0))}>{meter(p ?? 0, narrow ? 6 : 10)} {p === null ? '—' : `${Math.round(p)}%`}</Text>
      {!narrow && data.contextTokens ? <Text {...mutedProps(ctx)}> {data.contextTokens}</Text> : ''}
    </Text>,
  )
  if (data.costUsd !== null) parts.push(<Text {...tint(ctx, t.number)}>${data.costUsd.toFixed(2)}</Text>)
  for (const l of data.limits) {
    parts.push(
      <Text>
        <Text {...mutedProps(ctx)}>{l.label} </Text>
        <Text {...tint(ctx, levelColor(ctx, l.percent))}>{Math.round(l.percent)}%</Text>
        {!narrow && l.resetsIn ? <Text {...mutedProps(ctx)}> ↻{l.resetsIn}</Text> : ''}
      </Text>,
    )
  }
  if (data.git) {
    const g = data.git
    const dirty = g.staged + g.unstaged + g.untracked
    parts.push(
      <Text>
        <Text {...tint(ctx, t.accent)}> {g.branch}</Text>
        {dirty > 0 ? <Text {...tint(ctx, t.warning)}> ●{dirty}</Text> : <Text {...tint(ctx, t.success)}> ✓</Text>}
        {g.ahead > 0 ? <Text {...tint(ctx, t.info)}> ↑{g.ahead}</Text> : ''}
        {g.behind > 0 ? <Text {...tint(ctx, t.warning)}> ↓{g.behind}</Text> : ''}
      </Text>,
    )
  }
  if (data.edits.files > 0) {
    parts.push(
      <Text>
        <Text {...mutedProps(ctx)}>edited {data.edits.files} </Text>
        <Text {...tint(ctx, t.success)}>+{data.edits.added}</Text>
        <Text {...tint(ctx, t.danger)}> −{data.edits.removed}</Text>
      </Text>,
    )
  }
  return (
    <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
      {parts}
    </Box>
  )
}

export type OutlineTurn = { index: number; prompt: string; codeBlocks: number; tools: number }
export type OutlineFile = { file: string; added: number; removed: number }

export const outline = (
  turns: readonly OutlineTurn[],
  files: readonly OutlineFile[],
  ctx: RenderCtx,
  actions: { copyTurn: (index: number) => void; copyFile: (file: string) => void },
  room: number,
): RenderNode => {
  const { Box, Text, Button } = ctx.el
  const t = ctx.theme.tokens
  const fileRoom = Math.min(files.length, Math.max(3, Math.floor(room / 3)))
  const turnRoom = Math.max(3, room - fileRoom - 4)
  const shownTurns = turns.slice(-turnRoom)
  const width = Math.max(10, ctx.columns - 14)
  return (
    <Box flexDirection="column">
      <Text bold {...tint(ctx, t.heading)}>Turns ({turns.length})</Text>
      {turns.length === 0 ? <Text {...mutedProps(ctx)}>No turns yet.</Text> : ''}
      {shownTurns.map(turn => (
        <Box flexDirection="row" columnGap={1}>
          <Text {...tint(ctx, t.number)}>#{turn.index}</Text>
          <Text wrap="truncate-end">{turn.prompt.replace(/\s+/g, ' ').slice(0, width)}</Text>
          {turn.codeBlocks > 0 ? (
            <Button key={`copy-turn-${turn.index}`} plain dimColor label={`⧉${turn.codeBlocks}`} onPress={() => actions.copyTurn(turn.index)} />
          ) : ''}
        </Box>
      ))}
      <Text> </Text>
      <Text bold {...tint(ctx, t.heading)}>Files touched ({files.length})</Text>
      {files.length === 0 ? <Text {...mutedProps(ctx)}>No edits yet.</Text> : ''}
      {files.slice(-fileRoom).map(f => (
        <Box flexDirection="row" columnGap={1}>
          <Text {...tint(ctx, t.success)}>+{f.added}</Text>
          <Text {...tint(ctx, t.danger)}>−{f.removed}</Text>
          <Button key={`file-${f.file}`} plain label={shortPath(f.file, Math.max(10, ctx.columns - 16))} onPress={() => actions.copyFile(f.file)} />
        </Box>
      ))}
    </Box>
  )
}
