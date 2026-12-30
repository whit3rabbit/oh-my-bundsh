/** The parts of the engine's forge package that we use when we run. It is not on npm, and only its types can be mapped to the submodule. */
declare module '@deepseek-ai/dsh-experimental-forge' {
  import type { ChangeRequestKey, ChangeRequestRef, ForgeCheckLog } from '@deepseek-ai/dsh-experimental-forge/types'

  export function changeRequestKey(ref: ChangeRequestRef): ChangeRequestKey
  export function checkLogExcerpt(log: string): ForgeCheckLog
}
