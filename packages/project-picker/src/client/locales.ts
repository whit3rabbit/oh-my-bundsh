/**
 * UI copy for `@bundsh/project-picker`: zh first, then en typed to its keys,
 * then ja, es, fr, de, ru and pt with the same keys. The client apply registers
 * all eight into the host's locale service (`ctx.locale`), so the Language
 * setting switches the row live. Without the service — the tests, standalone
 * compositions — `t()` reads the browser language, English by default. A key a
 * language lacks falls back to English, like the host's own chain.
 */

export const NS = 'bundsh-project-picker'

export const zh = {
  button: '无项目',
  hintIdle: '在不属于任何项目的空文件夹中工作。',
  hintActive: '此会话不属于任何项目。它的文件存放在 {path}。',
  failed: '无法创建工作文件夹：{reason}',
}

export const ja: Record<Key, string> = {
  button: 'プロジェクトなし',
  hintIdle: 'プロジェクトに属さない空のフォルダーで作業します。',
  hintActive: 'このセッションはどのプロジェクトにも属していません。ファイルは {path} に保存されます。',
  failed: '作業フォルダーを作成できませんでした：{reason}',
}

export const es: Record<Key, string> = {
  button: 'Sin proyecto',
  hintIdle: 'Trabaja sin proyecto, en una carpeta vacía.',
  hintActive: 'Esta sesión no pertenece a ningún proyecto. Sus archivos van a {path}.',
  failed: 'Sin carpeta donde trabajar: {reason}',
}

export const fr: Record<Key, string> = {
  button: 'Aucun projet',
  hintIdle: 'Travaillez sans projet, dans un dossier vide.',
  hintActive: 'Cette session n\u2019appartient à aucun projet. Ses fichiers vont dans {path}.',
  failed: 'Impossible de créer le dossier de travail : {reason}',
}

export const de: Record<Key, string> = {
  button: 'Kein Projekt',
  hintIdle: 'Arbeite ohne Projekt, in einem leeren Ordner.',
  hintActive: 'Diese Sitzung gehört zu keinem Projekt. Ihre Dateien kommen nach {path}.',
  failed: 'Kein Ordner zum Arbeiten: {reason}',
}

export const ru: Record<Key, string> = {
  button: 'Без проекта',
  hintIdle: 'Работайте без проекта, в пустой папке.',
  hintActive: 'Эта сессия не принадлежит ни одному проекту. Её файлы идут в {path}.',
  failed: 'Нет папки для работы: {reason}',
}

export const pt: Record<Key, string> = {
  button: 'Sem projeto',
  hintIdle: 'Trabalhe sem projeto, em uma pasta vazia.',
  hintActive: 'Esta sessão não pertence a nenhum projeto. Os arquivos dela vão para {path}.',
  failed: 'Sem pasta onde trabalhar: {reason}',
}

export type Key = keyof typeof zh

export const en: Record<Key, string> = {
  button: 'No project',
  hintIdle: 'Work without a project, in an empty folder.',
  hintActive: 'This session belongs to no project. Its files go to {path}.',
  failed: 'No folder to work in: {reason}',
}

interface LocaleService {
  register(ns: string, dicts: Record<string, Record<string, string>>): () => void
  bind(ns: string): (key: string, params?: Record<string, string | number>) => string
}

/** `{name}` placeholders, without expanding `$&` and friends in a value. */
function fill(text: string, params?: Record<string, string | number>): string {
  if (params === undefined) return text
  let out = text
  for (const [name, value] of Object.entries(params)) out = out.replaceAll(`{${name}}`, () => String(value))
  return out
}

/** English by default, or the browser's language when we ship it. */
function activeLanguage(): string {
  const language = typeof navigator !== 'undefined' ? navigator.language : undefined
  return (language ?? 'en').toLowerCase()
}

const DICTS: Record<string, Record<Key, string>> = { zh, ja, es, fr, de, ru, pt, en }

function fallback(key: Key, params?: Record<string, string | number>): string {
  const id = activeLanguage()
  const base = id.split('-')[0] ?? 'en'
  return fill((DICTS[base] ?? en)[key] ?? key, params)
}

/**
 * Register the dictionaries and return `t()`. With the host's locale service,
 * `t` is its bound function, so the Language setting switches the row live.
 * Without it, `t` reads the browser language.
 */
export function localeOf(ctx: {
  locale?: LocaleService
  effect?: (task: () => () => void, name: string) => unknown
}): (key: Key, params?: Record<string, string | number>) => string {
  const service = ctx.locale
  if (service === undefined) return fallback
  ctx.effect?.(() => service.register(NS, DICTS), `${NS}: locale`)
  const host = service.bind(NS)
  return (key, params) => fill(host(key, params), params)
}
