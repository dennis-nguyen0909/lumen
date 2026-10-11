import type { RenderNode } from 'claude-code'
import type { Block, RenderCtx } from '../contracts'
import { mutedBase, mutedProps } from './style'
import { renderChildren } from './dispatch'
import { repeat } from './width'

type Of<T extends Block['type']> = Extract<Block, { type: T }>

export const renderRule = (ctx: RenderCtx): RenderNode => {
  const { Text } = ctx.el
  return <Text {...mutedProps(ctx)}>{repeat('─', ctx.columns)}</Text>
}

export const renderMath = (node: Of<'math'>, ctx: RenderCtx): RenderNode => {
  const { Box, Text, Code } = ctx.el
  return (
    <Box flexDirection="column">
      <Text {...mutedProps(ctx)}>math</Text>
      <Code language="latex" source={node.value} />
    </Box>
  )
}

export const renderHtml = (node: Of<'html'>, ctx: RenderCtx): RenderNode => {
  const { Text } = ctx.el
  return <Text {...mutedProps(ctx)}>{node.value}</Text>
}

export const renderFootnotes = (node: Of<'footnotes'>, ctx: RenderCtx, path: string, depth: number): RenderNode => {
  const { Box, Text } = ctx.el
  const label = (l: string): string => `[^${l}]`
  const markerWidth = node.items.reduce((w, it) => Math.max(w, label(it.label).length), 0) + 1
  const inner = { ...ctx, columns: Math.max(1, ctx.columns - markerWidth) }
  return (
    <Box flexDirection="column">
      {node.items.map((item, i) => (
        <Box flexDirection="row">
          <Box width={markerWidth}>
            <Text {...mutedProps(ctx)}>{label(item.label)}</Text>
          </Box>
          <Box flexDirection="column" flexShrink={1}>
            {renderChildren(item.children, inner, `${path}.${i}`, depth + 1, mutedBase(ctx), true)}
          </Box>
        </Box>
      ))}
    </Box>
  )
}
