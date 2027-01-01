/** Shows what the servers list now beside what is saved. Only what the user ticks here is written. */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ClientRemote, ConfigFormsDescribe, DshPrimitives, SettingsNamespaceView } from './dsh-types.ts'
import { ENDPOINTS_NS, formatTokensShort, type EditableModel } from './filter.ts'
import { trOf, type Translate } from './locales.ts'
import { ModelPrice } from './ModelPrice.tsx'
import {
  addedKey,
  applyDiff,
  changedKey,
  diffModels,
  missingKey,
  savedModels,
  saveModelsOp,
  type ModelDiff,
  type NewModelRules,
  type RefreshAnswer,
} from './refresh.ts'

export interface RefreshResult {
  readonly id: string
  readonly displayName: string
  readonly newModels: NewModelRules
  readonly answer: RefreshAnswer
}

export interface RefreshViewProps {
  readonly ui: DshPrimitives
  readonly remote: ClientRemote
  readonly configForms: ConfigFormsDescribe
  /** The framework's `t` seat, handed down from the page. */
  readonly t?: Translate
  readonly results: readonly RefreshResult[]
  readonly onClose: () => void
  readonly onSaved: (message: string) => void
}

interface Review extends RefreshResult {
  readonly saved: readonly EditableModel[]
  readonly diff: ModelDiff
}

/** The page's own words that its ask carried, translated here; a server's error passes as it is. */
function localError(text: string, tr: Translate): string {
  const seconds = /^No answer after (\d+) seconds\.$/u.exec(text)
  if (seconds !== null) return tr('noAnswer', { seconds: seconds[1]! })
  return text
}

const NOTHING: ReadonlySet<string> = new Set()

function reviewOf(results: readonly RefreshResult[], row: SettingsNamespaceView | undefined): Review[] {
  return results.flatMap((result) => {
    const saved = savedModels(row, result.id)
    // Removed while its server was being asked.
    if (!saved) return []
    const served = 'served' in result.answer ? result.answer.served : []
    return [{ ...result, saved, diff: diffModels(saved, served, result.newModels) }]
  })
}

function modelLabel({ id, name }: EditableModel): string {
  return name ? `${name} (${id})` : id
}

export function RefreshView({ ui, remote, configForms, t, results, onClose, onSaved }: RefreshViewProps) {
  // A composition without a `t` seat (the tests) reads English.
  const tr = useMemo(() => trOf(t), [t])
  // The lists and the revision come from one snapshot, so a change made elsewhere since then is refused, not overwritten.
  const [{ reviews, revision }] = useState(() => {
    const row = configForms.getSnapshot().view?.namespaces.find(n => n.ns === ENDPOINTS_NS)
    return { reviews: reviewOf(results, row), revision: row?.revision }
  })
  const [ticked, setTicked] = useState<Readonly<Record<string, ReadonlySet<string>>>>({})
  const [saving, setSaving] = useState<boolean>(false)
  const [error, setError] = useState<string | undefined>()

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || saving) return
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [saving, onClose])

  const tickedFor = (id: string): ReadonlySet<string> => ticked[id] ?? NOTHING
  const chosen = reviews.filter(review => tickedFor(review.id).size > 0)

  const toggle = (id: string, key: string): void => {
    setError(undefined)
    setTicked((prev) => {
      const next = new Set(prev[id])
      if (!next.delete(key)) next.add(key)
      return { ...prev, [id]: next }
    })
  }

  const handleSave = async (): Promise<void> => {
    setError(undefined)
    const lists = chosen.map(review => ({ review, models: applyDiff(review.saved, review.diff, tickedFor(review.id)) }))
    const emptied = lists.find(({ models }) => models.length === 0)
    if (emptied) {
      setError(tr('keepOneModel', { name: emptied.review.displayName }))
      return
    }
    setSaving(true)
    try {
      const written = await remote.settings.mutate(ENDPOINTS_NS, lists.map(({ review, models }) => saveModelsOp(review.id, models)), revision)
      if (!written.ok) {
        // The revision stays the old one: saving again must not overwrite what was not compared.
        throw new Error(written.error.code === 'settings/conflict'
          ? tr('errConflictRefresh')
          : written.error.message)
      }
      configForms.acceptView(written.value)
      onSaved(tr('modelsSavedToast', { names: chosen.map(review => review.displayName).join(', ') }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      setSaving(false)
    }
  }

  const group = (review: Review, title: string, hint: string, rows: readonly { key: string; text: ReactNode; title: string; model?: string }[]) => rows.length > 0 && (
    <div className="bpv-field" role="group" aria-label={tr('groupAria', { title, name: review.displayName })}>
      <span className="bpv-label">{title} ({rows.length})</span>
      <p className="bpv-hint">{hint}</p>
      <div className="bpv-model-list">
        {rows.map(row => (
          <div key={row.key} className="bpv-model-item">
            <label className="bpv-model-row">
              <input
                type="checkbox"
                checked={tickedFor(review.id).has(row.key)}
                disabled={saving}
                onChange={() => toggle(review.id, row.key)}
              />
              <span className="bpv-model-id" title={row.title}>{row.text}</span>
              {row.model !== undefined && <ModelPrice about={review.newModels.about} model={row.model} t={t} />}
            </label>
          </div>
        ))}
      </div>
    </div>
  )

  const body = (review: Review): ReactNode => {
    const { answer, saved, diff } = review
    if ('error' in answer) return <div className="bpv-banner bpv-banner-err">{localError(answer.error, tr)}</div>
    if (answer.served.length === 0) return <p className="bpv-hint">{tr('servedEmpty')}</p>
    if (diff.added.length + diff.changed.length + diff.missing.length === 0) return <p className="bpv-hint">{tr('upToDate')}</p>
    return (
      <>
        {saved.length === 0 && (
          <p className="bpv-hint">{tr('noListSaved')}</p>
        )}
        {group(review, tr('groupNew'), tr('groupNewHint'), diff.added.map(model => ({
          key: addedKey(model.id), title: model.id, text: modelLabel(model), model: model.id,
        })))}
        {group(review, tr('groupChanged'), tr('groupChangedHint'), diff.changed.map(change => ({
          key: changedKey(change),
          title: change.id,
          text: `${change.id}: ${change.field === 'contextWindow' ? tr('limitContext') : tr('limitMaxOutput')} ${formatTokensShort(change.saved) || tr('notSet')} → ${formatTokensShort(change.served)}`,
        })))}
        {group(review, tr('groupMissing'), tr('groupMissingHint'), diff.missing.map(model => ({
          key: missingKey(model.id), title: model.id, text: modelLabel(model),
        })))}
      </>
    )
  }

  return (
    <section className="bpv-detail">
      <div className="bpv-back-bar">
        <button type="button" className="bpv-back-btn" disabled={saving} onClick={onClose}>
          <span aria-hidden="true">←</span>
          <span>{tr('back')}</span>
        </button>
      </div>
      <h2 className="bpv-detail-title">{tr('refreshModelsTitle')}</h2>
      {reviews.map(review => (
        <div key={review.id} className="bpv-section bpv-refresh">
          <div className="bpv-section-head">
            <h3 className="bpv-section-title">{review.displayName}</h3>
          </div>
          {body(review)}
        </div>
      ))}
      {reviews.length === 0 && <p className="bpv-hint">{tr('providerGone')}</p>}
      {error && <div className="bpv-banner bpv-banner-err" role="alert">{error}</div>}
      <div className="bpv-action-bar">
        <span className="bpv-hint">{tr('onlyTickedHint')}</span>
        <div className="bpv-footer-right">
          <ui.Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
            {tr('cancel')}
          </ui.Button>
          <ui.Button variant="primary" size="sm" disabled={saving || chosen.length === 0} onClick={() => void handleSave()}>
            {saving ? tr('saving') : tr('save')}
          </ui.Button>
        </div>
      </div>
    </section>
  )
}
