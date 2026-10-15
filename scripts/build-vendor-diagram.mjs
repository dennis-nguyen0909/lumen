import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(dirname(dirname(fileURLToPath(import.meta.url))))

const LIB = 'node_modules/beautiful-mermaid/src/ascii'

const sizeSetter = `
export function setChartSize(width: number, height: number): void {
  PLOT_WIDTH = width
  PLOT_HEIGHT = height
}
`

const gapEraser = `
function eraseLabelGaps(target: Canvas, labels: Canvas[]): void {
  for (const label of labels) {
    const rows = label[0]?.length ?? 0
    for (let row = 0; row < rows; row++) {
      let first = -1
      let last = -1
      for (let col = 0; col < label.length; col++) {
        if (label[col]![row] === ' ') continue
        if (first < 0) first = col
        last = col
      }
      for (let col = first + 1; first >= 0 && col < last; col++) {
        const hole = label[col]![row] === ' '
        if (hole && !/^[a-zA-Z0-9]$/.test(target[col]![row]!)) target[col]![row] = ' '
      }
    }
  }
}
`

const edits = {
  [`${LIB}/xychart.ts`]: src => {
    const consts = [...src.matchAll(/^const (PLOT_(?:WIDTH|HEIGHT)) = \d+$/gm)]
    if (consts.length !== 2) throw new Error('xychart.ts: expected PLOT_WIDTH and PLOT_HEIGHT constants')
    return src.replace(/^const (PLOT_(?:WIDTH|HEIGHT)) = (\d+)$/gm, 'let $1 = $2') + sizeSetter
  },
  [`${LIB}/draw.ts`]: src => {
    const merge = /^( *)graph\.canvas = mergeCanvases\(graph\.canvas, zero, useAscii, \.\.\.labelCanvases\)$/m
    if (!merge.test(src)) throw new Error('draw.ts: label canvas merge not found')
    return src.replace(merge, (line, indent) => `${line}\n${indent}eraseLabelGaps(graph.canvas, labelCanvases)`) + gapEraser
  },
}

const patchSources = {
  name: 'patch-sources',
  setup(api) {
    api.onLoad({ filter: /beautiful-mermaid\/src\/ascii\/(xychart|draw)\.ts$/ }, args => {
      const key = Object.keys(edits).find(k => args.path.endsWith(k.slice(k.indexOf('node_modules') + 'node_modules'.length)))
      return { contents: edits[key](readFileSync(args.path, 'utf8')), loader: 'ts' }
    })
  },
}

const result = await build({
  metafile: true,
  stdin: {
    contents: [
      `export { renderMermaidAscii } from './${LIB}/index.ts'`,
      `export { setChartSize } from './${LIB}/xychart.ts'`,
    ].join('\n'),
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2023',
  minifySyntax: true,
  minifyWhitespace: true,
  outfile: 'hooks/vendor/mermaid-text.js',
  legalComments: 'none',
  plugins: [patchSources],
})

const packages = new Set()
for (const file of Object.keys(result.metafile.inputs)) {
  const hit = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(file)
  if (hit) packages.add(hit[1])
}
for (const name of packages) {
  const meta = JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8'))
  if (meta.license !== 'MIT') throw new Error(`refusing to bundle ${name}: license ${meta.license} is not MIT`)
  console.log(`${name} (${meta.license}) bundled`)
}
