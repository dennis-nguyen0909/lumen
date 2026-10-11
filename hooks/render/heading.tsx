import type { RenderNode } from 'claude-code'
import type { Block, RenderCtx } from '../contracts'
import { renderInline } from './inline'
import { borderProps, tint } from './style'
import { repeat } from './width'

type HeadingBlock = Extract<Block, { type: 'heading' }>

export const renderHeading = (node: HeadingBlock, ctx: RenderCtx): RenderNode => {
  const { Box, Text } = ctx.el
  const tk = ctx.theme.tokens
  if (node.depth === 1) {
    return (
      <Box borderStyle="round" paddingX={1} alignSelf="flex-start" {...borderProps(ctx, tk.accent)}>
        {renderInline(node.children, ctx, { bold: true, color: tk.accent })}
      </Box>
    )
  }
  if (node.depth === 2) {
    return (
      <Box flexDirection="column">
        {renderInline(node.children, ctx, { bold: true, color: tk.heading })}
        <Text {...tint(ctx, tk.border)}>{repeat('━', ctx.columns)}</Text>
      </Box>
    )
  }
  return renderInline(node.children, ctx, { bold: true, color: tk.accent })
}
