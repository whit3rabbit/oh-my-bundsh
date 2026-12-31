/**
 * Test plugin for @bundsh/git: asks the engine's forge service what no route or tool of ours shows, and saves hosts
 * as the settings page does. What it saw goes to the file named by `config.output`.
 */
import { writeFileSync } from 'node:fs'

export const name = 'forge-probe'
export const inject = ['settings']

export function apply(ctx, { output }) {
  const signal = AbortSignal.timeout(20_000)
  const set = (path, value) => ({ op: 'set', path: [path], value })
  /** Off, on with a new host, and off and on at once. */
  const again = async () => {
    const wait = async (done) => {
      while (!done()) {
        signal.throwIfAborted()
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      return true
    }
    const forgeOf = host => ctx.get('forge')?.repositoryFromRemote(`https://${host}/team/demo.git`)?.forge
    const off = await ctx.settings.mutate('bundsh-git', [set('forge', false)]).then(() => wait(() => !ctx.get('forge') && !ctx.get('bundshForge') && !ctx.get('bundshForgeEvents')))
    const on = await ctx.settings.mutate('bundsh-git', [set('forge', true), set('gitlabHosts', ['git.example.com'])]).then(() => wait(() => forgeOf('git.example.com') === 'gitlab' && forgeOf('gitea.com') === 'gitea' && ctx.get('bundshForge') && ctx.get('bundshForgeEvents')))
    await ctx.settings.mutate('bundsh-git', [set('forge', false)])
    await ctx.settings.mutate('bundsh-git', [set('forge', true), set('gitlabHosts', [])])
    return { off, on, quick: await wait(() => forgeOf('gitlab.com') === 'gitlab' && forgeOf('gitea.com') === 'gitea' && !forgeOf('git.example.com')) }
  }
  const run = async () => {
    await ctx.settings.mutate('bundsh-git', [set('forge', true)])
    while (!ctx.get('forge')) {
      signal.throwIfAborted()
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    const forge = ctx.get('forge')
    const servedBy = host => forge.repositoryFromRemote(`https://${host}/team/demo.git`)?.forge ?? null
    const until = async (host, kind) => {
      while (servedBy(host) !== kind) {
        signal.throwIfAborted()
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      return { 'git.example.com': servedBy('git.example.com'), 'gitea.com': servedBy('gitea.com'), 'github.com': servedBy('github.com'), 'gitlab.com': servedBy('gitlab.com') }
    }
    return {
      github: await forge.readiness({ forge: 'github', host: 'github.com' }, signal),
      gitlab: await forge.readiness({ forge: 'gitlab', host: 'gitlab.com' }, signal),
      gitea: await forge.readiness({ forge: 'gitea', host: 'gitea.com' }, signal),
      before: await until('git.example.com', null),
      added: await ctx.settings.mutate('bundsh-git', [set('gitlabHosts', ['git.example.com'])]).then(() => until('git.example.com', 'gitlab')),
      moved: await ctx.settings.mutate('bundsh-git', [set('gitlabHosts', []), set('githubHosts', ['git.example.com'])]).then(() => until('git.example.com', 'github')),
      toGitea: await ctx.settings.mutate('bundsh-git', [set('githubHosts', []), set('giteaHosts', ['git.example.com'])]).then(() => until('git.example.com', 'gitea')),
      back: await ctx.settings.mutate('bundsh-git', [set('giteaHosts', []), set('githubHosts', ['git.example.com'])]).then(() => until('git.example.com', 'github')),
      removed: await ctx.settings.mutate('bundsh-git', [set('githubHosts', [])]).then(() => until('git.example.com', null)),
      ...await again(),
    }
  }
  // The engine offers our settings once every plugin of the profile has started.
  setTimeout(() => {
    void run().catch(error => ({ error: String(error) })).then((seen) => {
      writeFileSync(output, JSON.stringify(seen))
      console.log('forge probe finished')
    })
  }, 500)
}
