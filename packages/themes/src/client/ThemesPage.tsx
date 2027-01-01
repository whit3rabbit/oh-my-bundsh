/** Settings → Themes: choose, import, export and delete themes. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import template from '../../template/theme.json'
import type { BuiltinAnimation, Choice, Picture } from '../background.ts'
import type { Mode } from '../format.ts'
import type { Active, Preview, State, ThemeCard } from '../library.ts'
import { api, type ThemeFile } from './api.ts'
import { BackgroundSection } from './BackgroundSection.tsx'
import { convert } from './convert.ts'
import type { DshPrimitives } from './dsh-types.ts'

/** What the page does to the app around it. */
export interface Stage {
  /** The theme in use, which the page shows from now on. */
  use(theme: Active): void
  /** Shows another theme until the next call. `undefined` goes back to the one in use. */
  preview(theme: Active | undefined): void
  /** The user's background, whatever the theme is. */
  choose(choice: Choice, animations?: Partial<Record<BuiltinAnimation, Picture>>): void
  mode(): Mode
  onMode(listener: (mode: Mode) => void): () => void
}

/** As in bundle.ts, so that a large file is refused before it is sent. */
const LARGEST_ZIP = 11 * 1024 * 1024

const message = (error: unknown): string => error instanceof Error ? error.message : String(error)

/** A picture is made small here, and sent as the data address that a theme holds. A ZIP file is sent in the same way, and unpacked by the engine. */
async function readFile(file: File): Promise<ThemeFile> {
  const zip = /\.zip$/iu.test(file.name)
  if (zip && file.size > LARGEST_ZIP) throw new Error('A ZIP file may have at most 11 MB.')
  if (!zip && (!file.type.startsWith('image/') || file.type.includes('svg'))) return { name: file.name, text: await file.text() }
  // Systems have several names for this type.
  const bytes = zip ? file.slice(0, file.size, 'application/zip') : (await convert(file, false)).bytes
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => { resolve({ name: file.name, text: String(reader.result) }) }
    reader.onerror = () => { reject(new Error(`${file.name} cannot be read.`)) }
    reader.readAsDataURL(bytes)
  })
}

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
  return [by, card.modes.length === 1 && modesOf(card), card.background && 'With background'].filter(Boolean).join(' · ')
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
      stage.preview({ active: preview.compiled, backgrounds: preview.backgrounds })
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
        <p>Colors, corner sizes and pictures are taken from the file. Videos, fonts, layouts and scripts are not. Pictures of others may not be free to use: check the license.</p>
        <label>
          A ZIP file with a theme, or its files: theme.json or .omd-skin.json, or the skin.json and skin.css of a skin together, with its wallpaper
          <input
            type="file"
            multiple
            accept=".zip,.json,.css,application/zip,application/json,text/css,image/png,image/jpeg,image/webp,image/gif,image/avif"
            onChange={(event) => {
              const chosen = [...event.currentTarget.files ?? []]
              event.currentTarget.value = ''
              if (chosen.length === 0) return
              const mine = ++turn.current
              void Promise.all(chosen.map(readFile))
                .then((loaded) => { if (mine === turn.current) void inspect(loaded) }, (problem: unknown) => { if (mine === turn.current) setError(message(problem)) })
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
        <div role="status" style={{ display: 'contents' }}>{found && (
          <div className="bth-found">
            <Picture swatches={found.card.swatches} />
            <div>
              <strong>{found.card.name}</strong>
              <p className="bth-by">{[found.source, modesOf(found.card), found.card.license ? `License: ${found.card.license}` : found.card.background && 'No license is stated'].filter(Boolean).join(' · ')}</p>
              <ul className="bth-notes">
                {found.replaces && <li>This replaces your theme with the same id.</li>}
                {found.notes.map(note => <li key={note}>{note}</li>)}
              </ul>
            </div>
          </div>
        )}</div>
      </div>
    </ui.Modal>
  )
}

export function ThemesPage({ ui, stage }: { ui: DshPrimitives; stage: Stage }) {
  const [state, setState] = useState<State>()
  const [mode, setMode] = useState<Mode>(() => stage.mode())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<{ kind: 'import' } | { kind: 'export' | 'delete'; card: ThemeCard }>()

  const background = useRef<HTMLDivElement>(null)
  useEffect(() => stage.onMode(setMode), [stage])

  const act = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setError('')
    try { await work() } catch (problem) { setError(message(problem)) }
    setBusy(false)
  }
  const load = async (): Promise<void> => {
    const next = await api.state()
    setState(next)
    stage.choose(next.choice, next.animations)
    stage.use(next)
  }
  useEffect(() => { void act(load) }, [])

  const pick = (id: string | null) => act(async () => {
    const next = await api.select(id)
    stage.use(next)
    setState(before => before && { ...before, ...next, selected: id })
  })
  const close = (): void => { setDialog(undefined) }

  return (
    <div className="bth-root">
      <header className="bth-header">
        <div>
          <h2 className="bth-title">Themes</h2>
          <p className="bth-subtitle">Colors and backgrounds for the whole app. To switch between light and dark, use Appearance under General.</p>
        </div>
        <div className="bth-actions">
          <ui.Button variant="ghost" size="sm" onClick={() => { background.current?.scrollIntoView({ block: 'start' }) }}>Background</ui.Button>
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
      <div ref={background} />
      {state && (
        <BackgroundSection
          ui={ui}
          choice={state.choice}
          theme={state.backgrounds[mode]}
          animations={state.animations}
          onShow={(choice) => {
            stage.choose(choice, state.animations)
            setState(before => before && { ...before, choice })
          }}
        />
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
            <p>The bundsh file holds everything and can be edited. The other one is for people who use the DSH Theme plugin{dialog.card.background ? ', and leaves out the background' : ''}.</p>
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
