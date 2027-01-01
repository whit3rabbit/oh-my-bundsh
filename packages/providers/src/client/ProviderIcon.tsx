/** Renders a provider's vendored local SVG icon with a high-contrast monogram badge fallback. */
import { useEffect, useState } from 'react'
import { toneOfImage, type IconTone } from './icon-tone.ts'

export interface ProviderIconProps {
  readonly icon?: string
  readonly textIcon: string
  readonly color: string
  readonly alt?: string
  readonly size?: number
}

function parseHexRgb(hex: string): [number, number, number] | undefined {
  const clean = hex.trim().replace(/^#/u, '')
  if (/^[0-9a-f]{3}$/iu.test(clean)) {
    return [
      Number.parseInt(clean[0]! + clean[0]!, 16),
      Number.parseInt(clean[1]! + clean[1]!, 16),
      Number.parseInt(clean[2]! + clean[2]!, 16),
    ]
  }
  if (/^[0-9a-f]{6,8}$/iu.test(clean)) {
    return [
      Number.parseInt(clean.slice(0, 2), 16),
      Number.parseInt(clean.slice(2, 4), 16),
      Number.parseInt(clean.slice(4, 6), 16),
    ]
  }
  return undefined
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

function badgeColors(hex: string): { background: string; foreground: string; border: string } {
  const rgb = parseHexRgb(hex)
  if (!rgb) {
    return { background: '#475569', foreground: '#ffffff', border: 'rgba(255,255,255,0.12)' }
  }
  let [r, g, b] = rgb
  const lum = relativeLuminance(r, g, b)
  // Lift very dark brand colors slightly so badges never disappear on dark Settings surfaces.
  if (lum < 0.045) {
    r = Math.round(r + (255 - r) * 0.28)
    g = Math.round(g + (255 - g) * 0.28)
    b = Math.round(b + (255 - b) * 0.28)
  }
  const adjustedLum = relativeLuminance(r, g, b)
  // Whichever has more contrast: at least 4.5:1 on every color
  const foreground = adjustedLum > 0.179 ? '#000000' : '#ffffff'
  const background = `rgb(${r}, ${g}, ${b})`
  return { background, foreground, border: 'rgba(255,255,255,0.14)' }
}

export function ProviderIcon({ icon, textIcon, color, alt = '', size = 30 }: ProviderIconProps) {
  const [failed, setFailed] = useState(false)
  const [tone, setTone] = useState<IconTone>()

  useEffect(() => {
    // Not the tone: this can run after an icon from the cache has loaded, and the next one brings its own.
    setFailed(false)
  }, [icon])

  if (icon && !failed) {
    const imgSize = Math.round(size * 0.66)
    return (
      <span className="bpv-icon" data-tone={tone} style={{ width: size, height: size }}>
        <img
          src={`/api/bundsh-providers/icons/${icon}.svg`}
          alt={alt}
          width={imgSize}
          height={imgSize}
          className="bpv-icon-img"
          loading="lazy"
          onLoad={event => setTone(toneOfImage(event.currentTarget))}
          onError={() => setFailed(true)}
        />
      </span>
    )
  }

  const { background, foreground, border } = badgeColors(color)
  return (
    <span
      className="bpv-icon"
      aria-hidden={alt ? undefined : 'true'}
      style={{
        width: size,
        height: size,
        backgroundColor: background,
        borderColor: border,
        color: foreground,
      }}
    >
      <span className="bpv-icon-fallback">{textIcon.slice(0, 3)}</span>
    </span>
  )
}
