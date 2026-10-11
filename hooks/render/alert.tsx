import type { RenderNode } from 'claude-code'
import type { Block, RenderCtx } from '../contracts'
import { renderChildren } from './dispatch'
import { ALERT_META } from './quote'
import { borderProps, tint, withColumns } from './style'

type Of<T extends Block['type']> = Extract<Block, { type: T }>

export const renderAlert = (node: Of<'alert'>, ctx: RenderCtx, path: string, depth: number): RenderNode => {
  const { Box, Text } = ctx.el
  const meta = ALERT_META[node.kind]
  const rgb = ctx.theme.tokens[meta.token]
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1} {...borderProps(ctx, rgb)}>
      <Text bold {...tint(ctx, rgb)}>
        {meta.icon} {meta.title}
      </Text>
      {renderChildren(node.children, withColumns(ctx, 4), path, depth + 1)}
    </Box>
  )
}
