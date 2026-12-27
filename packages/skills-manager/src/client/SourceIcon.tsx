/** The logo of the app that a skill comes from. Always beside its name, so screen readers skip it. */
import { LOGOS } from './source-icons.ts'

/** Sources that are not an app: this one's own folder, the shared one and the marketplace. */
const GLYPHS: Record<string, readonly string[]> = {
  dsh: ['M8 1.75 13.5 4.8v6.4L8 14.25 2.5 11.2V4.8L8 1.75Z', 'M2.5 4.8 8 7.85l5.5-3.05', 'M8 7.85v6.4'],
  agents: ['M8 5.6a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', 'M3.6 14.2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', 'M12.4 14.2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', 'M7 5.4 4.6 10.4M9 5.4l2.4 5M5.6 12.2h4.8'],
  marketplace: ['M2.5 6.5V13.5h11V6.5', 'M1.75 6.5 3.25 2.5h9.5l1.5 4Z', 'M6.25 13.5V9.75h3.5v3.75'],
}

export function SourceIcon({ source, label, size = 16 }: { source: string; label: string; size?: number }) {
  const key = source.replace(/^project-/u, '')
  const logo = LOGOS[key]
  const glyph = GLYPHS[key]
  if (logo) {
    return (
      <svg className="bsm-icon" data-source={key} viewBox="0 0 24 24" width={size} height={size} fill="currentColor" fillRule="evenodd" aria-hidden="true">
        {logo.map(d => <path key={d} d={d} clipRule="evenodd" />)}
      </svg>
    )
  }
  if (glyph) {
    return (
      <svg className="bsm-icon" data-source={key} viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.35} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {glyph.map(d => <path key={d} d={d} />)}
      </svg>
    )
  }
  return (
    <span className="bsm-icon bsm-icon-letter" data-source={key} style={{ width: size, height: size, fontSize: Math.round(size * 0.62) }} aria-hidden="true">
      {label.replace(/^Project /u, '').charAt(0).toUpperCase()}
    </span>
  )
}
