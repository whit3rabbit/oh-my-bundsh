/** Draws the background behind the page and the sidebar. Everything that must be read on a solid color, such as an approval, a menu or code, keeps its own. */
import { sceneOf, type Atlas, type Choice, type Page, type Scene } from '../background.ts'
import { hex, mix, strongest, type Rgba } from '../color.ts'
import type { Mode } from '../format.ts'
import type { Backgrounds } from '../library.ts'
import { pictureUrl } from './api.ts'
import type { ClientContext } from './dsh-types.ts'
import { effect, shades } from './effects.ts'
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

/** The value of a token as the browser shows it, whatever way it is written. */
function reader(): (token: string) => Rgba {
  const probe = document.body.appendChild(document.createElement('span'))
  probe.style.display = 'none'
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const context = canvas.getContext('2d', { willReadFrequently: true })
  const read = (token: string): Rgba => {
    probe.style.color = `var(${token})`
    if (!context) return [0, 0, 0, 1]
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = getComputedStyle(probe).color
    context.fillRect(0, 0, 1, 1)
    const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data
    return [r, g, b, 1]
  }
  queueMicrotask(() => { probe.remove() })
  return read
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
      // The dots all have one size here, so a small one becomes a faint one.
      for (let i = 0; i < data.length; i += 4) data.set([ink[0], ink[1], ink[2], (data[i] ?? 0) * (data[i + 1] ?? 0) / 255], i)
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
  show(choice: Choice, backgrounds: Backgrounds): void
}

export function createBackdrop(ctx: ClientContext): Backdrop {
  let wanted: { choice: Choice; backgrounds: Backgrounds } | undefined
  let drawn = ''
  /** What has played already. A film that plays once does not start again because a color changed. */
  let played = ''
  let turn = 0
  let stop = (): void => {}
  /** The layer on the page. It stays, and goes on playing, while only the strength or the sidebar changes. */
  let shown: { key: string; node: HTMLElement | undefined; range: Range } | undefined

  const clear = (): void => {
    stop()
    stop = () => {}
    shown = undefined
    document.getElementById(LAYER_ID)?.remove()
    document.getElementById(STYLE_ID)?.remove()
  }

  /** Builds the layer for the page. Returns what is in the picture, and what starts it once it is on the page. */
  const build = async (page: Page, scene: Scene, background: Rgba, accent: Rgba): Promise<{ nodes: HTMLElement[]; range: Range; start: () => () => void }> => {
    const motion = scene.motion === 'once' && played === JSON.stringify(page) ? 'still' : scene.motion
    const still = 'picture' in page && !page.picture.atlas
    if (still) {
      const image = await load(page.picture.id)
      const node = document.createElement('div')
      Object.assign(node.style, {
        inset: `-${2 * scene.blur}px`, width: 'auto', height: 'auto',
        background: `url("${image.src}") center/${scene.fit === 'tile' ? 'auto' : scene.fit} ${scene.fit === 'tile' ? 'repeat' : 'no-repeat'}`,
        ...scene.blur > 0 && { filter: `blur(${scene.blur}px)` },
      })
      return { nodes: [node], range: measure(image, background), start: () => () => {} }
    }
    const canvas = document.createElement('canvas')
    const [atlas, id] = 'picture' in page ? [page.picture.atlas, page.picture.id] : []
    const dotted = atlas?.ink || ('effect' in page && page.effect === 'dots')
    canvas.style.objectFit = scene.fit === 'contain' && !dotted ? 'contain' : 'cover'
    let range = rangeOf(background, accent)
    if ('effect' in page) range = rangeOf(background, ...shades(accent))
    // All frames are in it, so it needs more pixels than one picture.
    else if (atlas && id && !atlas.ink) range = measure(await load(id), background, 2048)
    const open = 'effect' in page ? async () => effect(canvas, page.effect, accent) : () => film(canvas, id ?? '', atlas as Atlas, accent)
    const nodes: HTMLElement[] = [canvas]
    if (dotted) {
      canvas.style.imageRendering = 'pixelated'
      const grid = document.createElement('div')
      grid.className = 'bth-dots'
      grid.style.setProperty('--w', String(atlas?.width ?? 96))
      grid.style.setProperty('--h', String(atlas?.height ?? 54))
      nodes.push(grid)
    }
    return { nodes, range, start: () => { played = JSON.stringify(page); return play(open, motion) } }
  }

  const draw = async (): Promise<void> => {
    if (!wanted) return
    const mine = ++turn
    const scene = sceneOf(wanted.choice, wanted.backgrounds[ctx.theme.getTheme().active.colorScheme as Mode])
    const color = reader()
    const [background, fill, accent, primary, secondary] = ['alias-bg-base', 'specific-sidebar-fill', 'alias-state-business-primary', 'alias-label-primary', 'alias-label-secondary'].map(name => color(`--dsw-${name}`)) as [Rgba, Rgba, Rgba, Rgba, Rgba]
    const key = JSON.stringify([scene, background, fill, accent, primary, secondary])
    if (key === drawn) return
    drawn = key
    const { page, sidebar } = scene
    if (!page && sidebar === 'plain') return clear()

    const texts = [{ color: primary, least: 4.5 }, { color: secondary, least: 3 }]
    const layerKey = JSON.stringify([page, scene.motion, scene.blur, scene.fit, background, accent])
    let next = page && shown?.key === layerKey ? shown : undefined
    let layer: HTMLElement | undefined
    let css = ''
    let start = (): () => void => () => {}
    let amount = 0
    try {
      let behind: Range = [background, background]
      if (page) {
        if (!next) {
          const built = await build(page, scene, background, accent)
          next = { key: layerKey, node: built.nodes[0], range: built.range }
          layer = document.createElement('div')
          layer.id = LAYER_ID
          layer.setAttribute('aria-hidden', 'true')
          layer.append(...built.nodes)
          start = built.start
        }
        amount = scene.strength * strongest(background, next.range, texts)
        behind = [mix(background, next.range[0], amount), mix(background, next.range[1], amount)]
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
      if (mine === turn) clear()
      return
    }
    if (mine !== turn) return
    if (!next || next !== shown) clear()
    if (next?.node) next.node.style.opacity = String(amount)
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
    clear()
  }, 'bundsh-themes: background')
  return {
    show(choice, backgrounds) {
      wanted = { choice, backgrounds }
      plan()
    },
  }
}
