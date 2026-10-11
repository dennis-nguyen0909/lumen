import type { RenderNode } from 'claude-code'
import type { Block, DiagramResult, Elements, GraphicResult, RenderCtx } from '../contracts'
import { graphicAxis } from '../diagram/graphic'
import { mutedProps, resolveColorToken, tint } from './style'
import { strWidth } from './width'

type CodeBlock = Extract<Block, { type: 'code' }>

const DIAGRAM_LANGS = new Set([
  'mermaid',
  'flowchart',
  'sequence',
  'sequencediagram',
  'gantt',
  'pie',
  'chart',
  'xychart',
  'er',
  'erdiagram',
  'statediagram',
  'classdiagram',
  'journey',
  'timeline',
  'mindmap',
  'gitgraph',
  'sparkline',
])

export const isDiagramLang = (lang: string | null): boolean => lang !== null && DIAGRAM_LANGS.has(lang.toLowerCase())

export const safeDraw = (ctx: RenderCtx, lang: string, source: string): DiagramResult => {
  try {
    return ctx.drawDiagram(lang, source, ctx.columns)
  } catch (error) {
    return { ok: false, kind: lang, reason: error instanceof Error ? error.message : 'draw failed' }
  }
}

export const diagramWidth = (result: DiagramResult): number => {
  if (!result.ok) return 0
  let w = 0
  for (const line of result.lines) w = Math.max(w, strWidth(line))
  return w
}

const colorRuns = (line: string, row: readonly (string | null)[] | undefined, ctx: RenderCtx): { t: string; color: string | undefined }[] => {
  const runs: { t: string; color: string | undefined }[] = []
  let i = 0
  for (const ch of line) {
    const color = row ? resolveColorToken(ctx, row[i]) : undefined
    i++
    const last = runs[runs.length - 1]
    if (last && last.color === color) last.t += ch
    else runs.push({ t: ch, color })
  }
  return runs
}

const buttons = (ctx: RenderCtx, key: string, source: string, art: string): RenderNode => {
  const { Box, Button } = ctx.el
  return (
    <Box flexDirection="row" columnGap={1}>
      <Button key={`${key}:source`} dimColor label="⧉ source" onPress={() => ctx.onCopy(source)} />
      <Button key={`${key}:art`} dimColor label="⧉ art" onPress={() => ctx.onCopy(art)} />
    </Box>
  )
}

const safeGraphic = (ctx: RenderCtx, lang: string, source: string): GraphicResult | null => {
  if (ctx.isLinear || !ctx.drawGraphic) return null
  try {
    return ctx.drawGraphic(lang, source, ctx.columns)
  } catch {
    return null
  }
}

const renderGraphic = (result: GraphicResult, node: CodeBlock, ctx: RenderCtx, path: string, key: string): RenderNode | null => {
  const copy = (Button: Elements['Button']) => (
    <Button key={`${key}:source`} dimColor label="⧉ source" onPress={() => ctx.onCopy(node.value)} />
  )
  if (result.kind === 'raster' && ctx.surface === 'terminal') {
    const { Box, Text, Button, Raster } = ctx.el as Extract<Elements, { Raster: unknown }>
    const axis = graphicAxis(result)
    return (
      <Box flexDirection="column">
        <Box flexDirection="row" columnGap={2}>
          {result.title ? <Text bold>{result.title}</Text> : <Text {...mutedProps(ctx)}>{node.lang ?? 'chart'}</Text>}
          {copy(Button)}
        </Box>
        <Raster key={`${ctx.messageId}:raster:${path}`} columns={result.columns} rows={result.rows} cells={result.cells} />
        {axis?.x ? <Text {...mutedProps(ctx)} wrap="truncate-end">{axis.x}</Text> : null}
        {axis?.y ? <Text {...mutedProps(ctx)} wrap="truncate-end">{axis.y}</Text> : null}
        {result.legend.length ? (
          <Box flexDirection="row" columnGap={2} flexWrap="wrap">
            {result.legend.map(entry => (
              <Text>
                <Text {...tint(ctx, entry.color)}>■</Text> {entry.label}
              </Text>
            ))}
          </Box>
        ) : null}
      </Box>
    )
  }
  if (result.kind === 'svg' && ctx.surface !== 'terminal') {
    const { Box, Button, Svg } = ctx.el as Extract<Elements, { Svg: unknown }>
    return (
      <Box flexDirection="column">
        <Svg source={result.source} alt={result.alt} width={result.width} height={result.height} />
        {copy(Button)}
      </Box>
    )
  }
  return null
}

export const renderDiagram = (node: CodeBlock, ctx: RenderCtx, path: string, drawn?: DiagramResult): RenderNode => {
  const { Box, Text, Code } = ctx.el
  const lang = node.lang ?? 'mermaid'
  const key = `${ctx.messageId}:diagram:${path}`
  if (node.isOpen) {
    return (
      <Box flexDirection="column">
        <Text {...mutedProps(ctx)}>drawing…</Text>
        <Code language={lang} source={node.value} />
      </Box>
    )
  }
  const graphic = safeGraphic(ctx, lang, node.value)
  const graphicNode = graphic ? renderGraphic(graphic, node, ctx, path, key) : null
  if (graphicNode) return graphicNode
  const result = drawn ?? safeDraw(ctx, lang, node.value)
  if (!result.ok) {
    return (
      <Box flexDirection="column">
        <Text {...mutedProps(ctx)}>diagram not drawn: {result.reason}</Text>
        <Code language={lang} source={node.value} />
      </Box>
    )
  }
  const grid = result.colors
  return (
    <Box flexDirection="column">
      <Box flexDirection="row" columnGap={2}>
        <Text {...mutedProps(ctx)}>{result.kind}</Text>
        {buttons(ctx, key, node.value, result.lines.join('\n'))}
      </Box>
      <Box flexDirection="column">
        {result.lines.map((line, r) => {
          if (!grid) return <Text wrap="truncate-end">{line}</Text>
          return (
            <Text wrap="truncate-end">
              {colorRuns(line, grid[r], ctx).map(run => (run.color ? <Text {...tint(ctx, run.color)}>{run.t}</Text> : run.t))}
            </Text>
          )
        })}
      </Box>
    </Box>
  )
}
