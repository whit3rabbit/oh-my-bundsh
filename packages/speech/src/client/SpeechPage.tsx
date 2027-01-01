/** Settings > Speech: the language that is spoken, and the models for all languages. */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { megabytes, MODELS, type ModelState } from '../shared.ts'
import type { Key } from './locales.ts'
import { isInstalled, languages, namesIn } from './names.ts'
import type { LocaleState, SpeechStore } from './store.ts'
import css from './SpeechPage.module.css'

export interface SpeechPageInjected {
  readonly store: SpeechStore
  readonly locale: LocaleState
  readonly t: (key: Key, params?: Record<string, string | number>) => string
}

export function SpeechPage({ store, locale, t }: PropsRuntime<'settings.section'> & SpeechPageInjected) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const active = useSyncExternalStore(useCallback(listener => locale.subscribe(listener), [locale]), () => locale.getSnapshot().active)
  const nameOf = useMemo(() => namesIn(active), [active])
  const [error, setError] = useState<string>()
  useEffect(() => { void store.refresh() }, [store])

  const { state } = snapshot
  const all = languages(nameOf, active)
  const list = new Intl.ListFormat([active, 'en'], { type: 'unit', style: 'short' })
  const rows = Object.entries(MODELS).map(([id, { bytes, languages: own }]) => ({
    id, size: megabytes(bytes), names: list.format(all.filter(tag => Object.hasOwn(own, tag)).map(nameOf)), model: state?.models[id] ?? { state: 'missing' } as ModelState,
  }))
  const order = new Intl.Collator([active, 'en']).compare
  rows.sort((a, b) => order(a.names, b.names))

  const choose = async (language: string): Promise<void> => {
    setError(undefined)
    try {
      await store.choose(language)
    } catch (cause) {
      setError(t('notSaved', { reason: cause instanceof Error ? cause.message : String(cause) }))
    }
  }

  const row = ({ id, size, names, model }: typeof rows[number]) => (
    <li key={id} className={css.model} data-model={id}>
      <div className={css.about}>
        <span>{names}</span>
        <span className={css.hint}>
          {model.received !== undefined ? t('progress', { done: megabytes(model.received), size })
            : model.state === 'included' ? t('included', { size })
            : model.state === 'installed' ? t('installed', { size })
            : t('size', { size })}
        </span>
        {model.received !== undefined && <progress className={css.progress} value={model.received} max={MODELS[id]!.bytes} aria-label={t('downloading', { language: names })} />}
        {model.error !== undefined && <span className={css.error} role="alert">{t('downloadFailed', { reason: model.error })}</span>}
      </div>
      {model.received !== undefined
        ? <Button variant="outline" size="sm" aria-label={t('cancelDownload', { language: names })} onClick={() => { void store.cancel(id) }}>{t('cancel')}</Button>
        : model.state === 'missing'
          ? <Button variant="outline" size="sm" aria-label={t('downloadLanguage', { language: names, size, host: state?.host ?? '' })} onClick={() => { void store.download(id) }}>{t('download')}</Button>
          : model.state === 'installed' && <Button variant="ghost" size="sm" aria-label={t('removeLanguage', { language: names })} onClick={() => { void store.remove(id) }}>{t('remove')}</Button>}
    </li>
  )

  const options = (tags: string[]) => tags.map(tag => <option key={tag} value={tag}>{nameOf(tag)}</option>)
  const isHere = ({ model }: typeof rows[number]): boolean => model.state !== 'missing'
  return (
    <div className={css.section}>
      <h2 className={css.title}>{t('title')}</h2>
      <p className={css.intro}>{t('intro')}</p>
      <p className={css.intro}>{t('privacy')}</p>
      {snapshot.failed && <p className={css.error} role="alert">{t('loadError')}</p>}
      {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      {state !== undefined && (
        <>
          <div className={css.field}>
            <label className={css.label} htmlFor="bundsh-speech-language">{t('language')}</label>
            <select id="bundsh-speech-language" className={css.select} value={state.language} onChange={(event) => { void choose(event.currentTarget.value) }}>
              <option value="">{t('pageLanguage', { language: nameOf(snapshot.pageLanguage) })}</option>
              <optgroup label={t('groupInstalled')}>{options(all.filter(tag => isInstalled(snapshot, tag)))}</optgroup>
              <optgroup label={t('groupMissing')}>{options(all.filter(tag => !isInstalled(snapshot, tag)))}</optgroup>
            </select>
          </div>
          <div className={css.status} role="status">{!isInstalled(snapshot, snapshot.language) && <p className={css.hint}>{t('chosenMissing', { language: nameOf(snapshot.language) })}</p>}</div>
          <h3 className={css.label}>{t('models')}</h3>
          <p className={css.hint}>{t('modelsHint', { host: state.host })}</p>
          {/* Two lists, so that the installed ones are found at once. */}
          {rows.some(isHere) && <ul className={css.models}>{rows.filter(isHere).map(row)}</ul>}
          <ul className={css.models}>{rows.filter(entry => !isHere(entry)).map(row)}</ul>
        </>
      )}
    </div>
  )
}
