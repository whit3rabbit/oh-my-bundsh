/** The part of the engine's package that we use. The engine supplies the package, so it is not installed here. */
declare module '@deepseek-ai/dsh-fs-observation-policy' {
  export const name: string
  export function apply(ctx: import('@deepseek-ai/cordis').Context): void
}
