/** Skill discovery, validation, shadowing, creation, import, detail, and trash operations. */
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { isSkillName } from '@deepseek-ai/dsh-skill'
import { isWithin, safeRealpath, staysInside } from './paths.ts'
import { offSources, type ManagerStore } from './store.ts'
import { estimateTokens, truncateCatalogDescription } from './token-count.ts'
import type {
  CreateSkillRequest,
  ImportRequest,
  ManagerStateView,
  MarketplaceBridge,
  RootInfo,
  SkillDetail,
  SkillItem,
  SkillKind,
  SkillProvenance,
  SkillScope,
  SummaryStats,
  TrashItem,
  WorkspaceInfo,
} from './types.ts'
import { type ArchiveFile, readZip, readZipAsync, validateArchivePath } from './zip.ts'

export interface RootSpec {
  key: string
  label: string
  path: string
  scope: SkillScope
  rank: number
  writable: boolean
  external: boolean
  /** The workspace of a project root. A repository can hold links, so writes and reads check that they stay in here. */
  boundary?: string
}

const SKIP_DIRS = new Set(['.git', 'node_modules', '.DS_Store'])
const MAX_EXTERNAL_DEPTH = 3
const MAX_LISTED_FILES = 200
const MAX_LISTED_ENTRIES = 5000
const MAX_IMPORT_FILES = 1000
const MAX_IMPORT_TOTAL_BYTES = 64 * 1024 * 1024
const MAX_SINGLE_FILE_BYTES = 32 * 1024 * 1024

export function resolvePaths(): { dshHome: string; agentsHome: string; userHome: string } {
  return {
    dshHome: process.env.DSH_HOME || join(homedir(), '.dsh'),
    agentsHome: process.env.DSH_AGENTS_HOME || join(homedir(), '.agents'),
    userHome: process.env.BUNDSH_SKILLS_USER_HOME || homedir(),
  }
}

export function globalRoots(): RootSpec[] {
  const { dshHome, agentsHome, userHome } = resolvePaths()
  return [
    { key: 'dsh', label: 'Bundsh skills', path: join(dshHome, 'skills'), scope: 'global', rank: 400, writable: true, external: false },
    { key: 'agents', label: 'Shared Agent', path: join(agentsHome, 'skills'), scope: 'global', rank: 500, writable: false, external: false },
    { key: 'claude', label: 'Claude Code', path: join(userHome, '.claude', 'skills'), scope: 'global', rank: 510, writable: false, external: true },
    { key: 'codex', label: 'Codex', path: join(userHome, '.codex', 'skills'), scope: 'global', rank: 515, writable: false, external: true },
    { key: 'cursor', label: 'Cursor', path: join(userHome, '.cursor', 'skills'), scope: 'global', rank: 520, writable: false, external: true },
    { key: 'gemini', label: 'Gemini', path: join(userHome, '.gemini', 'skills'), scope: 'global', rank: 525, writable: false, external: true },
    { key: 'antigravity', label: 'Google Antigravity', path: join(userHome, '.gemini', 'antigravity', 'skills'), scope: 'global', rank: 530, writable: false, external: true },
    { key: 'opencode', label: 'OpenCode', path: join(userHome, '.config', 'opencode', 'skills'), scope: 'global', rank: 535, writable: false, external: true },
    { key: 'copilot', label: 'GitHub Copilot', path: join(userHome, '.copilot', 'skills'), scope: 'global', rank: 540, writable: false, external: true },
    { key: 'windsurf', label: 'Windsurf', path: join(userHome, '.codeium', 'windsurf', 'skills'), scope: 'global', rank: 542, writable: false, external: true },
    { key: 'roo', label: 'Roo Code', path: join(userHome, '.roo', 'skills'), scope: 'global', rank: 544, writable: false, external: true },
    // All of these stay below the marketplace's 550. They are off until the user turns them on: see OPT_IN_SOURCES.
    { key: 'kiro', label: 'Kiro', path: join(userHome, '.kiro', 'skills'), scope: 'global', rank: 545, writable: false, external: true },
    { key: 'crush', label: 'Crush', path: join(userHome, '.config', 'crush', 'skills'), scope: 'global', rank: 546, writable: false, external: true },
    { key: 'qwen', label: 'Qwen Code', path: join(userHome, '.qwen', 'skills'), scope: 'global', rank: 547, writable: false, external: true },
    { key: 'openclaw', label: 'OpenClaw', path: join(userHome, '.openclaw', 'skills'), scope: 'global', rank: 548, writable: false, external: true },
    { key: 'hermes', label: 'Hermes Agent', path: join(userHome, '.hermes', 'skills'), scope: 'global', rank: 549, writable: false, external: true },
  ]
}

export function projectRoots(workspacePath: string): RootSpec[] {
  const root = resolve(workspacePath)
  return [
    { key: 'project-dsh', label: 'Project DSH', path: join(root, '.dsh', 'skills'), scope: 'project', rank: 100, writable: true, external: false },
    { key: 'project-agents', label: 'Project Agent', path: join(root, '.agents', 'skills'), scope: 'project', rank: 200, writable: false, external: false },
    { key: 'project-claude', label: 'Project Claude Code', path: join(root, '.claude', 'skills'), scope: 'project', rank: 210, writable: false, external: true },
    { key: 'project-codex', label: 'Project Codex', path: join(root, '.codex', 'skills'), scope: 'project', rank: 220, writable: false, external: true },
    { key: 'project-cursor', label: 'Project Cursor', path: join(root, '.cursor', 'skills'), scope: 'project', rank: 230, writable: false, external: true },
    { key: 'project-gemini', label: 'Project Gemini', path: join(root, '.gemini', 'skills'), scope: 'project', rank: 240, writable: false, external: true },
    { key: 'project-opencode', label: 'Project OpenCode', path: join(root, '.opencode', 'skills'), scope: 'project', rank: 250, writable: false, external: true },
    { key: 'project-windsurf', label: 'Project Windsurf', path: join(root, '.windsurf', 'skills'), scope: 'project', rank: 260, writable: false, external: true },
    { key: 'project-roo', label: 'Project Roo Code', path: join(root, '.roo', 'skills'), scope: 'project', rank: 270, writable: false, external: true },
    { key: 'project-kiro', label: 'Project Kiro', path: join(root, '.kiro', 'skills'), scope: 'project', rank: 280, writable: false, external: true },
    { key: 'project-qwen', label: 'Project Qwen Code', path: join(root, '.qwen', 'skills'), scope: 'project', rank: 290, writable: false, external: true },
  ].map((spec): RootSpec => ({ ...spec, scope: 'project', boundary: root }))
}

export function findProjectRoot(cwd: string): string {
  let current = resolve(cwd)
  while (!existsSync(join(current, '.git')) && current !== dirname(current)) {
    current = dirname(current)
  }
  return existsSync(join(current, '.git')) ? current : resolve(cwd)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseFrontmatter(text: string): { data: Record<string, unknown>; body: string; hasBlock: boolean; yamlError?: string } {
  const openLen = text.startsWith('---\r\n') ? 5 : text.startsWith('---\n') ? 4 : 0
  if (openLen === 0) return { data: {}, body: text, hasBlock: false }
  const rest = text.slice(openLen)
  const close = /^---[ \t]*(?:\r?\n|$)/mu.exec(rest)
  if (!close) return { data: {}, body: text, hasBlock: false }
  const head = rest.slice(0, close.index)
  const body = rest.slice(close.index + close[0].length)
  try {
    const parsed = Bun.YAML.parse(head)
    if (isRecord(parsed)) return { data: parsed, body, hasBlock: true }
    return { data: {}, body, hasBlock: true, yamlError: 'Frontmatter block must be a YAML mapping.' }
  } catch {
    const fallback: Record<string, unknown> = {}
    for (const lineMatch of head.matchAll(/^([\w-]+):[ \t]+(.+)$/gmu)) {
      const key = lineMatch[1]
      const raw = lineMatch[2]?.trim()
      if (!key || raw === undefined) continue
      const unquoted = (raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))
        ? raw.slice(1, -1)
        : raw
      fallback[key] = unquoted === 'true' ? true : unquoted === 'false' ? false : unquoted
    }
    if (Object.keys(fallback).length > 0) {
      return { data: fallback, body, hasBlock: true, yamlError: 'Invalid YAML in frontmatter. Quote values that contain ": ".' }
    }
    return { data: {}, body, hasBlock: true, yamlError: 'Invalid YAML in frontmatter.' }
  }
}

export function validateSkillDoc(text: string, fallbackName: string, strict: boolean): {
  name: string
  declaredName?: string
  description: string
  whenToUse?: string
  modelInvocable: boolean
  userInvocable: boolean
  body: string
  frontmatter: Record<string, unknown>
  error?: string
} {
  const parsed = parseFrontmatter(text)
  const declaredName = typeof parsed.data.name === 'string' && parsed.data.name.trim() !== '' ? parsed.data.name.trim() : undefined
  const description = typeof parsed.data.description === 'string' ? parsed.data.description.trim() : ''
  const whenToUse = typeof parsed.data['when-to-use'] === 'string'
    ? parsed.data['when-to-use'].trim()
    : typeof parsed.data.whenToUse === 'string'
      ? parsed.data.whenToUse.trim()
      : undefined
  const modelInvocable = parsed.data['disable-model-invocation'] !== true
  const userInvocable = parsed.data['user-invocable'] !== false

  const name = declaredName ?? fallbackName
  let error: string | undefined
  if (!parsed.hasBlock) {
    if (strict) error = 'Missing YAML frontmatter (--- block).'
  } else if (parsed.yamlError && strict) {
    error = parsed.yamlError
  } else if (!declaredName || !description) {
    if (strict) error = 'Frontmatter must include both "name" and "description".'
  } else if (!isSkillName(declaredName)) {
    error = `Invalid skill name "${declaredName}". Use lowercase letters, digits, and single dashes.`
  }
  if (!error && !isSkillName(name)) {
    error = `Invalid skill name "${name}". Use lowercase letters, digits, and single dashes.`
  }

  const finalDesc = description || firstLineSummary(parsed.body) || name
  return {
    name,
    ...declaredName !== undefined && { declaredName },
    description: finalDesc,
    ...whenToUse && { whenToUse },
    modelInvocable,
    userInvocable,
    body: parsed.body.trim(),
    frontmatter: parsed.data,
    ...error && { error },
  }
}

function firstLineSummary(body: string): string {
  return body.split('\n').map(line => line.replace(/^#+\s*/u, '').trim()).find(line => line !== '')?.slice(0, 200) ?? ''
}

export interface RawDiscovered {
  name: string
  declaredName?: string
  description: string
  whenToUse?: string
  path: string
  folder: string
  kind: SkillKind
  modelInvocable: boolean
  userInvocable: boolean
  error?: string
  root: RootSpec
  provenance?: SkillProvenance
}

/** Read a skill that a scan found. The file may have become a link out of its root since then. */
export function readScannedSkill(root: RootSpec, path: string): string | undefined {
  const realRoot = safeRealpath(root.path)
  const real = safeRealpath(path)
  if (!realRoot || !real || !isWithin(realRoot, real)) return undefined
  if (root.boundary !== undefined && !staysInside(root.boundary, path)) return undefined
  return readFileSync(real, 'utf8')
}

function scanNativeRoot(root: RootSpec): RawDiscovered[] {
  if (!statSync(root.path, { throwIfNoEntry: false })?.isDirectory()) return []
  if (root.boundary !== undefined && !staysInside(root.boundary, root.path)) return []
  const items: RawDiscovered[] = []
  const rootReal = safeRealpath(root.path) ?? resolve(root.path)
  for (const entry of readdirSync(root.path, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const dir = join(root.path, entry.name)
    const info = statSync(dir, { throwIfNoEntry: false })
    // The engine also loads `<root>/<name>.md`.
    const flat = info?.isFile() === true && entry.name.endsWith('.md')
    if (!flat && !info?.isDirectory()) continue
    const file = flat ? dir : join(dir, 'SKILL.md')
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) continue
    // Ensure symlinked entry stays readable and inside the workspace boundary before reading bytes.
    const realFile = safeRealpath(file)
    if (!realFile) continue
    const inside = root.boundary !== undefined
      ? staysInside(root.boundary, file)
      : isWithin(rootReal, realFile) || lstatSync(dir).isSymbolicLink()
    if (!inside) continue
    let raw: string
    try { raw = readFileSync(realFile, 'utf8') } catch { continue }
    const doc = validateSkillDoc(raw, flat ? entry.name.slice(0, -3) : entry.name, true)
    if (flat && entry.name === 'README.md' && doc.error) continue
    items.push({
      name: doc.name,
      ...doc.declaredName !== undefined && { declaredName: doc.declaredName },
      description: doc.description,
      ...doc.whenToUse !== undefined && { whenToUse: doc.whenToUse },
      path: file,
      folder: flat ? root.path : dir,
      kind: flat ? 'flat' : 'bundle',
      modelInvocable: doc.modelInvocable,
      userInvocable: doc.userInvocable,
      ...doc.error !== undefined && { error: doc.error },
      root,
    })
  }
  return items
}

function scanExternalRoot(root: RootSpec): RawDiscovered[] {
  if (!statSync(root.path, { throwIfNoEntry: false })?.isDirectory()) return []
  // Any Markdown file counts as a skill here, so a repository that links this folder elsewhere would send your files to the model.
  if (root.boundary !== undefined && !staysInside(root.boundary, root.path)) return []
  const rootReal = safeRealpath(root.path) ?? resolve(root.path)
  const items: RawDiscovered[] = []
  const seenFiles = new Set<string>()

  const walk = (dir: string, depth: number): void => {
    let entries
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry.name)) continue
      const fullPath = join(dir, entry.name)
      const lstat = lstatSync(fullPath, { throwIfNoEntry: false })
      if (!lstat) continue
      if (lstat.isSymbolicLink()) {
        const real = safeRealpath(fullPath)
        if (!real || !isWithin(rootReal, real)) continue
      }
      const stat = statSync(fullPath, { throwIfNoEntry: false })
      if (!stat) continue
      if (stat.isDirectory()) {
        const skillFile = join(fullPath, 'SKILL.md')
        if (statSync(skillFile, { throwIfNoEntry: false })?.isFile()) {
          const realSkill = safeRealpath(skillFile)
          if (!realSkill || seenFiles.has(realSkill) || !isWithin(rootReal, realSkill)) continue
          seenFiles.add(realSkill)
          let raw: string
          try { raw = readFileSync(skillFile, 'utf8') } catch { continue }
          const doc = validateSkillDoc(raw, entry.name, false)
          items.push({
            name: doc.name,
            ...doc.declaredName !== undefined && { declaredName: doc.declaredName },
            description: doc.description,
            ...doc.whenToUse !== undefined && { whenToUse: doc.whenToUse },
            path: skillFile,
            folder: fullPath,
            kind: 'bundle',
            modelInvocable: doc.modelInvocable,
            userInvocable: doc.userInvocable,
            ...doc.error !== undefined && { error: doc.error },
            root,
          })
        } else if (depth < MAX_EXTERNAL_DEPTH) {
          walk(fullPath, depth + 1)
        }
      } else if (stat.isFile() && depth === 0 && entry.name.endsWith('.md') && entry.name !== 'README.md') {
        const realFile = safeRealpath(fullPath)
        if (!realFile || seenFiles.has(realFile) || !isWithin(rootReal, realFile)) continue
        seenFiles.add(realFile)
        let raw: string
        try { raw = readFileSync(fullPath, 'utf8') } catch { continue }
        const fallback = entry.name.replace(/\.md$/iu, '').toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '')
        const doc = validateSkillDoc(raw, fallback || 'skill', false)
        items.push({
          name: doc.name,
          ...doc.declaredName !== undefined && { declaredName: doc.declaredName },
          description: doc.description,
          ...doc.whenToUse !== undefined && { whenToUse: doc.whenToUse },
          path: fullPath,
          folder: dir,
          kind: 'flat',
          modelInvocable: doc.modelInvocable,
          userInvocable: doc.userInvocable,
          ...doc.error !== undefined && { error: doc.error },
          root,
        })
      }
    }
  }

  walk(root.path, 0)
  return items
}

export function scanExternalSkillsForCwd(cwd: string | undefined, disabledSources: Set<string>): RawDiscovered[] {
  const results: RawDiscovered[] = []
  if (cwd) {
    const projectDir = findProjectRoot(cwd)
    for (const root of projectRoots(projectDir)) {
      if (!root.external || disabledSources.has(root.key)) continue
      results.push(...scanExternalRoot(root))
    }
  }
  for (const root of globalRoots()) {
    if (!root.external || disabledSources.has(root.key)) continue
    results.push(...scanExternalRoot(root))
  }
  return results
}

/**
 * Read a skill from one of the engine's own folders, or an external one. The engine follows links in its folders, except
 * that a repository's skill must not lead out of the repository here.
 */
export function readServedSkill(root: RootSpec, path: string): string | undefined {
  if (root.external) return readScannedSkill(root, path)
  if (root.boundary !== undefined && !staysInside(root.boundary, path)) return undefined
  return readFileSync(path, 'utf8')
}

/**
 * What each name that a switched-off engine folder holds stands for instead: the best copy from a source that is on, or
 * nothing. The engine knows nothing of the switch and would go on using the copy that is off, so both need an entry.
 * A marketplace plugin's copy is none of them: only marketplace can fill in the paths that its text names.
 */
export function replaceDisabledNativeSkills(
  cwd: string | undefined,
  disabledSources: Set<string>,
): Map<string, RawDiscovered | undefined> {
  const roots = [...globalRoots(), ...cwd ? projectRoots(findProjectRoot(cwd)) : []].sort((a, b) => a.rank - b.rank)
  const replaced = new Map<string, RawDiscovered | undefined>()
  for (const root of roots) {
    if (root.external || !disabledSources.has(root.key)) continue
    for (const item of scanNativeRoot(root)) if (!item.error) replaced.set(item.name, undefined)
  }
  if (replaced.size === 0) return replaced
  for (const root of roots) {
    if (disabledSources.has(root.key)) continue
    for (const item of root.external ? scanExternalRoot(root) : scanNativeRoot(root)) {
      if (item.error || !replaced.has(item.name) || replaced.get(item.name)) continue
      if (!root.external && root.boundary !== undefined && !staysInside(root.boundary, item.path)) continue
      replaced.set(item.name, item)
    }
  }
  return replaced
}

/**
 * Which sources link to each skill of the shared folder, by the real path of the skill. `npx skills` installs a skill
 * there once and links it into the other apps. The scan of those apps leaves such links out, as the shared copy is
 * already listed. Only paths are compared here: nothing is read through a link.
 */
function linksToShared(roots: RootSpec[], shared: RawDiscovered[]): Map<string, string[]> {
  const links = new Map<string, string[]>()
  for (const item of shared) {
    const real = item.kind === 'bundle' ? safeRealpath(item.folder) : undefined
    if (real) links.set(real, [])
  }
  if (links.size === 0) return links
  for (const root of roots) {
    if (!root.external || (root.boundary !== undefined && !staysInside(root.boundary, root.path))) continue
    let entries
    try { entries = readdirSync(root.path, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      const real = entry.isSymbolicLink() ? safeRealpath(join(root.path, entry.name)) : undefined
      const apps = real === undefined ? undefined : links.get(real)
      if (apps && !apps.includes(root.key)) apps.push(root.key)
    }
  }
  return links
}

export function buildStateView(
  store: ManagerStore,
  scope: SkillScope,
  workspace: string | undefined,
  workspaces: WorkspaceInfo[],
  bridge: MarketplaceBridge | undefined,
): ManagerStateView {
  const state = store.read()
  const stateProblem = store.problem
  const disabledSources = offSources(state)
  const mpSnap = bridge?.snapshot()
  const mpDisabled = new Set(mpSnap?.disabledSkills ?? [])
  const localDisabled = new Set(state.disabledSkills)
  const isDisabled = (name: string): boolean => (bridge ? mpDisabled.has(name) : localDisabled.has(name)) || localDisabled.has(name)

  const roots = scope === 'global' ? globalRoots() : (workspace ? projectRoots(workspace) : [])
  const rawItems: RawDiscovered[] = []
  const mpSkillsByName = new Map((mpSnap?.skills ?? []).map(s => [s.name, s]))

  for (const root of roots) {
    const found = root.external ? scanExternalRoot(root) : scanNativeRoot(root)
    if (root.key === 'dsh') {
      for (const item of found) {
        // The marketplace names the folder after the skill. Another folder that declares the same name is not its own.
        const record = item.kind === 'bundle' ? mpSkillsByName.get(basename(item.folder)) : undefined
        if (record) {
          item.provenance = {
            kind: 'marketplace-skill',
            source: record.source,
            commit: record.commit,
            path: record.path,
            edited: record.edited,
          }
        }
      }
    }
    rawItems.push(...found)
  }

  const links = linksToShared(roots, rawItems.filter(item => item.root.key === 'agents' || item.root.key === 'project-agents'))

  const rootInfos: RootInfo[] = roots.map(root => ({
    key: root.key,
    label: root.label,
    path: root.path,
    scope: root.scope,
    rank: root.rank,
    writable: root.writable,
    external: root.external,
    enabled: !disabledSources.has(root.key),
    exists: statSync(root.path, { throwIfNoEntry: false })?.isDirectory() ?? false,
    count: rawItems.filter(item => item.root.key === root.key).length,
    linked: [...links.values()].filter(apps => apps.includes(root.key)).length,
  }))

  // Add marketplace plugin skills into the global view when bridge is active.
  if (scope === 'global' && mpSnap) {
    const mpRoot: RootSpec = {
      key: 'marketplace',
      label: 'Marketplace plugins',
      path: join(resolvePaths().dshHome, 'marketplace', 'plugins'),
      scope: 'global',
      rank: 550,
      writable: false,
      external: true,
    }
    const mpItems: RawDiscovered[] = []
    for (const plugin of mpSnap.plugins) {
      if (!plugin.enabled) continue
      for (const skill of plugin.skills) {
        mpItems.push({
          name: skill.name,
          declaredName: skill.name,
          description: skill.description,
          path: skill.path,
          folder: dirname(skill.path),
          kind: 'plugin',
          modelInvocable: skill.modelInvocable,
          userInvocable: skill.userInvocable,
          root: mpRoot,
          provenance: {
            kind: 'marketplace-plugin',
            source: plugin.id,
            pluginId: plugin.id,
            commit: plugin.commit,
          },
        })
      }
    }
    if (mpItems.length > 0 || mpSnap.plugins.length > 0) {
      rawItems.push(...mpItems)
      rootInfos.push({
        key: mpRoot.key,
        label: mpRoot.label,
        path: mpRoot.path,
        scope: 'global',
        rank: mpRoot.rank,
        writable: false,
        external: true,
        enabled: !disabledSources.has(mpRoot.key),
        exists: true,
        count: mpItems.length,
        linked: 0,
      })
    }
  }

  // Also include project-level precedence? For global view we compute shadowing within global; for project view, include both.
  const winners = new Map<string, RawDiscovered>()
  const sortedByRank = [...rawItems].sort((a, b) => a.root.rank - b.root.rank || a.name.localeCompare(b.name))
  for (const item of sortedByRank) {
    if (item.error) continue
    if (disabledSources.has(item.root.key)) continue
    if (isDisabled(item.name)) continue
    if (!winners.has(item.name)) winners.set(item.name, item)
  }

  const skills: SkillItem[] = rawItems.map((item) => {
    const sourceEnabled = !disabledSources.has(item.root.key)
    const skillEnabled = !isDisabled(item.name)
    const effectiveEnabled = sourceEnabled && skillEnabled
    let status: SkillItem['status'] = 'enabled'
    let shadowedBy: string | undefined
    if (item.error) {
      status = 'invalid'
    } else if (!effectiveEnabled) {
      status = 'disabled'
    } else {
      const winner = winners.get(item.name)
      if (winner && winner !== item) {
        status = 'shadowed'
        shadowedBy = winner.root.label
      }
    }
    const truncated = truncateCatalogDescription(item.description)
    const linkedFrom = item.root.key === 'agents' || item.root.key === 'project-agents' ? links.get(safeRealpath(item.folder) ?? '') : undefined
    return {
      id: `${item.root.key}:${item.root.key === 'marketplace' ? `${item.provenance?.pluginId ?? ''}:${item.name}` : relative(item.root.path, item.path).split(sep).join('/')}:${item.name}`,
      name: item.name,
      ...item.declaredName !== undefined && { declaredName: item.declaredName },
      description: item.description,
      ...item.whenToUse !== undefined && { whenToUse: item.whenToUse },
      path: item.path,
      folder: item.folder,
      rootKey: item.root.key,
      rootLabel: item.root.label,
      scope: item.root.scope,
      kind: item.kind,
      status,
      enabled: skillEnabled,
      sourceEnabled,
      writable: item.root.writable,
      external: item.root.external,
      ...shadowedBy && { shadowedBy },
      ...item.error && { error: item.error },
      invocation: {
        modelInvocable: item.modelInvocable,
        userInvocable: item.userInvocable,
      },
      descriptionTokens: estimateTokens(truncated),
      ...linkedFrom && linkedFrom.length > 0 && { linkedFrom },
      ...item.provenance && { provenance: item.provenance },
    }
  })

  const summary: SummaryStats = {
    total: skills.length,
    active: 0,
    activePromptTokens: 0,
    manualOnly: 0,
    disabled: 0,
    invalid: 0,
    shadowed: 0,
  }
  for (const s of skills) {
    if (s.status === 'enabled') {
      summary.active++
      if (s.invocation.modelInvocable) {
        summary.activePromptTokens += s.descriptionTokens
      } else {
        summary.manualOnly++
      }
    } else if (s.status === 'disabled') {
      summary.disabled++
    } else if (s.status === 'invalid') {
      summary.invalid++
    } else if (s.status === 'shadowed') {
      summary.shadowed++
    }
  }

  return {
    scope,
    ...workspace !== undefined && { workspace },
    workspaces,
    roots: rootInfos,
    skills,
    summary,
    trashCount: store.listTrash().length,
    entryLocation: state.entryLocation,
    marketplaceAvailable: Boolean(bridge),
    marketplaceDisabledSkills: [...(mpSnap?.disabledSkills ?? [])],
    ...stateProblem && { stateProblem },
  }
}

export function resolveTargetRoot(
  rootKey: string,
  workspace: string | undefined,
  allowedWorkspaces: Set<string>,
  requireWritable: boolean,
): RootSpec {
  if (rootKey.startsWith('project-')) {
    if (!workspace) throw new Error('Workspace path is required for project skills.')
    const resolved = resolve(workspace)
    if (!allowedWorkspaces.has(resolved)) {
      throw new Error(`Workspace "${workspace}" is not registered in DSH.`)
    }
    const spec = projectRoots(resolved).find(r => r.key === rootKey)
    if (!spec) throw new Error(`Unknown project skill root "${rootKey}".`)
    if (requireWritable && !spec.writable) throw new Error(`${spec.label} is read-only.`)
    if (requireWritable && !staysInside(resolved, spec.path)) throw new Error(`${spec.path} is a link that leaves the workspace.`)
    return spec
  }
  const spec = globalRoots().find(r => r.key === rootKey)
  if (!spec) throw new Error(`Unknown skill root "${rootKey}".`)
  if (requireWritable && !spec.writable) throw new Error(`${spec.label} is read-only.`)
  return spec
}

/** `id` comes from the state view. It tells apart two folders of one root that declare the same name. */
export interface SkillRef {
  rootKey: string
  name: string
  id?: string
  workspace?: string
}

function findSkill(view: ManagerStateView, params: SkillRef): SkillItem {
  const matches = view.skills.filter(s => s.rootKey === params.rootKey && s.name === params.name && (params.id === undefined || s.id === params.id))
  const [item] = matches
  if (!item) throw new Error(`Skill "${params.name}" was not found in ${params.rootKey}.`)
  if (matches.length > 1) throw new Error(`Several skills in ${params.rootKey} are named "${params.name}".`)
  return item
}

export function readSkillDetail(
  store: ManagerStore,
  params: SkillRef,
  allowedWorkspaces: Set<string>,
  bridge: MarketplaceBridge | undefined,
): SkillDetail {
  const scope: SkillScope = params.rootKey.startsWith('project-') ? 'project' : 'global'
  if (scope === 'project' && params.workspace && !allowedWorkspaces.has(resolve(params.workspace))) {
    throw new Error(`Workspace "${params.workspace}" is not registered in DSH.`)
  }
  const view = buildStateView(store, scope, params.workspace, [], bridge)
  const item = findSkill(view, params)
  const rootSpec = item.rootKey === 'marketplace'
    ? undefined
    : (scope === 'project' && view.workspace ? projectRoots(resolve(view.workspace)) : globalRoots()).find(r => r.key === item.rootKey)
  if (rootSpec?.boundary !== undefined && (!staysInside(rootSpec.boundary, item.path) || !staysInside(rootSpec.boundary, item.folder))) {
    throw new Error(`Skill "${item.name}" points outside the workspace.`)
  }
  const raw = rootSpec
    ? readServedSkill(rootSpec, item.path)
    : readFileSync(item.path, 'utf8')
  if (raw === undefined) {
    throw new Error(`Skill "${item.name}" could not be read safely from ${item.rootKey}.`)
  }
  const parsed = parseFrontmatter(raw)
  const files: string[] = []
  if (item.kind === 'flat') {
    files.push(basename(item.path))
  } else if (statSync(item.folder, { throwIfNoEntry: false })?.isDirectory()) {
    let seen = 0
    // Links are listed but not followed: a repository can link a folder to itself or to `/`, and this walk blocks the host.
    const walk = (prefix: string): void => {
      let entries
      try {
        entries = readdirSync(join(item.folder, prefix), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
      } catch {
        return
      }
      for (const entry of entries) {
        if (files.length >= MAX_LISTED_FILES || ++seen > MAX_LISTED_ENTRIES) return
        if (SKIP_DIRS.has(entry.name)) continue
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name
        if (entry.isDirectory()) walk(rel)
        else if (entry.isFile() || entry.isSymbolicLink()) files.push(rel)
      }
    }
    walk('')
  }
  return {
    ...item,
    body: parsed.body.trim(),
    raw,
    frontmatter: parsed.data,
    files,
    bodyTokens: estimateTokens(parsed.body.trim()),
  }
}

export function formatSkillMarkdown(req: { name: string; description: string; body: string; modelInvocable?: boolean; userInvocable?: boolean }): string {
  const lines = [
    '---',
    `name: ${JSON.stringify(req.name)}`,
    `description: ${JSON.stringify(req.description)}`,
    ...req.modelInvocable === false ? ['disable-model-invocation: true'] : [],
    ...req.userInvocable === false ? ['user-invocable: false'] : [],
    '---',
    '',
    req.body.trim(),
    '',
  ]
  return lines.join('\n')
}

export function createSkill(
  req: CreateSkillRequest,
  allowedWorkspaces: Set<string>,
): { name: string; path: string; rootKey: string } {
  const name = req.name.trim()
  const description = req.description.trim()
  if (!isSkillName(name)) {
    throw new Error(`Invalid skill name "${name}". Use lowercase letters, digits, and single dashes (e.g. "my-skill").`)
  }
  if (!description) throw new Error('Description is required.')
  const root = resolveTargetRoot(req.rootKey, req.workspace, allowedWorkspaces, true)
  mkdirSync(root.path, { recursive: true })
  const folder = join(root.path, name)
  if (!isWithin(root.path, folder)) throw new Error('Invalid target directory.')
  if (lstatSync(folder, { throwIfNoEntry: false }) !== undefined) throw new Error(`Skill "${name}" already exists in ${root.label}.`)
  mkdirSync(folder, { recursive: true })
  const file = join(folder, 'SKILL.md')
  writeFileSync(file, formatSkillMarkdown({
    name,
    description,
    body: req.body || `# ${name}\n\n${description}`,
    modelInvocable: req.modelInvocable,
    userInvocable: req.userInvocable,
  }), 'utf8')
  return { name, path: file, rootKey: root.key }
}

function stripCommonTopFolder(uploaded: Map<string, ArchiveFile>): Map<string, ArchiveFile> {
  // The Finder adds these beside the folder, which would hide that there is one top folder.
  const files = new Map([...uploaded].filter(([path]) => !path.startsWith('__MACOSX/') && basename(path) !== '.DS_Store'))
  if (files.has('SKILL.md')) return files
  const keys = [...files.keys()]
  if (keys.length === 0) return files
  const firstSegments = new Set(keys.map(k => k.split('/')[0]))
  if (firstSegments.size === 1) {
    const top = [...firstSegments][0]
    if (top && keys.every(k => k.startsWith(`${top}/`))) {
      const stripped = new Map<string, ArchiveFile>()
      for (const [k, v] of files) stripped.set(k.slice(top.length + 1), v)
      return stripped
    }
  }
  return files
}

export function importSkillUpload(
  store: ManagerStore,
  req: ImportRequest,
  allowedWorkspaces: Set<string>,
): { name: string; path: string; rootKey: string; fileCount: number } {
  const root = resolveTargetRoot(req.rootKey, req.workspace, allowedWorkspaces, true)
  const files = req.kind === 'zip'
    ? (() => {
        if (!req.zipBase64) throw new Error('ZIP archive data is required.')
        return stripCommonTopFolder(readZip(Buffer.from(req.zipBase64, 'base64')))
      })()
    : parseNonZipImport(req)
  return writeImportedSkill(store, root, req, files)
}

export async function importSkillUploadAsync(
  store: ManagerStore,
  req: ImportRequest,
  allowedWorkspaces: Set<string>,
): Promise<{ name: string; path: string; rootKey: string; fileCount: number }> {
  const root = resolveTargetRoot(req.rootKey, req.workspace, allowedWorkspaces, true)
  const files = req.kind === 'zip'
    ? (() => {
        if (!req.zipBase64) throw new Error('ZIP archive data is required.')
        return readZipAsync(Buffer.from(req.zipBase64, 'base64')).then(stripCommonTopFolder)
      })()
    : Promise.resolve(parseNonZipImport(req))
  return writeImportedSkill(store, root, req, await files)
}

function parseNonZipImport(req: ImportRequest): Map<string, ArchiveFile> {
  const files = new Map<string, ArchiveFile>()
  if (req.kind === 'file') {
    const entry = req.files?.[0]
    if (!entry) throw new Error('Markdown file content is required.')
    const bytes = Buffer.from(entry.contentBase64, 'base64')
    if (bytes.byteLength > MAX_SINGLE_FILE_BYTES) throw new Error('File exceeds 32 MB limit.')
    files.set('SKILL.md', { data: new Uint8Array(bytes), executable: false })
    return files
  } else if (req.kind === 'folder') {
    if (!req.files || req.files.length === 0) throw new Error('No files were uploaded.')
    if (req.files.length > MAX_IMPORT_FILES) throw new Error(`Too many files (max ${MAX_IMPORT_FILES}).`)
    let total = 0
    for (const entry of req.files) {
      const cleanPath = validateArchivePath(entry.path)
      if (!cleanPath) continue
      const bytes = Buffer.from(entry.contentBase64, 'base64')
      if (bytes.byteLength > MAX_SINGLE_FILE_BYTES) throw new Error(`File "${cleanPath}" exceeds 32 MB limit.`)
      total += bytes.byteLength
      if (total > MAX_IMPORT_TOTAL_BYTES) throw new Error('Upload exceeds 64 MB total limit.')
      // A browser does not say which files of a folder are programs.
      files.set(cleanPath, { data: new Uint8Array(bytes), executable: false })
    }
    return stripCommonTopFolder(files)
  } else {
    throw new Error('Unsupported import kind.')
  }
}

function writeImportedSkill(
  store: ManagerStore,
  root: RootSpec,
  req: ImportRequest,
  files: Map<string, ArchiveFile>,
): { name: string; path: string; rootKey: string; fileCount: number } {

  const skillBytes = files.get('SKILL.md')?.data
  if (!skillBytes) throw new Error('Import must contain a SKILL.md file at the skill root.')
  const rawDoc = new TextDecoder().decode(skillBytes)
  const fallback = req.name?.trim().toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '') ?? ''
  const doc = validateSkillDoc(rawDoc, fallback, true)
  if (doc.error) throw new Error(doc.error)
  const name = doc.name
  if (!isSkillName(name)) throw new Error(`Invalid skill name "${name}".`)

  const target = join(root.path, name)
  if (!isWithin(root.path, target)) throw new Error('Invalid target directory.')
  if (lstatSync(target, { throwIfNoEntry: false }) !== undefined) throw new Error(`Skill "${name}" already exists in ${root.label}.`)

  mkdirSync(root.path, { recursive: true })
  const stage = store.stagingDir()
  const stagedSkill = join(stage, name)
  try {
    mkdirSync(stagedSkill, { recursive: true })
    for (const [relPath, { data, executable }] of files) {
      const dest = join(stagedSkill, relPath)
      if (!isWithin(stagedSkill, dest)) throw new Error(`Unsafe file path "${relPath}".`)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, data, { mode: executable ? 0o755 : 0o644 })
    }
    const hadTarget = lstatSync(target, { throwIfNoEntry: false }) !== undefined
    if (hadTarget) throw new Error(`Skill "${name}" already exists in ${root.label}.`)
    try {
      renameSync(stagedSkill, target)
    } catch (error) {
      // A workspace can be on another volume than the home folder.
      if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
      if (lstatSync(target, { throwIfNoEntry: false }) !== undefined) {
        throw new Error(`Skill "${name}" already exists in ${root.label}.`)
      }
      mkdirSync(target)
      try {
        cpSync(stagedSkill, target, { recursive: true })
      } catch (copyError) {
        rmSync(target, { recursive: true, force: true })
        throw copyError
      }
    }
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }

  return { name, path: join(target, 'SKILL.md'), rootKey: root.key, fileCount: files.size }
}

export async function trashSkill(
  store: ManagerStore,
  params: SkillRef,
  allowedWorkspaces: Set<string>,
  bridge: MarketplaceBridge | undefined,
): Promise<TrashItem> {
  const root = resolveTargetRoot(params.rootKey, params.workspace, allowedWorkspaces, true)
  // Look the folder up by scanning: it may be named differently from the skill, or like another skill.
  const item = findSkill(buildStateView(store, root.scope, params.workspace && resolve(params.workspace), [], bridge), params)
  if (item.kind !== 'bundle') throw new Error(`"${item.name}" is a single file. Delete ${item.path} yourself.`)
  if (item.provenance) throw new Error(`"${item.name}" was installed from ${item.provenance.source}. Remove it on the Marketplace tab.`)
  const { folder } = item
  const folderName = basename(folder)
  if (lstatSync(folder).isSymbolicLink()) throw new Error(`${folder} is a link. Delete it yourself.`)
  return store.moveToTrashAsync({
    // Restore puts the folder back under this name.
    name: folderName,
    rootKey: root.key,
    rootLabel: root.label,
    scope: root.scope,
    ...root.scope === 'project' && params.workspace ? { workspace: resolve(params.workspace) } : {},
    originalPath: folder,
    description: item.description,
  }, folder)
}

export function restoreTrashSkill(
  store: ManagerStore,
  id: string,
  allowedWorkspaces: Set<string>,
): { name: string; path: string; scope: SkillScope } {
  const { meta } = store.readTrashMeta(id)
  const root = resolveTargetRoot(meta.rootKey, meta.workspace, allowedWorkspaces, true)
  return store.restoreTrash(id, root.path)
}
