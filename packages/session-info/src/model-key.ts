/**
 * One name for a model that hosts spell differently. The same as in `@bundsh/providers`, which looks models up in our
 * list. Plugins may not import each other, so a test compares the two.
 */
export function modelKey(id: string): string {
  return id.toLowerCase().slice(id.lastIndexOf('/') + 1).replace(/:(?:0|batch|free|tee)$/u, '').replaceAll('.', '-')
}
