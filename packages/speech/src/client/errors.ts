/** Problems that the page explains in the user's language. The kinds are keys in locales.ts, without `err.`. */
export type Problem = 'insecure' | 'unavailable' | 'permission' | 'deviceMissing' | 'interrupted' | 'empty' | 'unreadable' | 'tooLarge' | 'tooLong' | 'modelMissing'

export class SpeechError extends Error {
  constructor(readonly kind: Problem) {
    super(kind)
    this.name = 'SpeechError'
  }
}
