import type { RenderNode } from 'claude-code'
import type { AlertKind, Block, RenderCtx } from '../contracts'
import { withCopyBeside } from './copy'
import { renderChildren } from './dispatch'
import { blocksMarkdown } from './md'
import { borderProps, withColumns } from './style'

type Of<T extends Block['type']> = Extract<Block, { type: T }>

export const renderQuote = (node: Of<'quote'>, ctx: RenderCtx, path: string, depth: number): RenderNode => {
  const { Box } = ctx.el
  const draw = (c: RenderCtx): RenderNode => (
    <Box borderStyle="quote" paddingLeft={1} {...borderProps(c, c.theme.tokens.accent)}>
      {renderChildren(node.children, withColumns(c, 3), path, depth + 1)}
    </Box>
  )
  if (depth > 0) return draw(ctx)
  return withCopyBeside(ctx, `${ctx.messageId}:quote:${path}:copy`, blocksMarkdown(node.children), draw)
}

export const ALERT_META: Record<AlertKind, { icon: string; title: string; token: 'info' | 'tip' | 'important' | 'warning' | 'danger' }> = {
  note: { icon: 'ⓘ', title: 'Note', token: 'info' },
  tip: { icon: '✦', title: 'Tip', token: 'tip' },
  important: { icon: '◆', title: 'Important', token: 'important' },
  warning: { icon: '▲', title: 'Warning', token: 'warning' },
  caution: { icon: '✕', title: 'Caution', token: 'danger' },
}
