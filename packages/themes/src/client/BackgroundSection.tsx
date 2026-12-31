/** The background part of Settings → Themes. What is chosen here stays when the theme changes. */
import { useRef, useState, type ReactNode } from 'react'
import { DEFAULT, EFFECTS, FITS, MOST_BLUR, sceneOf, type Choice, type Effect, type Fit, type Motion, type ThemeBackground } from '../background.ts'
import { api } from './api.ts'
import { convert } from './convert.ts'
import type { DshPrimitives } from './dsh-types.ts'

const EFFECT_NAMES: Record<Effect, string> = { aurora: 'Aurora', waves: 'Waves', dots: 'Dots' }
const FIT_NAMES: Record<Fit, string> = { cover: 'Fill', contain: 'Whole picture', tile: 'Tile' }
const PICTURES = 'image/png,image/jpeg,image/webp,image/gif,image/avif'

function Options<T extends string>({ name, value, options, disabled, onPick }: { name: string; value: T; options: readonly (readonly [T, string])[]; disabled: boolean; onPick: (value: T) => void }) {
  return (
    <div className="bth-row" role="group" aria-label={name}>
      <span className="bth-key">{name}</span>
      <span className="bth-options">
        {options.map(([id, label]) => (
          <button key={id} type="button" className="bth-option" aria-pressed={value === id} disabled={disabled} onClick={() => { onPick(id) }}>{label}</button>
        ))}
      </span>
    </div>
  )
}

function Slider({ name, value, most, unit, onChange }: { name: string; value: number; most: number; unit: string; onChange: (value: number) => void }) {
  return (
    <label className="bth-row">
      <span className="bth-key">{name}</span>
      <input type="range" min={0} max={most} step={1} value={value} aria-valuetext={`${value}${unit}`} onChange={(event) => { onChange(Number(event.currentTarget.value)) }} />
      <span className="bth-value">{value}{unit}</span>
    </label>
  )
}

export interface BackgroundProps {
  ui: DshPrimitives
  choice: Choice
  /** What the theme in use has for the mode in use. */
  theme: ThemeBackground | undefined
  /** Shows a choice at once, before it is saved. */
  onShow: (choice: Choice) => void
}

export function BackgroundSection({ ui, choice, theme, onShow }: BackgroundProps): ReactNode {
  const [problem, setProblem] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const page = useRef<HTMLInputElement>(null)
  const side = useRef<HTMLInputElement>(null)
  const saving = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** The last choice that the engine has. */
  const saved = useRef(choice)
  const scene = sceneOf(choice, theme)
  const moves = scene.page && ('effect' in scene.page || scene.page.picture.atlas)

  const save = async (next: Choice): Promise<void> => {
    try {
      saved.current = await api.choose(next)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
      onShow(saved.current)
    }
  }
  /** A slider changes many times, and only where it stops is worth a file. */
  const change = (more: Partial<Choice>, wait = 0): void => {
    const next = { ...choice, ...more }
    setProblem('')
    onShow(next)
    clearTimeout(saving.current)
    if (wait > 0) saving.current = setTimeout(() => { void save(next) }, wait)
    else void save(next)
  }
  const add = async (file: File | undefined, where: 'page' | 'sidebar'): Promise<void> => {
    if (!file) return
    setBusy(true)
    setProblem('')
    setNote('')
    try {
      const { bytes, atlas, note: said } = await convert(file, where === 'page')
      const { id } = await api.addPicture(bytes)
      setNote(said ?? '')
      change(where === 'page' ? { page: 'picture', picture: { id, ...atlas && { atlas } } } : { sidebar: 'picture', sidebarPicture: { id } })
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
    setBusy(false)
  }
  const file = (where: 'page' | 'sidebar', input: typeof page): ReactNode => (
    <input
      ref={input} type="file" hidden accept={PICTURES} aria-label={where === 'page' ? 'Picture for the page' : 'Picture for the sidebar'}
      onChange={(event) => {
        const [chosen] = event.currentTarget.files ?? []
        event.currentTarget.value = ''
        void add(chosen, where)
      }}
    />
  )

  return (
    <section className="bth-background" aria-label="Background">
      <header className="bth-header">
        <div>
          <h3 className="bth-heading">Background</h3>
          <p className="bth-subtitle">Stays when you change the theme. Pictures stay on your computer.</p>
        </div>
        <ui.Button variant="ghost" size="sm" disabled={busy} onClick={() => { setNote(''); change({ ...EMPTY, ...DEFAULT }) }}>Reset</ui.Button>
      </header>
      {problem && <div className="bth-error" role="alert">{problem}</div>}
      {note && <p className="bth-subtitle" role="status">{note}</p>}
      <Options
        name="Page" value={choice.page} disabled={busy}
        options={[['theme', 'From the theme'], ['none', 'None'], ['effect', 'Effect'], ['picture', 'My picture']]}
        onPick={(value) => {
          if (value === 'picture' && !choice.picture) page.current?.click()
          else change({ page: value, ...value === 'effect' && !choice.effect && { effect: 'aurora' } })
        }}
      />
      {choice.page === 'theme' && !theme?.page && <p className="bth-hint">This theme has no background.</p>}
      {choice.page === 'effect' && <Options name="Effect" value={choice.effect ?? 'aurora'} disabled={busy} options={EFFECTS.map(id => [id, EFFECT_NAMES[id]] as const)} onPick={(effect) => { change({ effect }) }} />}
      {choice.page === 'picture' && <div className="bth-row"><span className="bth-key" /><ui.Button variant="secondary" size="sm" disabled={busy} onClick={() => { page.current?.click() }}>{busy ? 'Working…' : 'Choose another picture'}</ui.Button></div>}
      <Options
        name="Sidebar" value={choice.sidebar} disabled={busy}
        options={[['theme', 'From the theme'], ['plain', 'Plain'], ['page', "Continue the page's"], ['picture', 'My picture']]}
        onPick={(value) => {
          if (value === 'picture' && !choice.sidebarPicture) side.current?.click()
          else change({ sidebar: value })
        }}
      />
      {choice.sidebar === 'page' && !scene.page && <p className="bth-hint">The page has no background to continue.</p>}
      {choice.sidebar === 'picture' && <div className="bth-row"><span className="bth-key" /><ui.Button variant="secondary" size="sm" disabled={busy} onClick={() => { side.current?.click() }}>{busy ? 'Working…' : 'Choose another picture'}</ui.Button></div>}
      {moves && <Options<Motion> name="Motion" value={choice.motion} disabled={busy} options={[['once', 'Play once'], ['loop', 'Keep moving'], ['still', 'Still']]} onPick={(motion) => { change({ motion }) }} />}
      {moves && choice.motion === 'loop' && <p className="bth-hint">Uses about as much power as the animation while the agent works. It stops when the window is hidden, and after a minute without input.</p>}
      {(scene.page || scene.sidebar !== 'plain') && <Slider name="Strength" value={Math.round(scene.strength * 100)} most={100} unit="%" onChange={(value) => { change({ strength: value / 100 }, 300) }} />}
      {(scene.page || scene.sidebar !== 'plain') && <p className="bth-hint">At 100%, text is still easy to read.</p>}
      {scene.page && !moves && <Slider name="Blur" value={scene.blur} most={MOST_BLUR} unit=" px" onChange={(blur) => { change({ blur }, 300) }} />}
      {scene.page && 'picture' in scene.page && !scene.page.picture.atlas?.ink && <Options<Fit> name="Size" value={scene.fit} disabled={busy} options={FITS.filter(fit => !moves || fit !== 'tile').map(fit => [fit, FIT_NAMES[fit]] as const)} onPick={(fit) => { change({ fit }) }} />}
      {file('page', page)}
      {file('sidebar', side)}
    </section>
  )
}

/** Everything that a choice can hold, so that a reset leaves nothing behind. */
const EMPTY: Partial<Choice> = { effect: undefined, picture: undefined, sidebarPicture: undefined, strength: undefined, blur: undefined, fit: undefined }
