import z from '@deepseek-ai/schemastery'

/**
 * Without a text, the engine's own prompt is used. Volatile, so that a saved text works without a restart of the plugin.
 */
export const Config = z.object({ text: z.string().volatile() })
