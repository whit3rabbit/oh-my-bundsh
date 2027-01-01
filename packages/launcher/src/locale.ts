/**
 * The launcher's own words: English by default, Simplified Chinese when the
 * system says so, or when BUNDSH_LANG names Chinese. The engine's output has
 * the Language setting of the Web UI; these are only the lines around it, and
 * the ones of the plugin commands. One line has both wordings side by side at
 * the place that prints it, so a reader of the source sees both.
 */

const ZH = /^zh(?:[_-]|$)/iu.test(process.env.BUNDSH_LANG ?? process.env.LC_ALL ?? process.env.LANG ?? '')

/** The English and the Chinese wording of one message. The English is what it always said. */
export function t(en: string, zh: string): string {
  return ZH ? zh : en
}

/** Whether the launcher prints Chinese, so callers can pick data wording, such as a plugin list row. */
export function zhUser(): boolean {
  return ZH
}
