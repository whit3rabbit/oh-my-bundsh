/** What the Branch and Last turn views of the Git tab get from the host. No Node types: the browser imports this too. */

export type ReviewCounts = { additions: number, deletions: number } | { binary: true }

/** One file that differs from the merge base. */
export interface BranchFile {
  /** Relative to the root of the repository. */
  path: string
  /** Where a renamed or copied file came from. */
  oldPath?: string
  /** Git's letter, or `?` for a file Git does not track yet. */
  letter: string
  /** Absent for untracked files, which Git does not compare. */
  counts?: ReviewCounts
}

export interface BranchChanges {
  /** Full names of the branches to choose from, the one in use included. */
  bases: string[]
  /** The full name of the branch in use. Absent when there is none to compare with. */
  base?: string
  /** The commit the files are compared with. Absent when both have no commit in common. */
  mergeBase?: string
  root: string
  files: BranchFile[]
  truncated: boolean
}

export interface TurnFile {
  /** Its place in the engine's list, by which the diff is asked for. */
  index: number
  /** Relative to `cwd`, or absolute when it is outside. */
  path: string
  display: string
  counts?: ReviewCounts
  oversized?: true
}

/** The last turn that changed files. */
export interface TurnChanges {
  seq: number
  turn: number
  cwd: string
  files: TurnFile[]
  /** More than `files` holds when the engine cut its list. */
  total: number
}

export interface TurnHunk { oldStart: number, oldLines: number, newStart: number, newLines: number, lines: string[] }

export type TurnFileDiff
  = | { kind: 'text', path: string, before: boolean, after: boolean, hunks: TurnHunk[] }
    | { kind: 'binary' | 'oversized', path: string }

/** Changes put aside with `git stash`. `id` is the commit that holds them. */
export interface GitStash {
  id: string
  /** In milliseconds. */
  time: number
  /** Such as `On main: half done`. */
  message: string
}

/** One file in the folder of a repository's hooks. */
export interface GitHookFile {
  /** Within that folder. */
  path: string
  text: string
  executable: boolean
  /** Whether Git, or Husky for it, may start it. The others can only be used by those. */
  runs: boolean
  /** Where a link leads. `text` is then that of its target. */
  link?: string
}

export interface GitHooks {
  folder: string
  files: GitHookFile[]
  /** Of what is listed here. Allowing it fails if the files changed since. */
  fingerprint: string
  allowed: boolean
  /** Whether the hooks would run in the sandbox. */
  confined: boolean
}

/** Why Git cannot be used on the computer that runs bundsh. */
export interface GitProblem {
  platform: string
  /** Of a Git that is too old. Missing if there is none. */
  version?: string
}
