/**
 * One name for a model that hosts spell differently, such as `anthropic/claude-opus-4.8:batch` and `claude-opus-4-8`.
 * Other parts after a colon stay, because they can name another model: Ollama's `qwen3:27b` is a size.
 */
export function modelKey(id: string): string {
  return id.toLowerCase().slice(id.lastIndexOf('/') + 1).replace(/:(?:0|batch|free|tee)$/u, '').replaceAll('.', '-')
}
