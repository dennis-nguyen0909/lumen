import type { DiagramResult } from '../contracts'
import { drawGantt } from './gantt'
import { drawGitGraph } from './gitgraph'
import { drawMermaid } from './mermaid'
import { detectKind } from './meta'
import { drawMindmap } from './mindmap'
import { drawPie } from './pie'
import { drawQuick } from './quick'
import { drawTimeline } from './timeline'
import { fail } from './text'

export { bar, brailleLine, hbar, sparkline } from './charts'
export { drawMermaid } from './mermaid'
export { drawGraphic, graphicAxis, isGraphicLang } from './graphic'
export type { GraphicAxis, GraphicPalette, GraphicSurface } from './graphic'

type Drawer = (source: string, columns: number) => DiagramResult

const NATIVE: Record<string, Drawer> = {
  pie: drawPie,
  gantt: drawGantt,
  timeline: drawTimeline,
  mindmap: drawMindmap,
  gitgraph: drawGitGraph,
}

export const drawDiagram = (lang: string, source: string, columns: number): DiagramResult => {
  const l = lang.trim().toLowerCase()
  try {
    if (l === 'chart' || l === 'sparkline') return drawQuick(l, source, columns)
    const kind = l === 'mermaid' ? detectKind(source) : l
    const native = NATIVE[kind]
    if (native) return native(source, columns)
    if (l === 'mermaid') return drawMermaid(source, columns)
    return fail(l, `unsupported diagram language: ${lang}`)
  } catch (e) {
    return fail(l, `could not draw diagram: ${e instanceof Error ? e.message : String(e)}`)
  }
}
