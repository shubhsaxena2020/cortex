// Runs scripts/seed-10k-vault.mjs for real against a temporary database that
// db.ts has just created. better-sqlite3 is built for Electron's ABI, so both
// steps run under Electron-as-Node (same as `npm run seed-10k`).

import { describe, it, expect, afterAll } from 'vitest'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { build } from 'esbuild'

const electron = createRequire(import.meta.url)('electron') as string
const root = resolve(__dirname, '../..')
const dir = mkdtempSync(join(tmpdir(), 'cortex-seed-'))
const dbPath = join(dir, 'memories.db')

async function node(args: string[], env: Record<string, string> = {}): Promise<string> {
  const { stdout, stderr } = await promisify(execFile)(electron, args, {
    cwd: root,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_PATH: join(root, 'node_modules'),
      // Never the real vault: the script's default path is under APPDATA.
      APPDATA: dir,
      CORTEX_DB: dbPath,
      ...env,
    },
  })
  return stdout + stderr
}

const seed = (args: string[], env?: Record<string, string>): Promise<string> =>
  node([join(root, 'scripts/seed-10k-vault.mjs'), ...args], env)

describe('seed-10k-vault on the current schema', () => {
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('seeds, re-runs without duplicates, embeds and clears', async () => {
    const stub = (contents: string) => ({ contents, loader: 'js' as const })
    const bundle = join(dir, 'db.cjs')
    await build({
      entryPoints: [join(root, 'src/main/db.ts')],
      outfile: bundle,
      bundle: true,
      platform: 'node',
      format: 'cjs',
      external: ['better-sqlite3', 'sqlite-vec'],
      plugins: [{
        name: 'stub-electron',
        setup(b) {
          b.onResolve({ filter: /^electron(-log.*)?$/ }, a => ({ path: a.path, namespace: 'stub' }))
          b.onLoad({ filter: /^electron$/, namespace: 'stub' }, () => stub('export const app = {}'))
          b.onLoad({ filter: /^electron-log/, namespace: 'stub' }, () => stub('export default { info() {}, warn() {}, error() {} }'))
        },
      }],
    })
    const script = join(dir, 'run.cjs')
    writeFileSync(script, `
      const db = require('./db.cjs')
      const Database = require('better-sqlite3')
      const [mode] = process.argv.slice(2)
      if (mode === 'init') {
        db.initDb(process.env.CORTEX_DB).then(() => db.__resetDbForTest())
      } else {
        const d = new Database(process.env.CORTEX_DB)
        require('sqlite-vec').load(d)
        const n = t => d.prepare('SELECT COUNT(*) AS n FROM ' + t).get().n
        console.log(JSON.stringify({ memories: n('memories'), fts: n('memories_fts'), vectors: n('memory_vectors') }))
      }
    `)
    const counts = async () => JSON.parse(await node([script, 'count']))

    await node([script, 'init'])
    expect(await seed(['--count=20'])).toContain('inserted=20 skipped=0')
    expect(await seed(['--count=20'])).toContain('inserted=0 skipped=20')
    expect(await counts()).toEqual({ memories: 20, fts: 20, vectors: 0 })

    // Stand-in for Ollama so --embed runs without one.
    const ollama = createServer((req, res) => {
      let body = ''
      req.on('data', c => { body += c })
      req.on('end', () => {
        const input: string[] = body ? JSON.parse(body).input : []
        res.end(JSON.stringify({ embeddings: input.map(() => new Array(384).fill(0.1)) }))
      })
    })
    await new Promise<void>(ok => ollama.listen(0, '127.0.0.1', ok))
    try {
      const { port } = ollama.address() as { port: number }
      await seed(['--count=20', '--embed'], { OLLAMA_URL: `http://127.0.0.1:${port}` })
    } finally {
      ollama.close()
    }
    expect(await counts()).toEqual({ memories: 20, fts: 20, vectors: 20 })

    expect(await seed(['--clear'])).toContain('cleared 20 memories + 20 vectors')
    expect(await counts()).toEqual({ memories: 0, fts: 0, vectors: 0 })
  }, 60_000)
})
