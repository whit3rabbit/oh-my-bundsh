/** Shared types for @bundsh/skills-manager host and client. */

export type EntryLocation = 'both' | 'sidebar' | 'settings'
export type SkillScope = 'global' | 'project'
export type SkillKind = 'bundle' | 'flat' | 'plugin'
export type SkillStatus = 'enabled' | 'disabled' | 'invalid' | 'shadowed'

export interface SkillProvenance {
  kind: 'marketplace-plugin' | 'marketplace-skill'
  source: string
  pluginId?: string
  commit?: string
  path?: string
  edited?: boolean
}

export interface RootInfo {
  key: string
  label: string
  path: string
  scope: SkillScope
  rank: number
  writable: boolean
  external: boolean
  enabled: boolean
  exists: boolean
  count: number
  /** Links in this folder to skills of the shared folder, which are listed there. */
  linked: number
}

export interface SkillItem {
  id: string
  name: string
  declaredName?: string
  description: string
  whenToUse?: string
  path: string
  folder: string
  rootKey: string
  rootLabel: string
  scope: SkillScope
  kind: SkillKind
  status: SkillStatus
  enabled: boolean
  sourceEnabled: boolean
  writable: boolean
  external: boolean
  shadowedBy?: string
  error?: string
  invocation: {
    modelInvocable: boolean
    userInvocable: boolean
  }
  descriptionTokens: number
  /** Keys of the other sources that link to this skill. */
  linkedFrom?: string[]
  provenance?: SkillProvenance
}

export interface SkillDetail extends SkillItem {
  body: string
  raw: string
  frontmatter: Record<string, unknown>
  files: string[]
  bodyTokens: number
}

export interface TrashItem {
  id: string
  name: string
  rootKey: string
  rootLabel: string
  scope: SkillScope
  workspace?: string
  originalPath: string
  deletedAt: string
  description: string
}

export interface WorkspaceInfo {
  path: string
  label: string
}

export interface SummaryStats {
  total: number
  active: number
  activePromptTokens: number
  manualOnly: number
  disabled: number
  invalid: number
  shadowed: number
}

/** The settings file is there, but cannot be read. */
export interface StateProblem {
  file: string
  reason: string
  /** The settings read before are in use. Otherwise every source is off, and changes are refused. */
  lastKnown: boolean
}

export interface ManagerStateView {
  scope: SkillScope
  workspace?: string
  workspaces: WorkspaceInfo[]
  roots: RootInfo[]
  skills: SkillItem[]
  summary: SummaryStats
  trashCount: number
  entryLocation: EntryLocation
  marketplaceAvailable: boolean
  marketplaceDisabledSkills: string[]
  stateProblem?: StateProblem
}

export interface ManagerStateFile {
  version: 1
  disabledSkills: string[]
  disabledSources: string[]
  /** Sources of OPT_IN_SOURCES that the user turned on. */
  enabledSources: string[]
  entryLocation: EntryLocation
}

export interface UploadFilePayload {
  path: string
  contentBase64: string
}

export interface ImportRequest {
  rootKey: string
  workspace?: string
  kind: 'file' | 'folder' | 'zip'
  name?: string
  files?: UploadFilePayload[]
  zipBase64?: string
}

export interface CreateSkillRequest {
  rootKey: string
  workspace?: string
  name: string
  description: string
  body: string
  modelInvocable?: boolean
  userInvocable?: boolean
}

/* ── Skills of `npx skills` ── */

/** A skill in the lock file of `npx skills`. */
export interface NpxSkill {
  name: string
  source: string
  /** The files differ from the lock file. Known only for projects. */
  edited: boolean
  path: string
  /** `path`, and where the apps read it. */
  folders: string[]
  /** Names of the apps that have it. */
  apps: string[]
}

export interface NpxApp {
  id: string
  name: string
  /** Reads the shared folder, so it needs no link. */
  shared: boolean
}

export interface NpxPreview {
  available: { name: string; description: string }[]
  /** Names that the engine cannot read. */
  unusable: string[]
  apps: NpxApp[]
}

export interface NpxAddResult {
  installed: string[]
  failed: { name: string; error: string }[]
}

export interface NpxRemoveResult {
  removed: string
  apps: string[]
}

/* ── Optional Cordis bridge contract with @bundsh/marketplace ── */

export interface BridgeCatalogPlugin {
  id: string
  name: string
  marketplace: string
  description: string
  version?: string
  installed: boolean
}

export interface BridgeCatalog {
  name: string
  source: string
  updated: string
  commit?: string
  plugins: BridgeCatalogPlugin[]
}

export interface BridgeMcpServer {
  name: string
  state: string
  error?: string
}

export interface BridgeInstalledPlugin {
  id: string
  name: string
  marketplace: string
  version?: string
  commit: string
  digest: string
  enabled: boolean
  approved: boolean
  /** Its MCP servers may run, but only in the Linux VM, and no hooks. */
  vm?: boolean
  skills: { name: string; description: string; modelInvocable: boolean; userInvocable: boolean; path: string }[]
  programs: string[]
  servers: BridgeMcpServer[]
  leftOut: string[]
}

export interface BridgeManagedSkill {
  name: string
  source: string
  path: string
  commit: string
  digest: string
  edited: boolean
}

export interface MarketplaceSnapshot {
  catalogs: BridgeCatalog[]
  plugins: BridgeInstalledPlugin[]
  skills: BridgeManagedSkill[]
  disabledSkills: string[]
}

export interface PluginPreview {
  id: string
  commit: string
  digest: string
  skills: string[]
  programs: string[]
  leftOut: string[]
  needsApproval: boolean
  alreadyApproved: boolean
  /** What was approved already counts only in the Linux VM. */
  inVm?: boolean
  /** The user can choose the Linux VM for it. */
  vmOffered?: boolean
}

export interface MarketplaceBridge {
  snapshot(): MarketplaceSnapshot
  onChange(listener: () => void): () => void
  setSkillDisabled(name: string, disabled: boolean): Promise<void>
  addCatalog(from: string, cwd: string, signal: AbortSignal): Promise<{ name: string; count: number; skipped: { name: string; reason: string }[] }>
  updateCatalog(name: string | undefined, cwd: string, signal: AbortSignal): Promise<{ results: { name: string; ok: boolean; message: string }[] }>
  removeCatalog(name: string): Promise<void>
  previewPlugin(id: string, signal: AbortSignal, options?: { refreshCatalog?: boolean }): Promise<PluginPreview>
  installPlugin(id: string, options: { mode: 'all' | 'vm' | 'text-only'; expectedDigest?: string; upgrade?: boolean }, signal: AbortSignal): Promise<{
    id: string
    commit: string
    digest: string
    approved: boolean
    skills: string[]
    programs: string[]
    leftOut: string[]
    /** An upgrade found the files that were there. `approved` can have changed all the same. */
    upToDate?: boolean
  }>
  uninstallPlugin(id: string): Promise<void>
  setPluginEnabled(id: string, enabled: boolean): Promise<void>
  addSkills(from: string, names: string[] | 'all' | undefined, cwd: string, signal: AbortSignal): Promise<{
    commit: string
    available: { name: string; description: string }[]
    installed: { name: string; status: string; error?: string }[]
    problems: string[]
    needsSelection: boolean
  }>
  updateSkills(name: string | undefined, signal: AbortSignal): Promise<{
    results: { name: string; status: 'updated' | 'up-to-date' | 'missing' | 'edited' | 'error'; message: string }[]
  }>
  removeSkill(name: string, force?: boolean): Promise<{ removed: boolean; needsConfirm?: boolean; message: string }>
}
