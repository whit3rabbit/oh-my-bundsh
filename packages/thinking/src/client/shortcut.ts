/** The shortcut's default keys, apart from the entry so that a test can check them against the engine's rules. */
const controlShift = { code: 'KeyE', modifiers: ['control', 'shift'] } as const

/**
 * The engine checks every profile on every platform, and one refused default stops the whole browser half.
 * In a browser on macOS it refuses Control+Shift, and on Linux it allows only a few fixed keys.
 */
export const cycleDefaults = {
  'desktop:macos': controlShift,
  'desktop:windows': controlShift,
  'desktop:linux': controlShift,
  'web:macos': { code: 'KeyE', modifiers: ['meta', 'shift'] },
  'web:windows': controlShift,
} as const
