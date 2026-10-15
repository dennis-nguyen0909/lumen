import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'claude-dev/reference/claude-code.d.ts')
const target = join(root, '.claude-plugin/types/claude-code/index.d.ts')

if (!existsSync(target)) {
  if (!existsSync(source)) {
    console.log('typecheck skipped: no Claude Code mod types. Run `claude --plugin-dir .` once to generate .claude-plugin/types, or place the reference d.ts at claude-dev/reference/claude-code.d.ts.')
    process.exit(0)
  }
  mkdirSync(dirname(target), { recursive: true })
  copyFileSync(source, target)
}

const tsc = join(root, 'node_modules/typescript/bin/tsc')
const run = spawnSync(process.execPath, [tsc, '-p', root], { stdio: 'inherit' })
process.exit(run.status ?? 1)
