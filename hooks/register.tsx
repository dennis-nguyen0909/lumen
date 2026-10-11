import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import { compactTokens, levelOf, limitLabel, meter, rasterCells, sparkline } from './dev/usage'

const PANE = 'lumen-spike'
const bandHidden = atom({ plugin: 'lumen', key: 'bandHidden' } as const, false)

const COLOR = { ok: 0xa6e3a1, warn: 0xf9e2af, danger: 0xf38ba8 } as const
const HEX = { ok: '#a6e3a1', warn: '#f9e2af', danger: '#f38ba8' } as const

export const register: Register = (on, options) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'lumen', description: 'lumen: spike pane, band toggle', argumentHint: '[spike|band]' })
    return next(e)
  })

  on('command.run', { command: 'lumen' }, async ($, e) => {
    const arg = String(e.args ?? '').trim()
    if (arg === 'band') {
      await update($, bandHidden, v => !v)
      return { text: 'lumen: band toggled.' }
    }
    await $.ui.open({ id: PANE, title: 'lumen spike' })
    return { text: 'lumen: spike pane opened.' }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (!options.band || e.props.hasSurvey || (await read($, bandHidden))) return next(e)
    const usage = await $.session.usage()
    const { Box, Text } = $.ui.resolve(e)
    const percent = usage.context.percent ?? null
    const level = levelOf(percent ?? 0)
    return (
      <Box flexDirection="row" columnGap={2}>
        <Text color={HEX[level]}>
          ctx {meter(percent ?? 0, 10)} {percent === null ? '—' : `${Math.round(percent)}%`}
          {usage.context.tokens ? ` ${compactTokens(usage.context.tokens)}/${compactTokens(usage.context.window)}` : ''}
        </Text>
        {usage.cost ? <Text dimColor>${usage.cost.usd.toFixed(2)}</Text> : null}
        {usage.rateLimits.map(l => (
          <Text color={HEX[levelOf(l.percentUsed)]}>{limitLabel(l.kind)} {Math.round(l.percentUsed)}%</Text>
        ))}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const values = [3, 5, 2, 8, 6, 9, 4, 7, 10, 6, 3, 8, 12, 9, 5]
    const surface = e.surface
    if (e.surface === 'terminal') {
      const { Box, Text, Raster } = $.ui.resolve(e)
      return (
        <Box flexDirection="column">
          <Text bold>lumen spike</Text>
          <Text>surface: {surface} · columns: {String(e.props.bodyColumns)}</Text>
          <Text>sparkline: {sparkline(values)}</Text>
          <Raster key="bars" columns={values.length} rows={4} cells={rasterCells(values, 4, COLOR.ok)} />
        </Box>
      )
    }
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        <Text bold>lumen spike</Text>
        <Text>surface: {surface} · columns: {String(e.props.bodyColumns)}</Text>
        <Text>sparkline: {sparkline(values)}</Text>
      </Box>
    )
  })
}
