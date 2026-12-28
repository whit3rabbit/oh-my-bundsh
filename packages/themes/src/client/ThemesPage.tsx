/** Settings → Themes: choose, import, export and delete themes. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import template from '../../template/theme.json'
import type { Preview, State, ThemeCard } from '../library.ts'
import type { Compiled } from '../palette.ts'
import { api, type ThemeFile } from './api.ts'
import type { DshPrimitives } from './dsh-types.ts'

/** What the page does to the app around it. */
export interface Stage {
  /** The theme in use, which the page shows from now on. */
  use(compiled: Compiled | null): void
  /** Shows another theme until the next call. `undefined` goes back to the one in use. */
  preview(compiled: Compiled | undefined): void
}

const message = (error: unknown): string => error instanceof Error ? error.message : String(error)

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => { URL.revokeObjectURL(url) }, 10_000)
}

function Picture({ swatches }: { swatches: ThemeCard['swatches'] }) {
  return (
    <span className="bth-picture" aria-hidden="true">
      {(['light', 'dark'] as const).map((mode) => {
        const [background, surface, accent, text] = swatches[mode] ?? []
        return background && (
          <span key={mode} className="bth-half" style={{ background }}>
            <span className="bth-line" style={{ background: text }} />
            <span className="bth-panel" style={{ background: surface }} />
            <span className="bth-dot" style={{ background: accent }} />
          </span>
        )
      })}
    </span>
  )
}

const ENGINE: ThemeCard['swatches'] = { light: ['#ffffff', '#f3f4f6', '#0f1115', '#0f1115'], dark: ['#151517', '#26272b', '#f9fafb', '#f9fafb'] }

function Card({ name, by, swatches, used, busy, onPick, children }: {
  name: string; by: string; swatches: ThemeCard['swatches']; used: boolean; busy: boolean; onPick: () => void; children?: ReactNode
}) {
  return (
    <li className={used ? 'bth-card bth-card-on' : 'bth-card'}>
      <button type="button" className="bth-pick" aria-pressed={used} disabled={busy} onClick={onPick}>
        <Picture swatches={swatches} />
        <span className="bth-name"><span>{name}</span>{used && <span className="bth-use">In use</span>}</span>
        <span className="bth-by">{by}</span>
      </button>
      {children && <div className="bth-more">{children}</div>}
    </li>
  )
}

const modesOf = ({ modes }: ThemeCard): string => modes.length === 2 ? 'Light and dark' : modes[0] === 'dark' ? 'Dark only' : 'Light only'

function describe(card: ThemeCard): string {
  const by = card.author ? `By ${card.author}` : card.origin === 'plugin' ? 'From a plugin' : 'Yours'
  return card.modes.length === 2 ? by : `${by} · ${modesOf(card)}`
}

function ImportDialog({ ui, stage, onDone, onClose }: { ui: DshPrimitives; stage: Stage; onDone: (saved: ThemeCard, use: boolean) => Promise<void>; onClose: () => void }) {
  const [pasted, setPasted] = useState('')
  const [files, setFiles] = useState<ThemeFile[]>([])
  const [found, setFound] = useState<Preview>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Only the answer to the newest question counts, and none after the dialog was closed.
  const turn = useRef(0)
  useEffect(() => () => { turn.current++; stage.preview(undefined) }, [stage])

  const inspect = async (next: ThemeFile[]): Promise<void> => {
    const mine = ++turn.current
    setFiles(next)
    setFound(undefined)
    setError('')
    setBusy(true)
    try {
      const preview = await api.inspect(next)
      if (mine !== turn.current) return
      setFound(preview)
      stage.preview(preview.compiled)
    } catch (problem) {
      if (mine !== turn.current) return
      stage.preview(undefined)
      setError(message(problem))
    }
    setBusy(false)
  }
  const save = async (use: boolean): Promise<void> => {
    setBusy(true)
    setError('')
    try {
      await onDone(await api.save(files), use)
    } catch (problem) {
      setError(message(problem))
      setBusy(false)
    }
  }

  return (
    <ui.Modal
      open
      onClose={onClose}
      title="Import a theme"
      closeLabel="Close"
      footer={(
        <div className="bth-footer">
          <ui.Button variant="ghost" onClick={onClose}>Cancel</ui.Button>
          <ui.Button variant="secondary" disabled={!found || busy} onClick={() => void save(false)}>{found?.replaces ? 'Replace' : 'Save'}</ui.Button>
          <ui.Button variant="primary" disabled={!found || busy} onClick={() => void save(true)}>{found?.replaces ? 'Replace and use' : 'Save and use'}</ui.Button>
        </div>
      )}
    >
      <div className="bth-form">
        <p>Colors and corner sizes are taken from the file. Wallpapers, fonts, layouts and scripts are not.</p>
        <label>
          Theme file: theme.json or .omd-skin.json, or the skin.json and skin.css of a skin together
          <input
            type="file"
            multiple
            accept=".json,.css,application/json,text/css"
            onChange={(event) => {
              const chosen = [...event.currentTarget.files ?? []]
              if (chosen.length === 0) return
              void Promise.all(chosen.map(async file => ({ name: file.name, text: await file.text() })))
                .then(inspect, (problem: unknown) => { setError(message(problem)) })
            }}
          />
        </label>
        <label>
          Or paste its text
          <textarea
            className="bth-text"
            spellCheck={false}
            value={pasted}
            onChange={(event) => {
              setPasted(event.currentTarget.value)
              if (found !== undefined) {
                setFound(undefined)
                stage.preview(undefined)
              }
              if (error) setError('')
            }}
          />
        </label>
        <div><ui.Button variant="secondary" size="sm" disabled={!pasted.trim() || busy} onClick={() => void inspect([{ name: 'Pasted theme', text: pasted }])}>Preview the text</ui.Button></div>
        {error && <div className="bth-error" role="alert">{error}</div>}
        {found && (
          <div className="bth-found" role="status">
            <Picture swatches={found.card.swatches} />
            <div>
              <strong>{found.card.name}</strong>
              <p className="bth-by">{[found.source, modesOf(found.card), found.card.license && `License: ${found.card.license}`].filter(Boolean).join(' · ')}</p>
              <ul className="bth-notes">
                {found.replaces && <li>This replaces your theme with the same id.</li>}
                {found.notes.map(note => <li key={note}>{note}</li>)}
              </ul>
            </div>
          </div>
        )}
      </div>
    </ui.Modal>
  )
}

export function ThemesPage({ ui, stage }: { ui: DshPrimitives; stage: Stage }) {
  const [state, setState] = useState<State>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<{ kind: 'import' } | { kind: 'export' | 'delete'; card: ThemeCard }>()

  const act = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setError('')
    try { await work() } catch (problem) { setError(message(problem)) }
    setBusy(false)
  }
  const load = async (): Promise<void> => {
    const next = await api.state()
    setState(next)
    stage.use(next.active)
  }
  useEffect(() => { void act(load) }, [])

  const pick = (id: string | null) => act(async () => {
    const { active } = await api.select(id)
    stage.use(active)
    setState(before => before && { ...before, selected: id, active })
  })
  const close = (): void => { setDialog(undefined) }

  return (
    <div className="bth-root">
      <header className="bth-header">
        <div>
          <h2 className="bth-title">Themes</h2>
          <p className="bth-subtitle">Colors for the whole app. To switch between light and dark, use Appearance under General.</p>
        </div>
        <div className="bth-actions">
          <ui.Button variant="secondary" size="sm" onClick={() => { download('my-theme.json', `${JSON.stringify(template, null, 2)}\n`) }}>Get template</ui.Button>
          <ui.Button variant="primary" size="sm" onClick={() => { setDialog({ kind: 'import' }) }}>Import</ui.Button>
        </div>
      </header>
      {error && <div className="bth-error" role="alert">{error}</div>}
      {state && (
        <ul className="bth-grid">
          <Card name="Engine default" by="The usual look" swatches={ENGINE} used={state.selected === null} busy={busy} onPick={() => void pick(null)} />
          {state.themes.map(card => (
            <Card key={card.id} name={card.name} by={describe(card)} swatches={card.swatches} used={state.selected === card.id} busy={busy} onPick={() => void pick(card.id)}>
              <ui.Button variant="ghost" size="sm" disabled={busy} onClick={() => { setDialog({ kind: 'export', card }) }}>Export</ui.Button>
              {card.origin === 'user' && <ui.Button variant="ghost" size="sm" disabled={busy} onClick={() => { setDialog({ kind: 'delete', card }) }}>Delete</ui.Button>}
            </Card>
          ))}
        </ul>
      )}

      {dialog?.kind === 'import' && (
        <ImportDialog
          ui={ui}
          stage={stage}
          onClose={close}
          onDone={async (saved, use) => {
            if (use) await api.select(saved.id)
            await load()
            close()
          }}
        />
      )}
      {dialog?.kind === 'export' && (
        <ui.Modal open onClose={close} title={`Export ${dialog.card.name}`} closeLabel="Close">
          <div className="bth-form">
            <p>The bundsh file holds everything and can be edited. The other one is for people who use the DSH Theme plugin.</p>
            <div className="bth-footer">
              {([['dsh-theme-plugin/v1', 'For DSH Theme', 'secondary'], ['bundsh-theme/v1', 'For bundsh', 'primary']] as const).map(([format, label, variant]) => (
                <ui.Button key={format} variant={variant} onClick={() => {
                  const { id } = dialog.card
                  close()
                  void act(async () => {
                    const file = await api.export(id, format)
                    download(file.name, file.text)
                  })
                }}
                >{label}</ui.Button>
              ))}
            </div>
          </div>
        </ui.Modal>
      )}
      {dialog?.kind === 'delete' && (
        <ui.Modal
          open
          onClose={close}
          title={`Delete ${dialog.card.name}?`}
          closeLabel="Close"
          footer={(
            <div className="bth-footer">
              <ui.Button variant="ghost" onClick={close}>Cancel</ui.Button>
              <ui.Button variant="danger" onClick={() => {
                const { id } = dialog.card
                close()
                void act(async () => {
                  await api.remove(id)
                  await load()
                })
              }}
              >Delete</ui.Button>
            </div>
          )}
        >
          <div className="bth-form"><p>The file is deleted from your computer. Export the theme first if you want to keep it.</p></div>
        </ui.Modal>
      )}
    </div>
  )
}
