/**
 * Test plugin for @bundsh/forge: asks the engine's forge service what no route or tool of ours shows, and saves hosts
 * as the settings page does. What it saw goes to the file named by `config.output`.
 */
import { writeFileSync } from 'node:fs'

export const name = 'forge-probe'
export const inject = ['forge', 'settings']

export function apply(ctx, { output }) {
  const signal = AbortSignal.timeout(20_000)
  const servedBy = host => ctx.forge.repositoryFromRemote(`https://${host}/team/demo.git`)?.forge ?? null
  const until = async (host, forge) => {
    while (servedBy(host) !== forge) {
      signal.throwIfAborted()
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    return { 'git.example.com': servedBy('git.example.com'), 'gitea.com': servedBy('gitea.com'), 'github.com': servedBy('github.com'), 'gitlab.com': servedBy('gitlab.com') }
  }
  const set = (path, value) => ({ op: 'set', path: [path], value })
  const run = async () => ({
    github: await ctx.forge.readiness({ forge: 'github', host: 'github.com' }, signal),
    gitlab: await ctx.forge.readiness({ forge: 'gitlab', host: 'gitlab.com' }, signal),
    gitea: await ctx.forge.readiness({ forge: 'gitea', host: 'gitea.com' }, signal),
    before: await until('git.example.com', null),
    added: await ctx.settings.mutate('bundsh-forge', [set('gitlabHosts', ['git.example.com'])]).then(() => until('git.example.com', 'gitlab')),
    moved: await ctx.settings.mutate('bundsh-forge', [set('gitlabHosts', []), set('githubHosts', ['git.example.com'])]).then(() => until('git.example.com', 'github')),
    toGitea: await ctx.settings.mutate('bundsh-forge', [set('githubHosts', []), set('giteaHosts', ['git.example.com'])]).then(() => until('git.example.com', 'gitea')),
    back: await ctx.settings.mutate('bundsh-forge', [set('giteaHosts', []), set('githubHosts', ['git.example.com'])]).then(() => until('git.example.com', 'github')),
    removed: await ctx.settings.mutate('bundsh-forge', [set('githubHosts', [])]).then(() => until('git.example.com', null)),
  })
  // The engine offers our settings once every plugin of the profile has started.
  setTimeout(() => {
    void run().catch(error => ({ error: String(error) })).then((seen) => {
      writeFileSync(output, JSON.stringify(seen))
      console.log('forge probe finished')
    })
  }, 500)
}
