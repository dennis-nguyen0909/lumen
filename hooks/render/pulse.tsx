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
  const hint = view.hint ? ' · /lumen music setup for live bars' : ''
  const width = view.width ?? ctx.columns
  const room = Math.max(6, width - time.length - hint.length - 6 - (view.inline ? bars + 1 : 0))
  let spectrum: RenderNode = ''
  if (view.levels && bars > 0) {
    if (view.raster) {
      const { Raster } = ctx.el as Extract<Elements, { Raster: unknown }>
      spectrum = <Raster key="pulse" columns={bars} rows={view.rows} cells={pulseCells(view.levels, view.rows, view.palette)} />
    } else {
      spectrum = <Text {...tint(ctx, t.accent)}>{textSpectrum(view.levels)}</Text>
    }
  }
  if (view.inline) {
    return (
      <Box flexDirection="row" columnGap={1}>
        <Text wrap="truncate-end">
          <Text {...tint(ctx, t.accent)}>♪ </Text>
          <Text>{clipText(title, room)}</Text>
          {hint ? <Text {...mutedProps(ctx)}>{hint}</Text> : ''}
        </Text>
        {spectrum}
        {time ? <Text {...mutedProps(ctx)}>{time}</Text> : ''}
      </Box>
    )
  }
  return (
    <Box flexDirection="column">
      <Box flexDirection="row" columnGap={1}>
        <Text wrap="truncate-end">
          <Text {...tint(ctx, t.accent)}>♪ </Text>
          <Text>{clipText(title, room)}</Text>
          {hint ? <Text {...mutedProps(ctx)}>{hint}</Text> : ''}
        </Text>
        {time ? <Text {...mutedProps(ctx)}>{time}</Text> : ''}
      </Box>
      {spectrum}
    </Box>
  )
}
