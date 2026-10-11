import type { RenderNode } from 'claude-code'
import type { Block, RenderCtx } from '../contracts'
import { renderChildren } from './dispatch'
import { withColumns } from './style'

type Of<T extends Block['type']> = Extract<Block, { type: T }>

export const detailsKey = (ctx: RenderCtx, path: string): string => `${ctx.messageId}:details:${path}`

export const renderDetails = (node: Of<'details'>, ctx: RenderCtx, path: string, depth: number): RenderNode => {
  const { Box, Button } = ctx.el
  const key = detailsKey(ctx, path)
  const open = ctx.folded.has(key)
  return (
    <Box flexDirection="column">
      <Button key={`${key}:toggle`} plain label={`${open ? '▾' : '▸'} ${node.summary}`} onPress={() => ctx.onToggleFold(key)} />
      {open ? (
        <Box flexDirection="column" paddingLeft={2}>
          {renderChildren(node.children, withColumns(ctx, 2), path, depth + 1)}
        </Box>
      ) : null}
    </Box>
  )
}
