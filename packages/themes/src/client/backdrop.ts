/** Draws the background behind the page and the sidebar. Everything that must be read on a solid color, such as an approval, a menu or code, keeps its own. */
import { sceneOf, type Atlas, type BuiltinAnimation, type Choice, type Page, type Picture, type Scene } from '../background.ts'
import { hex, mix, strongest, type Rgba } from '../color.ts'
import type { Mode } from '../format.ts'
import type { Backgrounds } from '../library.ts'
import { pictureUrl } from './api.ts'
import type { ClientContext } from './dsh-types.ts'
import { effect, shades } from './effects.ts'
import { overlay, overlayRange } from './overlays.ts'
import { play, type Film } from './player.ts'

const LAYER_ID = 'bundsh-themes-backdrop'
const STYLE_ID = 'bundsh-themes-backdrop-style'

/** The engine's own surfaces, by the local part of their class names. A test compares them with the engine. If one is renamed, that surface is solid again. */
const FRAME = '[class*="_frame"]:has(>[class*="_sidebarCol"])'
const SIDEBAR = '[class*="_frame"]:not([data-sidebar-drawer])>[class*="_sidebarCol"]'
const CSS = {
  page: `
html[data-platform] body,body{background-color:transparent!important}
${FRAME},${FRAME}>[class*="_centerCol"],[class*="_root"][data-phase]{background:transparent!important}
${FRAME}>[class*="_rightbarCol"],[data-shell-bottom]{background:var(--dsw-alias-bg-base)!important}
[data-phase=active] [data-composer-seat]{background:none!important}
[data-phase=active] [data-composer-seat]::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:color-mix(in srgb,var(--dsw-alias-bg-base) 85%,transparent);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);mask:linear-gradient(transparent,#000 36px),linear-gradient(90deg,transparent,#000 48px calc(100% - 48px),transparent);mask-composite:intersect}
#${LAYER_ID}{position:fixed;inset:0;z-index:-1;overflow:hidden;pointer-events:none;contain:strict;container-type:size;background:var(--dsw-alias-bg-base)}
#${LAYER_ID}>*{position:absolute;inset:0;width:100%;height:100%}
#${LAYER_ID}>.bth-overlay{object-fit:cover}
#${LAYER_ID}>.bth-dots{--k:max(100cqw/var(--w),100cqh/var(--h));inset:auto;left:50%;top:50%;width:calc(var(--k)*var(--w));height:calc(var(--k)*var(--h));transform:translate(-50%,-50%);background:radial-gradient(circle,transparent calc(var(--k)*.36),var(--dsw-alias-bg-base) calc(var(--k)*.42)) 0 0/var(--k) var(--k)}
@media print{#${LAYER_ID}{display:none}}
`,
  /** The inner parts of the sidebar, which would cover it. */
  sidebar: `
${SIDEBAR}>*>[class*="_root"]{background:transparent!important}
${SIDEBAR} [class*="_scrollFade"]{display:none!important}
`,
}

type Range = readonly [Rgba, Rgba]
const rangeOf = (...colors: Rgba[]): Range => {
  const each = (pick: (...values: number[]) => number): Rgba => [pick(...colors.map(c => c[0])), pick(...colors.map(c => c[1])), pick(...colors.map(c => c[2])), 1]
  return [each(Math.min), each(Math.max)]
}

/** The values of tokens as the browser shows them, whatever way they are written. */
function readTokens(names: readonly string[]): Rgba[] {
  const probe = document.body.appendChild(document.createElement('span'))
  probe.style.display = 'none'
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const context = canvas.getContext('2d', { willReadFrequently: true })
  try {
    return names.map((token): Rgba => {
      probe.style.color = `var(${token})`
      if (!context) return [0, 0, 0, 1]
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = getComputedStyle(probe).color
      context.fillRect(0, 0, 1, 1)
      const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data
      return [r, g, b, 1]
    })
  } finally {
    probe.remove()
  }
}

/** The least and the most of each channel, over all frames. Small enough that a single bright pixel does not count. */
function measure(image: HTMLImageElement, background: Rgba, side = 480): Range {
  const { naturalWidth: width, naturalHeight: height } = image
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, side / Math.max(width, height))
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return [[0, 0, 0, 1], [255, 255, 255, 1]]
  context.fillStyle = hex(background)
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
  const low = [255, 255, 255]
  const high = [0, 0, 0]
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const value = data[i + c] ?? 0
      if (value < (low[c] ?? 0)) low[c] = value
      if (value > (high[c] ?? 0)) high[c] = value
    }
  }
  return [[low[0] ?? 0, low[1] ?? 0, low[2] ?? 0, 1], [high[0] ?? 0, high[1] ?? 0, high[2] ?? 0, 1]]
}

async function load(id: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = pictureUrl(id)
  await image.decode()
  return image
}

/** The frames of an atlas. DeepSeek's dots are colored once here, so that showing a frame is a single copy. */
async function film(canvas: HTMLCanvasElement, id: string, atlas: Atlas, ink: Rgba): Promise<Film> {
  const image = await load(id)
  const { width, height, columns, frames, fps } = atlas
  canvas.width = width
  canvas.height = height
  let source: CanvasImageSource = image
  let free = (): void => {}
  if (atlas.ink) {
    const sheet = document.createElement('canvas')
    sheet.width = image.naturalWidth
    sheet.height = image.naturalHeight
    const pen = sheet.getContext('2d', { willReadFrequently: true })
    if (pen) {
      pen.drawImage(image, 0, 0)
      const pixels = pen.getImageData(0, 0, sheet.width, sheet.height)
      const { data } = pixels
      // The dots all have one size here, so a small one becomes a faint one. R encodes radius as (R/255)*cell (max non-overlapping 128).
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i] ?? 0
        const g = data[i + 1] ?? 0
        data[i] = ink[0]
        data[i + 1] = ink[1]
        data[i + 2] = ink[2]
        data[i + 3] = Math.min(255, Math.round(r * g / 128))
      }
      pen.putImageData(pixels, 0, 0)
    }
    source = sheet
    free = () => { sheet.width = sheet.height = 0 }
  } else {
    const bitmap = await createImageBitmap(image)
    source = bitmap
    free = () => { bitmap.close() }
  }
  const context = canvas.getContext('2d')
  return {
    frames, fps,
    draw(frame) {
      context?.clearRect(0, 0, width, height)
      context?.drawImage(source, frame % columns * width, Math.floor(frame / columns) * height, width, height, 0, 0, width, height)
    },
    close: () => { free() },
  }
}

export interface Backdrop {
  show(choice: Choice, backgrounds: Backgrounds, animations?: Partial<Record<BuiltinAnimation, Picture>>): void
}

export function createBackdrop(ctx: ClientContext): Backdrop {
  let wanted: { choice: Choice; backgrounds: Backgrounds; animations: Partial<Record<BuiltinAnimation, Picture>> } | undefined
  let drawn = ''
  /** What has played already. A film that plays once does not start again because a color changed. */
  let played = ''
  let turn = 0
  let stop = (): void => {}
  /** The layer on the page. It stays, and goes on playing, while only the strength or the sidebar changes. */
  let shown: { key: string; node: HTMLElement | undefined; range: Range; overlayNode?: HTMLElement; overlayRange?: Range } | undefined

  const clear = (): void => {
    stop()
    stop = () => {}
    shown = undefined
    document.getElementById(LAYER_ID)?.remove()
    document.getElementById(STYLE_ID)?.remove()
  }

  /** Builds the layer for the page. Returns what is in the picture, and what starts it once it is on the page. */
  const build = async (page: Page, scene: Scene, background: Rgba, accent: Rgba): Promise<{ nodes: HTMLElement[]; range: Range; overlayNode?: HTMLElement; overlayRange?: Range; start: () => () => void }> => {
    const playKey = JSON.stringify([page, scene.overlay])
    const motion = scene.motion === 'once' && played === playKey ? 'still' : scene.motion
    const still = 'picture' in page && !page.picture.atlas
    let nodes: HTMLElement[]
    let range: Range
    let openBase: (() => Promise<Film>) | undefined
    if (still) {
      const image = await load(page.picture.id)
      const node = document.createElement('div')
      Object.assign(node.style, {
        inset: `-${2 * scene.blur}px`, width: 'auto', height: 'auto',
        background: `url("${image.src}") center/${scene.fit === 'tile' ? 'auto' : scene.fit} ${scene.fit === 'tile' ? 'repeat' : 'no-repeat'}`,
        ...scene.blur > 0 && { filter: `blur(${scene.blur}px)` },
      })
      nodes = [node]
      range = measure(image, background)
    } else {
      const canvas = document.createElement('canvas')
      const [atlas, id] = 'picture' in page ? [page.picture.atlas, page.picture.id] : []
      const dotted = atlas?.ink || ('effect' in page && page.effect === 'dots')
      canvas.style.objectFit = scene.fit === 'contain' && !dotted ? 'contain' : 'cover'
      range = rangeOf(background, accent)
      if ('effect' in page) range = rangeOf(background, ...shades(accent))
      // All frames are in it, so it needs more pixels than one picture.
      else if (atlas && id && !atlas.ink) range = measure(await load(id), background, 2048)
      openBase = 'effect' in page ? async () => effect(canvas, page.effect, accent) : () => film(canvas, id ?? '', atlas as Atlas, accent)
      nodes = [canvas]
      if (dotted) {
        canvas.style.imageRendering = 'pixelated'
        const grid = document.createElement('div')
        grid.className = 'bth-dots'
        grid.style.setProperty('--w', String(atlas?.width ?? 96))
        grid.style.setProperty('--h', String(atlas?.height ?? 54))
        nodes.push(grid)
      }
    }
    let overlayNode: HTMLElement | undefined
    let oRange: Range | undefined
    let openOverlay: (() => Promise<Film>) | undefined
    if (scene.overlay) {
      const name = scene.overlay
      const overlayCanvas = document.createElement('canvas')
      overlayCanvas.className = 'bth-overlay'
      oRange = overlayRange(name, background, accent)
      openOverlay = async () => overlay(overlayCanvas, name, background, accent)
      if (name === 'lake' && still) {
        // Keep the water aligned with the bridge and cap the composite as one picture.
        Object.assign(overlayCanvas.style, { width: '100%', height: '100%', objectFit: scene.fit === 'contain' ? 'contain' : 'cover' })
        nodes[0]!.append(overlayCanvas)
        range = rangeOf(...range, ...oRange)
      } else {
        overlayNode = overlayCanvas
        nodes.push(overlayCanvas)
      }
    }
    const openAll = openBase && openOverlay
      ? async (): Promise<Film> => {
          const [baseResult, overResult] = await Promise.allSettled([openBase(), openOverlay()])
          if (baseResult.status !== 'fulfilled' || overResult.status !== 'fulfilled') {
            if (baseResult.status === 'fulfilled') baseResult.value.close()
            if (overResult.status === 'fulfilled') overResult.value.close()
            throw baseResult.status === 'rejected' ? baseResult.reason : (overResult as PromiseRejectedResult).reason
          }
          const base = baseResult.value
          const over = overResult.value
          return {
            ...base.frames !== undefined && { frames: base.frames },
            fps: base.fps,
            draw(frame) {
              base.draw(frame)
              over.draw(Math.round(frame * over.fps / base.fps))
            },
            close() {
              base.close()
              over.close()
            },
          }
        }
      : openBase ?? openOverlay
    const start = openAll
      ? () => { if (scene.motion === 'once') played = playKey; return play(openAll, motion) }
      : () => () => {}
    return { nodes, range, ...overlayNode && { overlayNode, overlayRange: oRange }, start }
  }

  const draw = async (): Promise<void> => {
    if (!wanted) return
    const mine = ++turn
    const scene = sceneOf(wanted.choice, wanted.backgrounds[ctx.theme.getTheme().active.colorScheme as Mode], wanted.animations)
    const [background, fill, accent, primary, secondary] = readTokens(['--dsw-alias-bg-base', '--dsw-specific-sidebar-fill', '--dsw-alias-state-business-primary', '--dsw-alias-label-primary', '--dsw-alias-label-secondary']) as [Rgba, Rgba, Rgba, Rgba, Rgba]
    const key = JSON.stringify([scene, background, fill, accent, primary, secondary])
    if (key === drawn) return
    drawn = key
    if (scene.motion !== 'once') played = ''
    const { page, sidebar } = scene
    if (!page && sidebar === 'plain') return clear()

    const texts = [{ color: primary, least: 4.5 }, { color: secondary, least: 3 }]
    const layerKey = JSON.stringify([page, scene.overlay, scene.motion, scene.blur, scene.fit, background, accent])
    let next = page && shown?.key === layerKey ? shown : undefined
    let layer: HTMLElement | undefined
    let css = ''
    let start = (): () => void => () => {}
    let amount = 0
    let overlayAmount = 0
    try {
      let behind: Range = [background, background]
      if (page) {
        if (!next) {
          const built = await build(page, scene, background, accent)
          next = { key: layerKey, node: built.nodes[0], range: built.range, ...built.overlayNode && { overlayNode: built.overlayNode, overlayRange: built.overlayRange } }
          layer = document.createElement('div')
          layer.id = LAYER_ID
          layer.setAttribute('aria-hidden', 'true')
          layer.append(...built.nodes)
          start = built.start
        }
        amount = scene.strength * strongest(background, next.range, texts)
        behind = [mix(background, next.range[0], amount), mix(background, next.range[1], amount)]
        if (next.overlayNode && next.overlayRange) {
          const cap = Math.min(strongest(behind[0], next.overlayRange, texts), strongest(behind[1], next.overlayRange, texts))
          overlayAmount = scene.strength * cap
          behind = rangeOf(behind[0], behind[1], mix(behind[0], next.overlayRange[0], overlayAmount), mix(behind[1], next.overlayRange[1], overlayAmount))
        }
        css += CSS.page
      }
      if (sidebar === 'page') {
        // Its own color stays visible, so that it still looks like a sidebar.
        const through = Math.min(0.75, strongest(fill, behind, texts))
        css += `${SIDEBAR}{background:${hex([fill[0], fill[1], fill[2], 1 - through])}!important}${CSS.sidebar}`
      } else if (sidebar !== 'plain') {
        const image = await load(sidebar.picture.id)
        const cover = hex([fill[0], fill[1], fill[2], 1 - scene.strength * strongest(fill, measure(image, fill), texts)])
        css += `${SIDEBAR}{background:linear-gradient(${cover},${cover}),url("${image.src}") center/cover ${hex(fill)}!important}${CSS.sidebar}`
      } else css += `${SIDEBAR}{background:${hex(fill)}!important}`
    } catch {
      // The picture is gone or broken. The page is then as it was without one.
      if (mine === turn) {
        drawn = ''
        clear()
      }
      return
    }
    if (mine !== turn) return
    if (!next || next !== shown) clear()
    if (next?.node) next.node.style.opacity = String(amount)
    if (next?.overlayNode) next.overlayNode.style.opacity = String(overlayAmount)
    const style = document.getElementById(STYLE_ID) ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: STYLE_ID }))
    style.textContent = css
    if (!layer) return
    document.body.prepend(layer)
    shown = next
    stop = start()
  }

  // A theme changes many values one after another.
  let planned = 0
  const plan = (): void => {
    cancelAnimationFrame(planned)
    planned = requestAnimationFrame(() => { void draw() })
  }
  ctx.on('theme/change', plan)
  ctx.effect(() => () => {
    cancelAnimationFrame(planned)
    turn++
    drawn = ''
    played = ''
    clear()
  }, 'bundsh-themes: background')
  return {
    show(choice, backgrounds, animations = {}) {
      wanted = { choice, backgrounds, animations }
      plan()
    },
  }
}
