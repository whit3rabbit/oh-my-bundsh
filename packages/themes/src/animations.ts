/** Built-in animated backgrounds shipped in `packages/themes/backgrounds/*.webp`, in DeepSeek's atlas format. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ANIMATIONS, type Atlas, type BuiltinAnimation, type Picture } from './background.ts'
import { checkPicture, idOf } from './pictures.ts'

export const BUILTIN_ATLAS: Atlas = { width: 192, height: 108, columns: 12, frames: 96, fps: 24, ink: true }

const dir = join(import.meta.dir, '../backgrounds')
const byName = {} as Record<BuiltinAnimation, Picture>
const byId = new Map<string, Buffer>()

for (const name of ANIMATIONS) {
  const bytes = readFileSync(join(dir, `${name}.webp`))
  checkPicture(bytes, BUILTIN_ATLAS)
  const id = idOf(bytes)
  byName[name] = { id, atlas: BUILTIN_ATLAS }
  byId.set(id, bytes)
}

export const BUILTIN_ANIMATIONS: Record<BuiltinAnimation, Picture> = byName

export function builtinAnimationBytes(id: string): Buffer | undefined {
  return byId.get(id)
}
