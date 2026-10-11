import type { RenderNode } from 'claude-code'
import type { Block, RenderCtx } from '../contracts'
import { renderChildren } from './dispatch'
import { mutedProps, tint, withColumns } from './style'
import { repeat } from './width'

type Of<T extends Block['type']> = Extract<Block, { type: T }>

const BULLETS = ['•', '◦', '▪']

export const progressBar = (done: number, total: number, width: number): string => {
  const filled = total === 0 ? 0 : Math.round((done / total) * width)
  return repeat('▰', filled) + repeat('▱', width - filled)
}

export const renderList = (node: Of<'list'>, ctx: RenderCtx, path: string, depth: number): RenderNode => {
  const { Box, Text } = ctx.el
  const tk = ctx.theme.tokens
  const tasks = node.items.filter(it => it.checked !== null)
  const done = tasks.filter(it => it.checked === true).length
  const last = node.start + node.items.length - 1
  const markerWidth = node.ordered ? String(Math.max(last, node.start)).length + 1 : 1
  const inner = withColumns(ctx, markerWidth + 1)
  const bullet = BULLETS[depth % BULLETS.length]!
  return (
    <Box flexDirection="column">
      {tasks.length > 0 ? (
        <Text {...mutedProps(ctx)}>
          {done}/{tasks.length} done {progressBar(done, tasks.length, 10)}
        </Text>
      ) : null}
      {node.items.map((item, i) => {
        const isTask = item.checked !== null
        const isDone = item.checked === true
        const marker = isTask ? (isDone ? '✓' : '○') : node.ordered ? `${node.start + i}.` : bullet
        const markerProps = isTask ? (isDone ? { ...tint(ctx, tk.success), bold: true } : mutedProps(ctx)) : mutedProps(ctx)
        const base = isDone ? (ctx.theme.isMono ? { dim: true, strike: true } : { dim: true, strike: true, color: tk.muted }) : undefined
        return (
          <Box flexDirection="row">
            <Box width={markerWidth + 1} flexShrink={0}>
              <Text {...markerProps}>{marker}</Text>
            </Box>
            <Box flexDirection="column" flexShrink={1}>
              {renderChildren(item.children, inner, `${path}.${i}`, depth + 1, base, true)}
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}
