import type { RenderNode } from 'claude-code'
import type { Block, RenderCtx } from '../contracts'
import { renderChildren } from './dispatch'
import { blocksMarkdown } from './md'
import { ALERT_META } from './quote'
import { borderProps, copyEnabled, tint, withColumns } from './style'

type Of<T extends Block['type']> = Extract<Block, { type: T }>

export const renderAlert = (node: Of<'alert'>, ctx: RenderCtx, path: string, depth: number): RenderNode => {
  const { Box, Text, Button } = ctx.el
  const meta = ALERT_META[node.kind]
  const rgb = ctx.theme.tokens[meta.token]
  const copy = copyEnabled(ctx)
  const key = `${ctx.messageId}:alert:${path}:copy`
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1} {...borderProps(ctx, rgb)}>
      <Box flexDirection="row" justifyContent="space-between">
        <Text bold {...tint(ctx, rgb)}>
          {meta.icon} {meta.title}
        </Text>
        {copy ? <Button key={key} dimColor label="⧉ copy" onPress={() => ctx.onCopy(blocksMarkdown(node.children))} /> : null}
      </Box>
      {renderChildren(node.children, withColumns(ctx, 4), path, depth + 1)}
    </Box>
  )
}
