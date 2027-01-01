/**
 * Keys that are known by how they start, as in `capture.ts` of `network`. The engine's own scanner knows more of them, but a
 * plugin cannot load it. It cannot find a password in a sentence, so the model is also told not to save one.
 */
const KEYS = /\b(?:sk-ant-[\w-]{16,}|sk-(?:proj-)?[\w-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|A[KS]IA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|gsk_[A-Za-z0-9]{20,}|xai-[A-Za-z0-9]{20,}|hf_[A-Za-z0-9]{20,}|xox[a-z]-[A-Za-z0-9%-]{10,}|glpat-[\w.-]{20,}|[sr]k_live_[A-Za-z0-9]{10,}|npm_[A-Za-z0-9]{30,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,})/u
const PRIVATE_KEY = /-----BEGIN [A-Z ]{0,40}PRIVATE KEY/u
/** With a name and a password before the host. */
const ADDRESS = /\b[a-z][a-z\d+.-]{1,20}:\/\/[^\s/:@]{1,100}:[^\s/@]{1,200}@/iu

/** What kind of secret a text holds, in words for an error. */
export function secretIn(text: string): string | undefined {
  if (PRIVATE_KEY.test(text)) return 'a private key'
  if (KEYS.test(text)) return 'a key or token'
  return ADDRESS.test(text) ? 'an address with a password' : undefined
}
