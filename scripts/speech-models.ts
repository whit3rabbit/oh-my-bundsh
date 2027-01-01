/**
 * Put the models that are included with bundsh into `dist/speech-models`, for `scripts/pack-npm.ts` and the tests. It
 * downloads what is not there yet, and checks the hash of everything.
 */
import { join, resolve } from 'node:path'
import { MODELS, SOURCE } from '../packages/speech/src/models.generated.ts'

/** For most of our users: English, which comes with Russian and Ukrainian, and Chinese. Each more is 30 to 40 MB for everyone. */
export const INCLUDED = ['en-ru-uk', 'zh']
export const MODELS_DIR = resolve(import.meta.dir, '../dist/speech-models')

/** @returns the paths of the files. */
export async function speechModels(dir = MODELS_DIR): Promise<string[]> {
  return Promise.all(INCLUDED.map(async (id) => {
    const path = join(dir, `${id}.tzf.gz`)
    const isRight = (bytes: Uint8Array): boolean => new Bun.CryptoHasher('sha256').update(bytes).digest('hex') === MODELS[id]!.sha256
    const file = Bun.file(path)
    if (await file.exists() && isRight(await file.bytes())) return path
    const response = await fetch(`${SOURCE}/${id}.tzf.gz`, { headers: { 'accept-encoding': 'identity' }, decompress: false })
    if (!response.ok) throw new Error(`${response.url}: HTTP ${response.status}`)
    const bytes = await response.bytes()
    if (!isRight(bytes)) throw new Error(`${id} is not the file that models.generated.ts names.`)
    await Bun.write(path, bytes)
    return path
  }))
}

if (import.meta.main) for (const path of await speechModels()) console.log(path)
