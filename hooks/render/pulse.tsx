import type { RenderNode } from 'claude-code'

import type { Elements, RenderCtx } from '../contracts'
import { clipText, pulseCells, textSpectrum, trackTime, type PulseView } from '../dev/pulse'
import { mutedProps, tint } from './style'

export const pulseRow = (view: PulseView, ctx: RenderCtx): RenderNode => {
  const { Box, Text } = ctx.el
  const t = ctx.theme.tokens
  const title = view.title ?? ''
  if (view.linear) return <Text>Now playing: {title}</Text>
  const bars = view.levels ? view.levels.length : 0
  const time = view.title && !view.untimed ? trackTime(view.elapsed, view.duration) : ''
  const hint = view.hint ? ' · /lumen pulse setup for live bars' : ''
  const room = Math.max(8, ctx.columns - bars - time.length - hint.length - 8)
  let spectrum: RenderNode = ''
  if (view.levels && bars > 0) {
    if (view.raster) {
      const { Raster } = ctx.el as Extract<Elements, { Raster: unknown }>
      spectrum = <Raster key="pulse" columns={bars} rows={view.rows} cells={pulseCells(view.levels, view.rows, view.palette)} />
    } else {
      spectrum = <Text {...tint(ctx, t.accent)}>{textSpectrum(view.levels)}</Text>
    }
  }
  return (
    <Box flexDirection="row" columnGap={1}>
      {view.title ? (
        <Text wrap="truncate-end">
          <Text {...tint(ctx, t.accent)}>♪ </Text>
          <Text>{clipText(title, room)}</Text>
          {hint ? <Text {...mutedProps(ctx)}>{hint}</Text> : ''}
        </Text>
      ) : <Text {...tint(ctx, t.accent)}>♪</Text>}
      {spectrum}
      {time ? <Text {...mutedProps(ctx)}>{time}</Text> : ''}
    </Box>
  )
}
