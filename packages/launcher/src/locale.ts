/**
 * The launcher's own words: English by default, and Simplified Chinese,
 * Japanese, Spanish, French, German, Russian or Portuguese when the system
 * says so, or when BUNDSH_LANG names one. The engine's output has the
 * Language setting of the Web UI; these are only the lines around it, and
 * the ones of the plugin commands. One message holds all its wordings side
 * by side at the place that prints it, so a reader of the source sees them
 * together.
 */

const OTHERS = ['zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt'] as const

type Other = (typeof OTHERS)[number]

// An empty variable counts as unset, as it does for other programs.
const TAG = /^([a-z]{2,3})(?:[_-]|$)/iu.exec(process.env.BUNDSH_LANG || process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || '')?.[1]?.toLowerCase()
const CURRENT: Other | undefined = OTHERS.find(other => other === TAG)

/** The English wording and the others of one message. The English is what it always said. */
export function t(en: string, others: Partial<Record<Other, string>>): string {
  return CURRENT === undefined ? en : others[CURRENT] ?? en
}

/** Which language the launcher prints, so callers can pick data wording, such as a plugin list row. */
export function language(): Other | undefined {
  return CURRENT
}
