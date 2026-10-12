import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const hooks = join(root, 'hooks')

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = join(dir, e.name)
    if (e.isDirectory()) return e.name === 'vendor' ? [] : files(full)
    return /\.tsx?$/.test(e.name) ? [full] : []
  })

const bad = []
for (const file of files(hooks)) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (/^\s*\/\//.test(line) || /^\s*\/\*/.test(line) || /^\s*\*\//.test(line)) bad.push(`${relative(root, file)}:${i + 1}: ${line.trim()}`)
    })
}

if (bad.length > 0) {
  console.error(`comment lines found in hooks/ (${bad.length}):\n${bad.join('\n')}`)
  process.exit(1)
}
console.log('no comment lines in hooks/')
