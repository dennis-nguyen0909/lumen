import { build } from 'esbuild'
import { statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const entries = [
  {
    name: 'mdast',
    out: 'hooks/vendor/mdast.js',
    contents: `
import { fromMarkdown as base } from 'mdast-util-from-markdown'
import { gfm } from 'micromark-extension-gfm'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { math } from 'micromark-extension-math'
import { mathFromMarkdown } from 'mdast-util-math'

const options = {
  extensions: [gfm(), math()],
  mdastExtensions: [gfmFromMarkdown(), mathFromMarkdown()],
}

export function fromMarkdown(source) {
  return base(source, options)
}
`,
  },
]

for (const entry of entries) {
  await build({
    stdin: { contents: entry.contents, resolveDir: root, sourcefile: `${entry.name}.entry.js`, loader: 'js' },
    outfile: join(root, entry.out),
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    mainFields: ['module', 'main'],
    conditions: ['import', 'module'],
    minify: true,
    legalComments: 'none',
    charset: 'utf8',
    logLevel: 'warning',
  })
  console.log(`${entry.out} ${statSync(join(root, entry.out)).size} bytes`)
}
