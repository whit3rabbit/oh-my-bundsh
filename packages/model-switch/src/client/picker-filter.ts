/** Pure catalog filtering helper (safe to import outside JSX contexts). */

export interface ModelEffortLike {
  readonly id: string
  readonly name: string
  readonly description?: string
}

export interface ModelEntryLike {
  readonly id: string
  readonly name: string
  readonly description?: string
  readonly reasoning?: {
    readonly efforts: readonly ModelEffortLike[]
    readonly defaultEffort?: string
  }
}

export interface ModelGroupLike {
  readonly id: string
  readonly name: string
  readonly models: readonly ModelEntryLike[]
}

/** Filter catalog groups by provider name/id, model name/id, or model description. */
export function filterModelGroups(
  groups: readonly ModelGroupLike[],
  query: string,
): ModelGroupLike[] {
  const term = query.trim().toLowerCase()
  if (term.length === 0) return [...groups]

  return groups.flatMap((group) => {
    const providerMatches = `${group.name} ${group.id}`.toLowerCase().includes(term)
    const models = providerMatches
      ? group.models
      : group.models.filter(model => (
        `${model.name} ${model.id} ${model.description ?? ''}`.toLowerCase().includes(term)
      ))
    return models.length === 0 ? [] : [{ ...group, models }]
  })
}
