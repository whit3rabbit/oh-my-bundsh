/**
 * Structural narrowing of DSH's `PendingQuestion` carrier to a plan review,
 * avoiding any runtime import from `@deepseek-ai/dsh-client-ui-user-questions`.
 */

export interface QuestionOptionLike {
  readonly label: string
  readonly description?: string
}

export interface QuestionItemLike {
  readonly id: string
  readonly question: string
  readonly detail?: string
  readonly multiSelect?: boolean
  readonly options?: readonly QuestionOptionLike[]
  readonly intent?: {
    readonly kind?: string
    readonly approve?: string
  }
}

export interface PendingQuestionLike<TSessionId extends string = string> {
  readonly kind: string
  readonly key: string
  readonly sessionId: TSessionId
  readonly questions: readonly QuestionItemLike[]
  answer(answer: { answers: { id: string; selected: string[] }[] }): Promise<void>
  dismiss(): Promise<void>
  snapshot?(): { readonly channel: string }
}

export interface PlanReview {
  id: string
  question: string
  plan: string
  approve: QuestionOptionLike
  decline?: QuestionOptionLike
}

/** Check whether a composer pending interaction is a question or plan-review carrier. */
export function isQuestionCarrier<TSessionId extends string = string>(
  pendingInteraction: unknown,
): pendingInteraction is PendingQuestionLike<TSessionId> {
  if (typeof pendingInteraction !== 'object' || pendingInteraction === null) return false
  const candidate = pendingInteraction as Partial<PendingQuestionLike>
  return (candidate.kind === 'question' || candidate.kind === 'plan-review')
    && Array.isArray(candidate.questions)
    && typeof candidate.answer === 'function'
    && typeof candidate.dismiss === 'function'
}

/** Narrow a single-question plan-review batch into structured card data. */
export function planReviewOf(questions: readonly QuestionItemLike[]): PlanReview | undefined {
  if (questions.length !== 1) return undefined
  const question = questions[0]
  if (question === undefined) return undefined
  const intent = question.intent
  if (intent?.kind !== 'plan-review' || question.detail === undefined) return undefined
  if (question.multiSelect === true) return undefined
  const options = question.options ?? []
  if (options.length > 2) return undefined
  const approve = options.find(option => option.label === intent.approve)
  if (approve === undefined) return undefined
  const decline = options.find(option => option.label !== intent.approve)
  return {
    id: question.id,
    question: question.question,
    plan: question.detail,
    approve,
    ...(decline === undefined ? {} : { decline }),
  }
}
