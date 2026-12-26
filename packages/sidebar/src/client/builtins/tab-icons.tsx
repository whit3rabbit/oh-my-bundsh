/**
 * The built-in tab glyphs, in color.
 *
 * Every built-in tab type and the incoming 8th (changes) declare their icon
 * here, so the three surfaces that draw a tab's glyph — the bottom workbench's
 * tab strip, the native right Sidebar's guide capsules and its tab chips — all
 * read the same colorful glyph from `descriptor.icon`.
 *
 * Each glyph draws in `currentColor`; its wrapper supplies a skin-owned
 * token. Files uses the host's folder artwork, matching Local files.
 * Collection rows retain
 * their separate layered artwork. `tests/theme.spec.ts` guards the palette.
 */
import type { ReactNode } from 'react'
import { FileTypeIcon } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  VscCommentDiscussion,
  VscGitCommit,
  VscLayers,
  VscTerminal,
} from 'react-icons/vsc'
import styles from './tab-icons.module.css'
/** The styled wrapper classes; typed so a renamed rule fails the build. */
const css = styles as Record<'files' | 'changes' | 'tasks' | 'sidechat' | 'terminal', string>

/** One tab type's glyph, sized by the caller's surface (14px in a strip). */
export type TabIcon = (size: number) => ReactNode

/** Surround a glyph with the class that hands it its token-driven color. */
function themed(className: string, glyph: ReactNode): ReactNode {
  return <span className={className}>{glyph}</span>
}

/** Match the Local files source and the host's folder artwork. */
export const filesTabIcon: TabIcon = size => themed(css.files, <FileTypeIcon kind="folder" size={size} />)

/** Changes / diff: the commit glyph, green like the diff affordances. */
export const changesTabIcon: TabIcon = size =>
  themed(css.changes, <VscGitCommit size={size} />)

/**
 * Tasks (subagents and background jobs) — the live-activity amber. The glyph
 * is layered sheets, not a checklist: this page lists RUNNING work (subagent
 * sessions plus the host's background jobs), not a to-do list.
 */
export const tasksTabIcon: TabIcon = size =>
  themed(css.tasks, <VscLayers size={size} />)

/** Side chat — the conversational/secondary accent. */
export const sidechatTabIcon: TabIcon = size =>
  themed(css.sidechat, <VscCommentDiscussion size={size} />)

/**
 * Terminal — primary ink, the shell is text. Rendered one step down from the
 * strip's 14px: the VSCodicon terminal is a wide filled rectangle and read
 * heavier than its neighbours at full size.
 */
export const terminalTabIcon: TabIcon = size =>
  themed(css.terminal, <VscTerminal size={Math.max(10, Math.round(size * 0.85))} />)
