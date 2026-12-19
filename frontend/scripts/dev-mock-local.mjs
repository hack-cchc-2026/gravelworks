// npm run dev:mock:local: the in-memory API (dev:mock) plus the sample projects of a
// local pack folder that lives OUTSIDE the repo. The folder comes from GW_LOCAL_PACK
// (shell variable) or from a git-ignored `frontend/.env.local`; its path is never written in the repo.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { loadEnv } from 'vite'

const { GW_LOCAL_PACK: dir } = loadEnv('mock', process.cwd(), '')
if (!dir?.trim()) {
  console.error(
    'GW_LOCAL_PACK is not set. Point it to the local pack folder (the one with manifest.json):\n' +
      '  PowerShell:  $env:GW_LOCAL_PACK = "<folder>"; npm run dev:mock:local\n' +
      '  bash:        GW_LOCAL_PACK="<folder>" npm run dev:mock:local\n' +
      '  or add a line GW_LOCAL_PACK=<folder> to frontend/.env.local (git ignores it).',
  )
  process.exit(1)
}
const folder = path.resolve(dir.trim())
if (!existsSync(path.join(folder, 'manifest.json'))) {
  console.error(`GW_LOCAL_PACK does not contain a manifest.json: ${folder}`)
  process.exit(1)
}

const vite = path.join(path.dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin', 'vite.js')
const child = spawn(process.execPath, [vite, '--mode', 'mock', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, GW_LOCAL_PACK: folder },
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
child.on('exit', (code) => process.exit(code ?? 0))
