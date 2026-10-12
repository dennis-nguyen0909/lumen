import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

run(process.execPath, ['scripts/build-vendor.mjs'])
run(process.execPath, ['scripts/build-vendor-diagram.mjs'])
run('git', ['diff', '--exit-code', '--', 'hooks/vendor'])
console.log('vendor bundles reproducible')
