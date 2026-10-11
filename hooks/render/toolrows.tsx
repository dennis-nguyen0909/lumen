import type { RenderNode } from 'claude-code'
import type { RenderCtx } from '../contracts'
import { diffStats, unifiedDiff } from '../dev/diff'
import { borderProps, mutedProps, tint } from './style'

export const WRITE_PREVIEW_LINES = 40

const header = (path: string, right: RenderNode, ctx: RenderCtx): RenderNode => {
  const { Box, Text } = ctx.el
  return (
    <Box flexDirection="row" justifyContent="space-between">
      <Text bold {...tint(ctx, ctx.theme.tokens.path)}>
        {path}
      </Text>
      {right}
    </Box>
  )
}

export const editDiffCard = (path: string, oldText: string, newText: string, ctx: RenderCtx): RenderNode => {
  const { Box, Text, Code } = ctx.el
  const t = ctx.theme.tokens
  const stats = diffStats(oldText, newText)
  const source = unifiedDiff(oldText, newText)
  const right = (
    <Text>
      <Text {...tint(ctx, t.success)}>+{stats.added}</Text>
      <Text> </Text>
      <Text {...tint(ctx, t.danger)}>−{stats.removed}</Text>
    </Text>
  )
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1} {...borderProps(ctx, t.border)}>
      {header(path, right, ctx)}
      {source === '' ? <Text {...mutedProps(ctx)}>No changes</Text> : <Code source={source} format="diff" path={path} />}
    </Box>
  )
}

export const writeCard = (path: string, content: string, ctx: RenderCtx): RenderNode => {
  const { Box, Text, Code } = ctx.el
  const t = ctx.theme.tokens
  const all = content.split('\n')
  if (all.length > 1 && all[all.length - 1] === '') all.pop()
  const shown = all.slice(0, WRITE_PREVIEW_LINES)
  const more = all.length - shown.length
  const right = (
    <Text {...tint(ctx, t.success)}>
      +{all.length} {all.length === 1 ? 'line' : 'lines'}
    </Text>
  )
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1} {...borderProps(ctx, t.border)}>
      {header(path, right, ctx)}
      <Code source={shown.join('\n')} path={path} startLine={1} />
      {more > 0 ? <Text {...mutedProps(ctx)}>+{more} more lines</Text> : null}
    </Box>
  )
}

export const quietRow = (summary: string, ctx: RenderCtx): RenderNode => {
  const { Text } = ctx.el
  return <Text {...mutedProps(ctx)}>✓ {summary}</Text>
}
