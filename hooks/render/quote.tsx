import type { RenderNode } from 'claude-code'
import type { AlertKind, Block, RenderCtx } from '../contracts'
import { renderChildren } from './dispatch'
import { borderProps, withColumns } from './style'

type Of<T extends Block['type']> = Extract<Block, { type: T }>

export const renderQuote = (node: Of<'quote'>, ctx: RenderCtx, path: string, depth: number): RenderNode => {
  const { Box } = ctx.el
  return (
    <Box borderStyle="quote" paddingLeft={1} {...borderProps(ctx, ctx.theme.tokens.accent)}>
      {renderChildren(node.children, withColumns(ctx, 3), path, depth + 1)}
    </Box>
  )
}

export const ALERT_META: Record<AlertKind, { icon: string; title: string; token: 'info' | 'tip' | 'important' | 'warning' | 'danger' }> = {
  note: { icon: 'ℹ', title: 'Note', token: 'info' },
  tip: { icon: '💡', title: 'Tip', token: 'tip' },
  important: { icon: '❗', title: 'Important', token: 'important' },
  warning: { icon: '⚠', title: 'Warning', token: 'warning' },
  caution: { icon: '⛔', title: 'Caution', token: 'danger' },
}
