/**
 * @bundsh/notify: notifications of the system when a session finishes, fails or needs the user. The page already knows
 * the state of every session, so all of it runs there, in `src/client`. This half only makes the engine load it.
 */
export const name = 'bundsh-notify'

export function apply(): void {}
