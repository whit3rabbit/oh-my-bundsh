import { expect, test } from 'bun:test'
import manifest from '../packages/banner/package.json' with { type: 'json' }
import { bundsh, freshEnv, launch } from './helpers.ts'

const line = `bundsh plugins ${manifest.version}\n`

async function start(env: ReturnType<typeof freshEnv>): Promise<{ stdout: string; stderr: string }> {
  const app = launch({ env })
  await app.until('dsh web:')
  await app.stop()
  return { stdout: app.stdout(), stderr: app.stderr() }
}

test('prints its version once, on stderr, and only while it is on', async () => {
  const env = freshEnv()
  const on = await start(env)
  expect(on.stderr.split(line)).toHaveLength(2)
  expect(on.stdout).not.toContain(line)
  expect((await bundsh(env, 'plugin', 'disable', 'banner')).stdout).toContain('banner is now off')
  expect((await start(env)).stderr).not.toContain(line)
  expect((await bundsh(env, 'plugin', 'enable', 'banner')).stdout).toContain('banner is now on')
  expect((await start(env)).stderr).toContain(line)
}, 60_000)
