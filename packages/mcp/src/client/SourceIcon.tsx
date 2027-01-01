/** The logo of an app. Always beside its name, so screen readers skip it. */
import { LOGOS } from './source-icons.ts'
import css from './McpPage.module.css'

export function SourceIcon({ app, label }: { app: string; label: string }) {
  const logo = LOGOS[app]
  if (logo === undefined) return <span className={css.letter} aria-hidden="true">{label.charAt(0)}</span>
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="currentColor" fillRule="evenodd" aria-hidden="true">
      {logo.map(path => <path key={path} d={path} clipRule="evenodd" />)}
    </svg>
  )
}
