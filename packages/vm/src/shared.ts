/**
 * The variables of a server reach the runner under other names. A plugin chooses their names and values, and one such as
 * BUN_OPTIONS, NODE_OPTIONS or LD_PRELOAD would otherwise run its code in the runner itself, outside the VM.
 */
export const ENV_PREFIX = 'BUNDSH_VM_ENV_'
