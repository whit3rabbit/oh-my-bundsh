/** Pure thinking-effort helpers shared by the host command and browser client. */

export interface EffortOption {
  readonly id: string
  readonly name: string
  readonly description?: string
}

export interface ReasoningSpec {
  readonly efforts: readonly EffortOption[]
  readonly defaultEffort?: string
}

export interface EffortChoice {
  readonly key: string
  /** Undefined means omit `reasoningEffort` (use provider default). */
  readonly effort: string | undefined
  readonly label: string
  readonly description?: string
}

/**
 * Providers whose built-in selector hides `off` unless it is already the model's default.
 * Mirrors `ui-model-selection/src/client/ModelSelect.tsx`.
 */
export const OFF_HIDDEN_PROVIDERS: ReadonlySet<string> = new Set(['deepseek-account', 'deepseek-official'])

export function buildEffortChoices(
  reasoning: ReasoningSpec | undefined,
  providerId: string | undefined,
  providerDefaultLabel = 'Provider default',
): readonly EffortChoice[] {
  if (reasoning === undefined) return []
  const hidesOff = providerId !== undefined && OFF_HIDDEN_PROVIDERS.has(providerId)
  const offered = hidesOff
    ? reasoning.efforts.filter(effort => effort.id !== 'off' || effort.id === reasoning.defaultEffort)
    : reasoning.efforts
  if (offered.length === 0) return []
  return [
    ...(reasoning.defaultEffort === undefined
      ? [{ key: 'provider-default', effort: undefined, label: providerDefaultLabel }]
      : []),
    ...offered.map((effort): EffortChoice => ({
      key: `effort:${effort.id}`,
      effort: effort.id,
      label: effort.name,
      ...(effort.description === undefined ? {} : { description: effort.description }),
    })),
  ]
}

export function effectiveEffortOf(
  selectedEffort: string | undefined,
  reasoning: ReasoningSpec | undefined,
): string | undefined {
  return selectedEffort ?? reasoning?.defaultEffort
}

export function effortLabelOf(
  choices: readonly EffortChoice[],
  effectiveEffort: string | undefined,
  providerDefaultLabel = 'Provider default',
): string {
  return choices.find(choice => choice.effort === effectiveEffort)?.label
    ?? effectiveEffort
    ?? providerDefaultLabel
}

export function cycleEffortChoice(
  choices: readonly EffortChoice[],
  effectiveEffort: string | undefined,
  step: 1 | -1 = 1,
): EffortChoice | undefined {
  if (choices.length === 0) return undefined
  const index = choices.findIndex(choice => choice.effort === effectiveEffort)
  if (index === -1) return step > 0 ? choices[0] : choices[choices.length - 1]
  return choices[(index + step + choices.length) % choices.length]
}

export type ParsedEffortArg =
  | { readonly kind: 'status' }
  | { readonly kind: 'select'; readonly choice: EffortChoice }
  | { readonly kind: 'invalid'; readonly valid: readonly string[] }

export function parseEffortArg(
  raw: string,
  choices: readonly EffortChoice[],
  effectiveEffort: string | undefined,
  defaultEffort: string | undefined,
): ParsedEffortArg {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return { kind: 'status' }
  const lower = trimmed.toLowerCase()
  if (lower === 'next' || lower === 'cycle') {
    const choice = cycleEffortChoice(choices, effectiveEffort, 1)
    return choice === undefined
      ? { kind: 'invalid', valid: choices.map(item => item.effort ?? 'default') }
      : { kind: 'select', choice }
  }
  if (lower === 'prev' || lower === 'previous') {
    const choice = cycleEffortChoice(choices, effectiveEffort, -1)
    return choice === undefined
      ? { kind: 'invalid', valid: choices.map(item => item.effort ?? 'default') }
      : { kind: 'select', choice }
  }
  const match = choices.find(item =>
    (item.effort !== undefined && item.effort.toLowerCase() === lower)
    || item.label.toLowerCase() === lower)
  if (match !== undefined) return { kind: 'select', choice: match }
  if (lower === 'default' || lower === 'auto' || lower === 'reset') {
    const choice = choices.find(item => item.effort === defaultEffort)
    if (choice !== undefined) return { kind: 'select', choice }
  }
  return { kind: 'invalid', valid: choices.map(item => item.effort ?? 'default') }
}
