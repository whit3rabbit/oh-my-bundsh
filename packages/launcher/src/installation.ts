/** How this bundsh was installed, and so which command updates or removes it. bundsh runs neither. */

import { t } from './locale.ts'

/** Homebrew installs all of it inside a Mac app (scripts/pack-cask.ts). */
const isCask = (from: string): boolean => from.includes('.app/Contents/Resources/')

export function removeCommand(from = import.meta.dir): string {
  return isCask(from) ? 'brew uninstall --cask bundsh' : 'npm uninstall -g bundsh'
}

/** @param packaged - whether the engine came with bundsh, as it does from npm and Homebrew. */
export function updateCommand(packaged: boolean, from = import.meta.dir): string {
  // The app is not signed by a registered developer, so macOS blocks each new copy.
  if (isCask(from)) return t('brew upgrade --cask whit3rabbit/tap/bundsh\nThen remove the quarantine again, as after the installation: https://github.com/whit3rabbit/oh-my-bundsh#homebrew-on-a-mac', {
    zh: 'brew upgrade --cask whit3rabbit/tap/bundsh\n然后像安装后那样再次移除隔离标记：https://github.com/whit3rabbit/oh-my-bundsh#homebrew-on-a-mac',
    ja: 'brew upgrade --cask whit3rabbit/tap/bundsh\nその後、インストール後と同じように隔離属性をもう一度外してください：https://github.com/whit3rabbit/oh-my-bundsh#homebrew-on-a-mac',
    es: 'brew upgrade --cask whit3rabbit/tap/bundsh\nLuego quita de nuevo la cuarentena, como tras la instalación: https://github.com/whit3rabbit/oh-my-bundsh#homebrew-on-a-mac',
    fr: 'brew upgrade --cask whit3rabbit/tap/bundsh\nRetirez ensuite à nouveau la quarantaine, comme après l’installation : https://github.com/whit3rabbit/oh-my-bundsh#homebrew-on-a-mac',
    de: 'brew upgrade --cask whit3rabbit/tap/bundsh\nEntferne danach wieder die Quarantäne, wie nach der Installation: https://github.com/whit3rabbit/oh-my-bundsh#homebrew-on-a-mac',
    ru: 'brew upgrade --cask whit3rabbit/tap/bundsh\nЗатем снова снимите карантин, как после установки: https://github.com/whit3rabbit/oh-my-bundsh#homebrew-on-a-mac',
    pt: 'brew upgrade --cask whit3rabbit/tap/bundsh\nDepois remova a quarentena de novo, como após a instalação: https://github.com/whit3rabbit/oh-my-bundsh#homebrew-on-a-mac',
  })
  if (packaged) return 'npm install -g bundsh@latest'
  // Where docker/Dockerfile puts it.
  if (from.startsWith('/opt/bundsh/')) return t('docker pull followthewhit3rabbit/bundsh\nThen start a new container. Run both outside of this one', {
    zh: 'docker pull followthewhit3rabbit/bundsh\n然后启动一个新容器。两步都要在这个容器之外进行',
    ja: 'docker pull followthewhit3rabbit/bundsh\nその後、新しいコンテナーを起動してください。どちらもこのコンテナーの外で行います',
    es: 'docker pull followthewhit3rabbit/bundsh\nLuego inicia un contenedor nuevo. Haz ambas cosas fuera de este',
    fr: 'docker pull followthewhit3rabbit/bundsh\nLancez ensuite un nouveau conteneur. Faites les deux en dehors de celui-ci',
    de: 'docker pull followthewhit3rabbit/bundsh\nStarte danach einen neuen Container. Führe beides außerhalb von diesem aus',
    ru: 'docker pull followthewhit3rabbit/bundsh\nЗатем запустите новый контейнер. И то и другое делайте вне этого контейнера',
    pt: 'docker pull followthewhit3rabbit/bundsh\nDepois inicie um novo contêiner. Faça as duas coisas fora deste',
  })
  return t('git pull && bun install\nThen get its engine in the same way as before. Built: git submodule update --init --depth 1 && bun run engine:build\nDownloaded: ./packages/launcher/src/cli.ts setup', {
    zh: 'git pull && bun install\n然后用和之前相同的方式获取引擎。自行构建：git submodule update --init --depth 1 && bun run engine:build\n下载：./packages/launcher/src/cli.ts setup',
    ja: 'git pull && bun install\nその後、以前と同じ方法でエンジンを用意してください。ビルドした場合：git submodule update --init --depth 1 && bun run engine:build\nダウンロードした場合：./packages/launcher/src/cli.ts setup',
    es: 'git pull && bun install\nLuego consigue su motor igual que antes. Compilado: git submodule update --init --depth 1 && bun run engine:build\nDescargado: ./packages/launcher/src/cli.ts setup',
    fr: 'git pull && bun install\nRécupérez ensuite son moteur comme auparavant. Compilé : git submodule update --init --depth 1 && bun run engine:build\nTéléchargé : ./packages/launcher/src/cli.ts setup',
    de: 'git pull && bun install\nHole danach die Engine auf demselben Weg wie vorher. Selbst gebaut: git submodule update --init --depth 1 && bun run engine:build\nHeruntergeladen: ./packages/launcher/src/cli.ts setup',
    ru: 'git pull && bun install\nЗатем получите движок тем же способом, что и раньше. Собран: git submodule update --init --depth 1 && bun run engine:build\nЗагружен: ./packages/launcher/src/cli.ts setup',
    pt: 'git pull && bun install\nDepois obtenha o motor da mesma forma que antes. Compilado: git submodule update --init --depth 1 && bun run engine:build\nBaixado: ./packages/launcher/src/cli.ts setup',
  })
}
