// Runs inside the engine in the image. Checks what no tool shows, and serves a page for the agent's browser.
import { createRequire } from 'node:module'

export const name = 'docker-probe'
export const inject = ['subprocess']

export function apply(ctx) {
  const site = Bun.serve({ hostname: '127.0.0.1', port: 8099, fetch: () => new Response('<title>Shop</title><p>fresh pears', { headers: { 'content-type': 'text/html' } }) })
  ctx.effect(() => () => { void site.stop(true) })
  const checks = {
    async terminal() {
      const terminal = await ctx.subprocess.spawnTerminal({
        argv: ['/bin/bash', '-c', 'tty'], cwd: '/workspace', rows: 24, cols: 80, terminalType: 'xterm-256color', graceMs: 500,
      })
      let output = ''
      terminal.output.on('data', (data) => { output += data })
      await terminal.done
      if (!output.includes('/dev/pts/')) throw new Error(output)
    },
    async images() {
      const sharp = createRequire(process.execPath)('sharp')
      await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } }).png().toBuffer()
    },
  }
  for (const [check, run] of Object.entries(checks)) {
    run().then(() => { console.log(`PROBE ${check} ok`) }, (error) => { console.log(`PROBE ${check} FAIL ${error}`) })
  }
}
