/**
 * Make the npm packages: `bundsh`, which holds the launcher and every plugin, one with the speech models, and for each
 * platform one with the engine and one with the desktop window, where there is one.
 *
 * Usage: `bun scripts/pack-npm.ts [platform...]`, for example `bun scripts/pack-npm.ts darwin-arm64`. Without a platform
 * it packs those of all. The files are written to `dist/npm`, with `packages.json`, which lists them in the order
 * in which they must be published.
 */
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { type Asset, download, releaseUrl, writeAnchor } from '../packages/launcher/src/engine.ts'
import upstream from '../packages/launcher/upstream.json' with { type: 'json' }
import { MODELS, SOURCE } from '../packages/speech/src/models.generated.ts'
import { INCLUDED, speechModels } from './speech-models.ts'

type Dependencies = Record<string, string>
interface Manifest {
  name: string; version: string; repository: { type: string; url: string; directory: string }
  files: string[]; exports?: Record<string, string>; dependencies?: Dependencies; optionalDependencies?: Dependencies; bundleDependencies?: string[]
}

const root = resolve(import.meta.dir, '..')
const out = join(root, 'dist/npm')
const stage = join(out, 'stage')
const downloads = join(root, 'dist/npm-downloads')
type Platform = keyof typeof upstream.platforms
const platforms = Object.keys(upstream.platforms) as Platform[]
const windowOf = (platform: Platform): Asset | undefined => (upstream.platforms[platform] as Asset & { desktop?: Asset }).desktop
const readJson = (file: string): Manifest => JSON.parse(readFileSync(file, 'utf8')) as Manifest
const writeJson = (file: string, value: object): void => { writeFileSync(file, `${JSON.stringify(value, undefined, 2)}\n`) }
const launcher = readJson(join(root, 'packages/launcher/package.json'))

/** The engine's own version, so that a new bundsh with the same engine needs no new upload of it. */
export function engineVersion(tag: string): string {
  const version = /^v(\d+\.\d+\.\d+-.+)-privacy$/u.exec(tag)?.[1]
  if (!version) throw new Error(`${tag} is not a privacy release`)
  return version
}

/**
 * Made from the files, so that the same ones are not uploaded, or downloaded by every user, with each new bundsh. The
 * `m` is there because npm refuses a part of a version that is a number with a zero in front.
 */
export const modelsVersion = `1.0.0-m${INCLUDED.map(id => MODELS[id]!.sha256.slice(0, 8)).join('')}`

function run(command: string[], cwd = root): string {
  const { exitCode, stdout, stderr } = Bun.spawnSync(command, { cwd, stdout: 'pipe', stderr: 'pipe' })
  if (exitCode !== 0) throw new Error(`${command.join(' ')} exited with ${exitCode}\n${stderr.toString()}`)
  return stdout.toString()
}

/** Pack directories with npm, which decides what belongs in a package. Returns the file of each, in the same order. */
function pack(directories: string[], to: string): string[] {
  mkdirSync(to, { recursive: true })
  const packed = JSON.parse(run(['npm', 'pack', '--json', '--ignore-scripts', '--pack-destination', to, ...directories])) as { filename: string }[]
  // Some npm versions print `@scope/name-1.0.0.tgz` for the file `scope-name-1.0.0.tgz`.
  return packed.map(({ filename }) => join(to, filename.replace(/^@/u, '').replace('/', '-')))
}

function unpack(file: string, to: string): void {
  mkdirSync(to, { recursive: true })
  run(['tar', '-xzf', file, '-C', to, '--strip-components=1'])
}

/**
 * Copy a third-party program that `bun install` checked against bun.lock. Its own optional dependencies are left out:
 * pyright's is fsevents, which it only needs to watch files, and which npm compiles, or fails to, on every Mac.
 */
function copyProgram(name: string, from: string, modules: string): string {
  const target = join(modules, name)
  cpSync(dirname(Bun.resolveSync(`${name}/package.json`, from)), target, { recursive: true, dereference: true, filter: path => !path.endsWith('node_modules') })
  const manifest = readJson(join(target, 'package.json'))
  if (Object.keys(manifest.dependencies ?? {}).length > 0) throw new Error(`${name} has dependencies, which must be bundled too`)
  delete manifest.optionalDependencies
  writeJson(join(target, 'package.json'), manifest)
  return manifest.version
}

function packBundsh(): string {
  const dir = join(stage, 'bundsh')
  const bundle = readJson(join(root, 'packages/bundle/package.json'))
  const plugins = Object.keys(bundle.dependencies ?? {})
  const names = ['@bundsh/bundle', ...plugins]
  const sources = names.map(name => join(root, 'packages', name.slice('@bundsh/'.length)))
  const [own, ...files] = pack([join(root, 'packages/launcher'), ...sources], join(stage, 'parts')) as [string, ...string[]]
  unpack(own, dir)

  const programs: Dependencies = {}
  const optionalDependencies: Dependencies = {}
  for (const [index, name] of names.entries()) {
    const target = join(dir, 'node_modules', name)
    unpack(files[index] as string, target)
    const manifest = readJson(join(target, 'package.json'))
    manifest.version = launcher.version
    if (name === bundle.name) {
      // The launcher reads this list to link the plugins into the profile.
      manifest.dependencies = Object.fromEntries(plugins.map(plugin => [plugin, launcher.version]))
    } else {
      // npm does not install what a bundled package depends on. The builds for each platform become optional dependencies
      // of bundsh itself, and everything else is bundled as well.
      for (const program of Object.keys(manifest.dependencies ?? {})) programs[program] = copyProgram(program, sources[index] as string, join(dir, 'node_modules'))
      Object.assign(optionalDependencies, manifest.optionalDependencies)
      delete manifest.dependencies
      delete manifest.optionalDependencies
    }
    // The engine links this file into the package at startup. It cannot in an installation that belongs to root, or on
    // Windows without developer mode, and then drops the plugin's part in the browser without a message.
    const client = manifest.exports?.['./client']
    if (client && !existsSync(join(target, 'client.js'))) {
      copyFileSync(join(target, client), join(target, 'client.js'))
      manifest.files.push('client.js')
    }
    writeJson(join(target, 'package.json'), manifest)
  }
  writeJson(join(dir, 'package.json'), {
    ...launcher,
    // Without the directory, npm resolves the README's links from the top of the repository.
    repository: { type: launcher.repository.type, url: launcher.repository.url },
    dependencies: { ...Object.fromEntries(names.map(name => [name, launcher.version])), ...programs },
    optionalDependencies: {
      ...Object.fromEntries(platforms.map(platform => [`@bundsh/engine-${platform}`, engineVersion(upstream.tag)])),
      ...Object.fromEntries(platforms.filter(windowOf).map(platform => [`@bundsh/desktop-${platform}`, launcher.version])),
      '@bundsh/speech-models': modelsVersion,
      ...optionalDependencies,
    },
    bundleDependencies: [...names, ...Object.keys(programs)],
  })
  copyFileSync(join(root, 'README.md'), join(dir, 'README.md'))
  const [file] = pack([dir], out) as [string]
  const packed = contents(file)
  const missing = [...listFiles(dir).keys()].filter(name => !packed.has(name))
  if (missing.length > 0) throw new Error(`npm left files out of bundsh: ${missing.join(', ')}`)
  return file
}

/** Files below a directory, with whether each is executable. */
function listFiles(dir: string): Map<string, boolean> {
  const files = new Map<string, boolean>()
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name)
    if (entry.isSymbolicLink()) throw new Error(`npm drops links: ${path}`)
    if (entry.isFile()) files.set(relative(dir, path).replaceAll('\\', '/'), (statSync(path).mode & 0o100) !== 0)
  }
  return files
}

/** The same for a packed file, read back from it. */
function contents(file: string): Map<string, boolean> {
  const check = join(stage, 'check')
  rmSync(check, { recursive: true, force: true })
  unpack(file, check)
  return listFiles(check)
}

/**
 * npm leaves links out when it installs a package. The engine's are second names for a package's files, made because a
 * compiled program finds a module only by its file name. A small module that loads the same file does that too.
 */
export function replaceLinks(modules: string): void {
  for (const entry of readdirSync(modules, { recursive: true, withFileTypes: true })) {
    if (!entry.isSymbolicLink()) continue
    const link = join(entry.parentPath, entry.name)
    const target = readlinkSync(link).replaceAll('\\', '/')
    rmSync(link)
    // Nothing imports libvips by this name: sharp loads the library itself, from `lib`.
    if (/\/sharp-libvips-[^/]+\/binary\.js$/u.test(link.replaceAll('\\', '/'))) continue
    if (!/\.(?:js|cjs|json)$/u.test(target)) throw new Error(`Cannot replace the link ${link} -> ${target}`)
    // `require` also tries a name with `.js` added, so `sharp.node` finds `sharp.node.js`.
    writeFileSync(link.endsWith('.js') ? link : `${link}.js`, `module.exports = require(${JSON.stringify(`./${target}`)})\n`)
  }
}

/** The page of an engine package on npm. People find it by search, so it must send them to the package to install. */
export function engineReadme(platform: Platform): string {
  const { asset, sha256 } = upstream.platforms[platform]
  const system = {
    'darwin-arm64': 'macOS on Apple silicon',
    'darwin-x64': 'macOS on Intel',
    'linux-arm64': 'Linux on ARM, with glibc',
    'linux-x64': 'Linux on x64, with glibc',
    'win32-x64': 'Windows on x64',
  }[platform]
  return `# @bundsh/engine-${platform}

The engine of [bundsh](https://www.npmjs.com/package/bundsh), a private-by-default coding agent with a Web UI, for ${system}.

**Do not install this package.** It has no command of its own. Install \`bundsh\`, and npm picks the engine for your system:

\`\`\`sh
npm install -g bundsh
bundsh
\`\`\`

The [main README](https://github.com/whit3rabbit/oh-my-bundsh#install) has the supported systems, updates and help when it does not start.

## Contents

The files of \`${asset}\` from [${upstream.repository} ${upstream.tag}](https://github.com/${upstream.repository}/releases/tag/${upstream.tag}), SHA-256:

\`\`\`text
${sha256}
\`\`\`

Links in the archive are replaced by small files, because npm drops links. The version is the engine's, not that of \`bundsh\`.

## License

MIT. Third-party parts are listed in \`THIRD_PARTY_NOTICES.md\`.
`
}

/** Download a file of the engine's release, unless it is here already. */
async function fetchAsset({ asset, sha256 }: Asset): Promise<string> {
  mkdirSync(downloads, { recursive: true })
  const archive = join(downloads, `${upstream.tag}-${asset}`)
  if (!existsSync(archive) || createHash('sha256').update(readFileSync(archive)).digest('hex') !== sha256) {
    await download(`${releaseUrl}/${asset}`, sha256, archive, {})
  }
  return archive
}

/** What the packages for one platform have in common. */
function platformManifest(platform: Platform): object {
  const [os, cpu] = platform.split('-') as [string, string]
  return {
    license: 'MIT',
    // npm refuses a trusted publisher whose repository differs from this one.
    repository: { type: launcher.repository.type, url: launcher.repository.url },
    publishConfig: { access: 'public' },
    os: [os],
    cpu: [cpu],
    ...os === 'linux' ? { libc: ['glibc'] } : {},
    // Yarn would otherwise keep it in a zip file, from which nothing can start.
    preferUnplugged: true,
  }
}

/** Pack a directory and check that nothing was lost on the way. */
function packExactly(dir: string): string {
  const [file] = pack([dir], out) as [string]
  const [expected, packed] = [listFiles(dir), contents(file)]
  const wrong = [...new Set([...expected.keys(), ...packed.keys()])].filter(name => expected.get(name) !== packed.get(name))
  if (wrong.length > 0) throw new Error(`${file} differs from what was packed: ${wrong.join(', ')}`)
  return file
}

async function packEngine(platform: Platform): Promise<string> {
  const { asset, sha256 } = upstream.platforms[platform]
  const archive = await fetchAsset({ asset, sha256 })
  const dir = join(stage, platform)
  const engine = join(dir, 'engine')
  mkdirSync(engine, { recursive: true })
  run(['tar', '-xzf', archive, '-C', engine])
  replaceLinks(join(engine, 'node_modules'))
  writeAnchor(engine)
  const exe = platform.startsWith('win32') ? '.exe' : ''
  for (const name of ['dsh', 'rg']) chmodSync(join(engine, `${name}${exe}`), 0o755)
  for (const name of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) copyFileSync(join(root, 'upstream/dsh-bun', name), join(dir, name))
  writeFileSync(join(dir, 'README.md'), engineReadme(platform))
  writeJson(join(dir, 'package.json'), {
    name: `@bundsh/engine-${platform}`,
    version: engineVersion(upstream.tag),
    description: `The engine of bundsh for ${platform}`,
    ...platformManifest(platform),
    files: ['engine', 'THIRD_PARTY_NOTICES.md'],
  })
  return packExactly(dir)
}

/** What macOS shows when it asks for the microphone, which the speech plugin uses. Without one, it ends the app instead. */
export const MICROPHONE: Readonly<Record<string, string>> = {
  'en': 'To record what you say after you click the microphone. It is turned into text on this Mac.',
  'zh-Hans': '用于录制你点击麦克风按钮后所说的话。语音会在这台 Mac 上转成文字。',
  'ja': 'マイクをクリックした後に話した内容を録音するために使用します。音声はこの Mac 上でテキストに変換されます。',
  'es': 'Para grabar lo que dices después de hacer clic en el micrófono. Se convierte en texto en este Mac.',
  'fr': 'Pour enregistrer ce que vous dites après avoir cliqué sur le microphone. La conversion en texte se fait sur ce Mac.',
  'de': 'Um aufzunehmen, was Sie nach dem Klick auf das Mikrofon sagen. Es wird auf diesem Mac in Text umgewandelt.',
  'ru': 'Чтобы записывать то, что вы говорите после нажатия на микрофон. Речь преобразуется в текст на этом Mac.',
  'pt': 'Para gravar o que você diz depois de clicar no microfone. A fala é convertida em texto neste Mac.',
}

/**
 * Lay out the window's package around its executable. On a Mac it is an app of our own, for the name and the icon. The
 * app has no signature of its own, only the executable has one: npm does not mark files as downloaded, so macOS does not ask.
 */
export function layOutWindow(dir: string, platform: string, executable: string, version: string): void {
  const icons = join(root, 'assets/desktop')
  const place = (from: string, to: string, mode: number): void => {
    mkdirSync(dirname(join(dir, to)), { recursive: true })
    copyFileSync(from, join(dir, to))
    chmodSync(join(dir, to), mode)
  }
  if (platform.startsWith('darwin')) {
    const contents = 'Oh My BunDSH.app/Contents'
    place(executable, `${contents}/MacOS/dsh-desktop`, 0o755)
    place(join(icons, 'icon.icns'), `${contents}/Resources/icon.icns`, 0o644)
    const info = {
      CFBundleIdentifier: 'io.github.whit3rabbit.bundsh', CFBundleName: 'Oh My BunDSH', CFBundleDisplayName: 'Oh My BunDSH',
      CFBundleExecutable: 'dsh-desktop', CFBundleIconFile: 'icon', CFBundlePackageType: 'APPL', CFBundleInfoDictionaryVersion: '6.0',
      CFBundleShortVersionString: version, CFBundleVersion: version, LSApplicationCategoryType: 'public.app-category.developer-tools',
      CFBundleDevelopmentRegion: 'en', NSMicrophoneUsageDescription: MICROPHONE.en!,
    }
    const keys = Object.entries(info).map(([key, value]) => `  <key>${key}</key><string>${value}</string>\n`).join('')
    writeFileSync(join(dir, contents, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>\n${keys}  <key>NSHighResolutionCapable</key><true/>\n</dict></plist>\n`)
    for (const [language, text] of Object.entries(MICROPHONE)) {
      mkdirSync(join(dir, contents, `Resources/${language}.lproj`))
      writeFileSync(join(dir, contents, `Resources/${language}.lproj/InfoPlist.strings`), `NSMicrophoneUsageDescription = ${JSON.stringify(text)};\n`)
    }
  } else if (platform.startsWith('win32')) {
    place(executable, 'dsh-desktop.exe', 0o755)
    place(join(icons, 'icon.ico'), 'icon.ico', 0o644)
  } else {
    place(executable, 'dsh-desktop', 0o755)
    place(join(icons, 'icon.png'), 'icon.png', 0o644)
  }
}

async function packWindow(platform: Platform, desktop: Asset): Promise<string> {
  const executable = await fetchAsset(desktop)
  const dir = join(stage, `desktop-${platform}`)
  layOutWindow(dir, platform, executable, launcher.version)
  const files = readdirSync(dir)
  copyFileSync(join(root, 'upstream/dsh-bun/LICENSE'), join(dir, 'LICENSE'))
  writeFileSync(join(dir, 'README.md'), `# @bundsh/desktop-${platform}\n\nThe window that \`bundsh desktop\` opens on ${platform}. **Do not install this package.** Install [bundsh](https://www.npmjs.com/package/bundsh), and npm picks the window for your system:\n\n\`\`\`sh\nnpm install -g bundsh\nbundsh desktop\n\`\`\`\n\nThe executable is \`${desktop.asset}\` from [${upstream.repository} ${upstream.tag}](https://github.com/${upstream.repository}/releases/tag/${upstream.tag}), SHA-256 \`${desktop.sha256}\`.\n`)
  writeJson(join(dir, 'package.json'), {
    name: `@bundsh/desktop-${platform}`,
    // Not the engine's version: the app around the executable can change while the engine does not.
    version: launcher.version,
    description: `The desktop window of bundsh for ${platform}`,
    ...platformManifest(platform),
    files,
  })
  return packExactly(dir)
}

/** Two languages of the speech plugin. Apart from `bundsh`, because they are larger than everything else in it. */
async function packModels(): Promise<string> {
  const dir = join(stage, 'speech-models')
  mkdirSync(dir, { recursive: true })
  const files = await speechModels()
  for (const file of files) copyFileSync(file, join(dir, basename(file)))
  copyFileSync(join(root, 'packages/speech/licenses/tinyasr.txt'), join(dir, 'LICENSE'))
  writeFileSync(join(dir, 'THIRD-PARTY-NOTICES.md'), '# Third-party notices\n\nThe models are from [tinyasr](https://github.com/dkaraush/tinyasr), under the [Apache License 2.0](LICENSE). As tinyasr says, they were trained on [YODAS v3](https://huggingface.co/datasets/espnet/yodas3), which is under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).\n')
  const rows = INCLUDED.map(id => `| \`${id}.tzf.gz\` | ${Object.keys(MODELS[id]!.languages).join(', ')} | \`${MODELS[id]!.sha256}\` |\n`).join('')
  writeFileSync(join(dir, 'README.md'), `# @bundsh/speech-models\n\nThe speech recognition of bundsh for English, Russian, Ukrainian and Chinese. **Do not install this package.** Install [bundsh](https://www.npmjs.com/package/bundsh), which brings it along:\n\n\`\`\`sh\nnpm install -g bundsh\n\`\`\`\n\nThe files are unchanged from [TinyASR](${SOURCE.replace('/resolve/', '/tree/')}):\n\n| File | Languages | SHA-256 |\n| --- | --- | --- |\n${rows}`)
  writeJson(join(dir, 'package.json'), {
    name: '@bundsh/speech-models',
    version: modelsVersion,
    description: 'The speech models that come with bundsh',
    license: 'Apache-2.0',
    repository: { type: launcher.repository.type, url: launcher.repository.url },
    publishConfig: { access: 'public' },
    files: [...files.map(file => basename(file)), 'THIRD-PARTY-NOTICES.md'],
  })
  return packExactly(dir)
}

if (import.meta.main) {
  const wanted = process.argv.slice(2)
  const unknown = wanted.filter(name => !(platforms as string[]).includes(name))
  if (unknown.length > 0) throw new Error(`usage: bun scripts/pack-npm.ts [${platforms.join('|')}]...`)
  rmSync(out, { recursive: true, force: true })
  mkdirSync(stage, { recursive: true })
  const files: string[] = []
  for (const platform of platforms) {
    if (wanted.length > 0 && !wanted.includes(platform)) continue
    files.push(await packEngine(platform))
    const desktop = windowOf(platform)
    if (desktop) files.push(await packWindow(platform, desktop))
  }
  files.push(await packModels())
  // Last, because it needs the others: a user who installs it a moment earlier would get none.
  files.push(packBundsh())
  rmSync(stage, { recursive: true, force: true })
  const packages = files.map((path) => {
    const { name, version } = JSON.parse(run(['tar', '-xzOf', path, 'package/package.json'])) as Manifest
    return { name, version, file: relative(dirname(path), path), megabytes: Math.round(statSync(path).size / 1e5) / 10 }
  })
  writeJson(join(out, 'packages.json'), packages)
  console.table(packages)
}
