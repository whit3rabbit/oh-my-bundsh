/** The language in which the questions of this plugin are asked. */
import type { Context } from '@deepseek-ai/cordis'
import { de, en, es, fr, ja, pt, ru, zh, type Key } from './locales.ts'

export type Say = (key: Key, params?: Readonly<Record<string, string | number>>) => string

const TABLES: Readonly<Record<string, Record<Key, string>>> = { zh, ja, es, fr, de, ru, pt, en }

interface SettingsView { describe(options: { redactSecrets: true }): readonly { ns: string; value?: unknown }[] }

/** One pass, so that a name in `params` that looks like a placeholder stays as it is. */
const sayIn = (table: Record<Key, string>): Say => (key, params = {}) =>
  table[key].replace(/\{(\w+)\}/gu, (whole, name: string) => Object.hasOwn(params, name) ? String(params[name]) : whole)

export const inEnglish: Say = sayIn(en)

/** What the user chose under Settings > General > Language. Without a choice the page follows the browser, which is not known here, so the language of the system counts. */
export function sayFor(ctx: Context): Say {
  let chosen: unknown
  try {
    const settings = (ctx.get as (name: string) => unknown)('settings') as SettingsView | undefined
    chosen = (settings?.describe({ redactSecrets: true }).find(({ ns }) => ns === 'locale')?.value as { preference?: unknown } | undefined)?.preference
  } catch (error) { ctx.logger.debug(`language: ${String(error)}`) }
  const { BUNDSH_LANG, LC_ALL, LANG } = process.env
  const tag = typeof chosen === 'string' ? chosen : BUNDSH_LANG || LC_ALL || LANG || 'en'
  const language = tag.toLowerCase().split(/[-_.]/u)[0] as string
  return sayIn(Object.hasOwn(TABLES, language) ? TABLES[language] as Record<Key, string> : en)
}
