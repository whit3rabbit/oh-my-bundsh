/** Skill discovery, validation, shadowing, creation, import, detail, and trash operations. */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { isSkillName } from '@deepseek-ai/dsh-skill'
import type { ManagerStore } from './store.ts'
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
import { readZip, validateArchivePath } from './zip.ts'

export interface RootSpec {
  key: string
  label: string
  path: string
  scope: SkillScope
  rank: number
  writable: boolean
  external: boolean
}

const SKIP_DIRS = new Set(['.git', 'node_modules', '.DS_Store'])
const MAX_EXTERNAL_DEPTH = 3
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
    { key: 'windsurf', label: 'Windsurf', path: join(userHome, '.codeium', 'windsurf', 'skills'), scope: 'global', rank: 544, writable: false, external: true },
    { key: 'roo', label: 'Roo Code', path: join(userHome, '.roo', 'skills'), scope: 'global', rank: 548, writable: false, external: true },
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
  ]
}

export function findProjectRoot(cwd: string): string {
  let current = resolve(cwd)
  while (!existsSync(join(current, '.git')) && current !== dirname(current)) {
    current = dirname(current)
  }
  return existsSync(join(current, '.git')) ? current : resolve(cwd)
}

export function isWithin(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseFrontmatter(text: string): { data: Record<string, unknown>; body: string; hasBlock: boolean; yamlError?: string } {
  const match = /^---\r?\n(.*?)^---[ \t]*(?:\r?\n|$)(.*)/msu.exec(text)
  if (!match) return { data: {}, body: text, hasBlock: false }
  const [, head = '', body = ''] = match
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

interface RawDiscovered {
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

function safeRealpath(path: string): string | undefined {
  try { return realpathSync(path) } catch { return undefined }
}

function scanNativeRoot(root: RootSpec): RawDiscovered[] {
  if (!statSync(root.path, { throwIfNoEntry: false })?.isDirectory()) return []
  const items: RawDiscovered[] = []
  const rootReal = safeRealpath(root.path) ?? resolve(root.path)
  for (const entry of readdirSync(root.path, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const dir = join(root.path, entry.name)
    const info = statSync(dir, { throwIfNoEntry: false })
    if (!info?.isDirectory()) continue
    const file = join(dir, 'SKILL.md')
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) continue
    // Ensure symlinked entry stays readable; do not crash on dangling links.
    const realFile = safeRealpath(file)
    if (!realFile) continue
    let raw: string
    try { raw = readFileSync(file, 'utf8') } catch { continue }
    const doc = validateSkillDoc(raw, entry.name, true)
    // Native engine only reads valid SKILL.md inside root/<dir>/SKILL.md; record diagnostics for invalid ones.
    const inside = isWithin(rootReal, realFile) || lstatSync(dir).isSymbolicLink()
    if (!inside) continue
    items.push({
      name: doc.name,
      ...doc.declaredName !== undefined && { declaredName: doc.declaredName },
      description: doc.description,
      ...doc.whenToUse !== undefined && { whenToUse: doc.whenToUse },
      path: file,
      folder: dir,
      kind: 'bundle',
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

export function scanDisabledNativeSkillNames(cwd: string | undefined, disabledSources: Set<string>): string[] {
  const names = new Set<string>()
  const enabledNames = new Set<string>()
  const checkRoots: RootSpec[] = [...globalRoots().filter(r => !r.external)]
  if (cwd) checkRoots.push(...projectRoots(findProjectRoot(cwd)).filter(r => !r.external))
  for (const root of checkRoots) {
    const entries = scanNativeRoot(root)
    if (disabledSources.has(root.key)) {
      for (const item of entries) if (!item.error) names.add(item.name)
    } else {
      for (const item of entries) if (!item.error) enabledNames.add(item.name)
    }
  }
  // Only hide skills whose native source is disabled and not provided by an enabled native source.
  return [...names].filter(name => !enabledNames.has(name))
}

export function buildStateView(
  store: ManagerStore,
  scope: SkillScope,
  workspace: string | undefined,
  workspaces: WorkspaceInfo[],
  bridge: MarketplaceBridge | undefined,
): ManagerStateView {
  const state = store.read()
  const disabledSources = new Set(state.disabledSources)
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
        const record = mpSkillsByName.get(item.name)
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
      })
    }
  }

  // Also include project-level precedence? For global view we compute shadowing within global; for project view, include both.
  const winners = new Map<string, string>()
  const sortedByRank = [...rawItems].sort((a, b) => a.root.rank - b.root.rank || a.name.localeCompare(b.name))
  for (const item of sortedByRank) {
    if (item.error) continue
    if (disabledSources.has(item.root.key)) continue
    if (isDisabled(item.name)) continue
    if (!winners.has(item.name)) winners.set(item.name, item.root.label)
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
      if (winner && winner !== item.root.label) {
        status = 'shadowed'
        shadowedBy = winner
      }
    }
    const truncated = truncateCatalogDescription(item.description)
    return {
      id: `${item.root.key}:${item.name}:${basename(item.folder)}`,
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
    return spec
  }
  const spec = globalRoots().find(r => r.key === rootKey)
  if (!spec) throw new Error(`Unknown skill root "${rootKey}".`)
  if (requireWritable && !spec.writable) throw new Error(`${spec.label} is read-only.`)
  return spec
}

export function readSkillDetail(
  store: ManagerStore,
  params: { rootKey: string; name: string; workspace?: string },
  allowedWorkspaces: Set<string>,
  bridge: MarketplaceBridge | undefined,
): SkillDetail {
  const scope: SkillScope = params.rootKey.startsWith('project-') ? 'project' : 'global'
  if (scope === 'project' && params.workspace && !allowedWorkspaces.has(resolve(params.workspace))) {
    throw new Error(`Workspace "${params.workspace}" is not registered in DSH.`)
  }
  const view = buildStateView(store, scope, params.workspace, [], bridge)
  const item = view.skills.find(s => s.rootKey === params.rootKey && s.name === params.name)
  if (!item) throw new Error(`Skill "${params.name}" was not found in ${params.rootKey}.`)
  const raw = readFileSync(item.path, 'utf8')
  const parsed = parseFrontmatter(raw)
  const files: string[] = []
  if (item.kind === 'flat') {
    files.push(basename(item.path))
  } else if (statSync(item.folder, { throwIfNoEntry: false })?.isDirectory()) {
    const walk = (prefix: string): void => {
      for (const entry of readdirSync(join(item.folder, prefix), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (SKIP_DIRS.has(entry.name)) continue
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name
        const info = statSync(join(item.folder, rel), { throwIfNoEntry: false })
        if (!info) continue
        if (info.isDirectory()) walk(rel)
        else if (info.isFile()) files.push(rel)
      }
    }
    walk('')
  }
  return {
    ...item,
    body: parsed.body.trim(),
    raw,
    frontmatter: parsed.data,
    files: files.slice(0, 200),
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
  if (existsSync(folder)) throw new Error(`Skill "${name}" already exists in ${root.label}.`)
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

function stripCommonTopFolder(files: Map<string, Uint8Array>): Map<string, Uint8Array> {
  if (files.has('SKILL.md')) return files
  const keys = [...files.keys()]
  if (keys.length === 0) return files
  const firstSegments = new Set(keys.map(k => k.split('/')[0]))
  if (firstSegments.size === 1) {
    const top = [...firstSegments][0]
    if (top && keys.every(k => k.startsWith(`${top}/`))) {
      const stripped = new Map<string, Uint8Array>()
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
  let files = new Map<string, Uint8Array>()

  if (req.kind === 'zip') {
    if (!req.zipBase64) throw new Error('ZIP archive data is required.')
    const zipBytes = Buffer.from(req.zipBase64, 'base64')
    files = stripCommonTopFolder(readZip(zipBytes))
  } else if (req.kind === 'file') {
    const entry = req.files?.[0]
    if (!entry) throw new Error('Markdown file content is required.')
    const bytes = Buffer.from(entry.contentBase64, 'base64')
    if (bytes.byteLength > MAX_SINGLE_FILE_BYTES) throw new Error('File exceeds 32 MB limit.')
    files.set('SKILL.md', new Uint8Array(bytes))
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
      files.set(cleanPath, new Uint8Array(bytes))
    }
    files = stripCommonTopFolder(files)
  } else {
    throw new Error('Unsupported import kind.')
  }

  const skillBytes = files.get('SKILL.md')
  if (!skillBytes) throw new Error('Import must contain a SKILL.md file at the skill root.')
  const rawDoc = new TextDecoder().decode(skillBytes)
  const fallback = req.name?.trim().toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '') ?? ''
  const doc = validateSkillDoc(rawDoc, fallback, true)
  if (doc.error) throw new Error(doc.error)
  const name = doc.name
  if (!isSkillName(name)) throw new Error(`Invalid skill name "${name}".`)

  const target = join(root.path, name)
  if (!isWithin(root.path, target)) throw new Error('Invalid target directory.')
  if (existsSync(target)) throw new Error(`Skill "${name}" already exists in ${root.label}.`)

  mkdirSync(root.path, { recursive: true })
  const stage = store.stagingDir()
  const stagedSkill = join(stage, name)
  try {
    mkdirSync(stagedSkill, { recursive: true })
    for (const [relPath, data] of files) {
      const dest = join(stagedSkill, relPath)
      if (!isWithin(stagedSkill, dest)) throw new Error(`Unsafe file path "${relPath}".`)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, data)
    }
    renameSync(stagedSkill, target)
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }

  return { name, path: join(target, 'SKILL.md'), rootKey: root.key, fileCount: files.size }
}

export async function trashSkill(
  store: ManagerStore,
  params: { rootKey: string; name: string; workspace?: string },
  allowedWorkspaces: Set<string>,
): Promise<TrashItem> {
  const root = resolveTargetRoot(params.rootKey, params.workspace, allowedWorkspaces, true)
  const safeName = basename(params.name)
  if (!safeName || safeName === '.' || safeName === '..') throw new Error('Invalid skill name.')
  const folder = join(root.path, safeName)
  if (!isWithin(root.path, folder)) throw new Error('Invalid skill path.')
  const info = statSync(folder, { throwIfNoEntry: false })
  if (!info?.isDirectory()) throw new Error(`Skill folder "${safeName}" was not found in ${root.label}.`)
  const realRoot = safeRealpath(root.path) ?? resolve(root.path)
  const realFolder = safeRealpath(folder)
  if (!realFolder || !isWithin(realRoot, realFolder)) throw new Error('Refusing to move a symlinked folder outside its root.')
  let description = ''
  const skillFile = join(folder, 'SKILL.md')
  if (existsSync(skillFile)) {
    try {
      description = validateSkillDoc(readFileSync(skillFile, 'utf8'), safeName, false).description
    } catch { /* ignore */ }
  }
  return store.moveToTrashAsync({
    name: safeName,
    rootKey: root.key,
    rootLabel: root.label,
    scope: root.scope,
    ...root.scope === 'project' && params.workspace ? { workspace: resolve(params.workspace) } : {},
    originalPath: folder,
    description,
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
