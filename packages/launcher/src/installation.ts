/** How this bundsh was installed, and so which command updates or removes it. bundsh runs neither. */

/** Homebrew installs all of it inside a Mac app (scripts/pack-cask.ts). */
const isCask = (from: string): boolean => from.includes('.app/Contents/Resources/')

export function removeCommand(from = import.meta.dir): string {
  return isCask(from) ? 'brew uninstall --cask bundsh' : 'npm uninstall -g bundsh'
}

/** @param packaged - whether the engine came with bundsh, as it does from npm and Homebrew. */
export function updateCommand(packaged: boolean, from = import.meta.dir): string {
  // The app is not signed by a registered developer, so macOS blocks each new copy.
  if (isCask(from)) return 'brew upgrade --cask whit3rabbit/tap/bundsh\nThen remove the quarantine again, as after the installation: https://github.com/whit3rabbit/oh-my-bundsh#homebrew-on-a-mac'
  if (packaged) return 'npm install -g bundsh@latest'
  // Where docker/Dockerfile puts it.
  if (from.startsWith('/opt/bundsh/')) return 'docker pull followthewhit3rabbit/bundsh\nThen start a new container. Run both outside of this one'
  return 'git pull && bun install\nThen get its engine in the same way as before. Built: git submodule update --init --depth 1 && bun run engine:build\nDownloaded: ./packages/launcher/src/cli.ts setup'
}
