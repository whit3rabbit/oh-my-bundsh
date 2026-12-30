import type { GitProblem } from '../../shared/review-types.ts'
import { t } from '../locales/index.ts'
import { Notice } from '../ui/index.ts'
import css from './changes.module.css'

/** Of the computer that runs bundsh, which is not always the one with the browser. */
const COMMANDS: Record<string, string> = {
  darwin: 'xcode-select --install',
  win32: 'winget install --id Git.Git -e --source winget',
  linux: 'sudo apt install git',
}

export function GitMissing({ problem: { platform, version } }: { problem: GitProblem }) {
  const command = COMMANDS[platform]
  return (
    <Notice kind="empty" tone="page">
      <div className={css.gitProblem}>{version === undefined ? t('gitMissing') : t('gitTooOld', { version })}</div>
      {/* Installing it once more would not always bring a newer one. */}
      {version !== undefined && <div className={css.hookFolder}>{t('gitUpdate')}</div>}
      {version === undefined && command !== undefined && (
        <>
          <div className={css.hookFolder}>{t(platform === 'linux' ? 'gitInstallLinux' : 'gitInstall')}</div>
          <code className={css.gitCommand}>{command}</code>
        </>
      )}
      <div className={css.hookFolder}>{t('gitInstallRestart')}</div>
    </Notice>
  )
}
