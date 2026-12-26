/**
 * Lightweight zero-dependency token estimator for skill descriptions and bodies.
 * Approximates CJK/astral characters as ~1 token each, alphanumeric words as ceil(len / 5),
 * and punctuation runs as ceil(len / 2).
 */

export const DEFAULT_CATALOG_DESCRIPTION_MAX_LENGTH = 500

function isCjkCodePoint(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x11ff)
    || (cp >= 0x2e80 && cp <= 0x303f)
    || (cp >= 0x3040 && cp <= 0x30ff)
    || (cp >= 0x3130 && cp <= 0x318f)
    || (cp >= 0x3400 && cp <= 0x4dbf)
    || (cp >= 0x4e00 && cp <= 0x9fff)
    || (cp >= 0xa960 && cp <= 0xa97f)
    || (cp >= 0xac00 && cp <= 0xd7ff)
    || (cp >= 0xf900 && cp <= 0xfaff)
    || (cp >= 0xff00 && cp <= 0xff9f)
  )
}

const WORD_CHAR = /[A-Za-z0-9_]/
const WHITESPACE = /\s/

export function truncateCatalogDescription(description: string, maxLength = DEFAULT_CATALOG_DESCRIPTION_MAX_LENGTH): string {
  if (!description) return ''
  const normalized = description.replaceAll(/\s+/g, ' ').trim()
  if (normalized.length <= maxLength) return normalized
  return `${normalized.slice(0, Math.max(0, maxLength - 3))}...`
}

export function estimateTokens(text: string): number {
  if (!text) return 0
  let total = 0
  let word = 0
  let punctuation = 0
  const flushWord = (): void => {
    if (word > 0) {
      total += Math.ceil(word / 5)
      word = 0
    }
  }
  const flushPunctuation = (): void => {
    if (punctuation > 0) {
      total += Math.ceil(punctuation / 2)
      punctuation = 0
    }
  }
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0
    if (cp > 0xffff || isCjkCodePoint(cp)) {
      flushWord()
      flushPunctuation()
      total += 1
      continue
    }
    if (WHITESPACE.test(ch)) {
      flushWord()
      flushPunctuation()
      continue
    }
    if (WORD_CHAR.test(ch)) {
      flushPunctuation()
      word += 1
      continue
    }
    flushWord()
    punctuation += 1
  }
  flushWord()
  flushPunctuation()
  return total
}
