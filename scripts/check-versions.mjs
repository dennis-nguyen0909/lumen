import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'))

const plugin = read('.claude-plugin/plugin.json')
const market = read('.claude-plugin/marketplace.json')
const entry = (market.plugins ?? []).find((p) => p.name === plugin.name)

if (!entry) {
  console.error(`marketplace.json has no plugin named ${plugin.name}`)
  process.exit(1)
}
if (entry.version !== plugin.version) {
  console.error(`version mismatch: plugin.json ${plugin.version} vs marketplace.json ${entry.version}`)
  process.exit(1)
}
console.log(`versions match: ${plugin.version}`)
