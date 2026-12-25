/** ast_grep: read-only search by syntax. See core.ts for origin and copyright. */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool, type SearchResultView, type ToolResult } from '@deepseek-ai/dsh-tools'
import { PATTERN_PARAMETERS, checkArgs, clip, displayPath, groupBy, keepFirst, runAstGrep, splitRoots, type PatternArgs } from './core.ts'
import type { Limits } from './index.ts'

interface Match { path: string; line: number; column: number; text: string; captures: { name: string; value: string }[] }
interface Found { matches: Match[]; total: number; warnings?: string }

export function formatFound({ matches, total, warnings }: Found): string {
  const counted = `${total} ${total === 1 ? 'match' : 'matches'}`
  const parts = [matches.length === total ? `Found ${counted}` : `Showing the first ${matches.length} of ${counted}. Narrow pat, path or include to see the rest.`]
  for (const [path, group] of groupBy(matches, match => match.path)) {
    const rows = group.map(({ line, column, text, captures }) =>
      [`${line}:${column}: ${text}`, ...captures.map(({ name, value }) => `    ${name} = ${value}`)].join('\n'))
    parts.push([path, ...rows].join('\n'))
  }
  if (warnings !== undefined) parts.push(`ast-grep reported:\n${warnings}`)
  return parts.join('\n\n')
}

export function registerSearch(ctx: Context, limits: Limits): void {
  ctx.tools.register(defineTool({
    name: 'ast_grep',
    guidance: {
      order: 'TOOL_GREP',
      text: 'Use ast_grep to search code by syntax, for example every call to a function whatever its arguments or line breaks. Use grep for plain text.',
      retirement: 'The ast_grep tool is no longer available. Its guidance no longer applies.',
    },
    description: 'Search source files for code that matches a syntax pattern. The pattern is code in the target language: `$NAME` matches one node, '
      + '`$$$NAME` matches any number of nodes, `$_` matches one node without capturing it. Example: `console.log($$$ARGS)`. '
      + `Returns up to ${limits.maxMatches} matches grouped by file, with line and column numbers and captures.`,
    parameters: {
      pat: { type: 'string', required: true, description: 'Pattern to match. It must parse as code on its own.' },
      path: { type: 'string', description: 'File or directory to search, or several separated by ";". Defaults to the session workspace.' },
      ...PATTERN_PARAMETERS,
    },
    timeoutMs: limits.timeoutMs,
    isConcurrencySafe: () => true,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          matches: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', required: true },
                line: { type: 'integer', required: true },
                column: { type: 'integer', required: true },
                text: { type: 'string', required: true },
                captures: {
                  type: 'array',
                  required: true,
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: { name: { type: 'string', required: true }, value: { type: 'string', required: true } },
                  },
                },
              },
            },
          },
          total: { type: 'integer', required: true },
          warnings: { type: 'string', description: 'What ast-grep reported, such as a path it could not read.' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: formatFound(value) }],
      presentationMeta: (_args, { matches, total }) => ({ matches: matches.map(({ path, line, text }) => ({ path, line, text })), total }),
    },
    async execute(args: PatternArgs, exec): Promise<Found> {
      checkArgs(args, ['pat', 'path', 'include', 'lang', 'strictness'])
      const { matches, warnings, workdir } = await runAstGrep(ctx, exec, args)
      const shown = matches.slice(0, limits.maxMatches).map(({ file, line, column, text, captures }) => ({
        path: displayPath(file, workdir), line, column, text: clip(text, limits.maxTextBytes),
        captures: captures.map(({ name, value }) => ({ name, value: clip(value, 200) })),
      }))
      return { matches: keepFirst(shown, limits.maxMatches, limits.maxResultBytes), total: matches.length, ...warnings === undefined ? {} : { warnings } }
    },
    presentCall: args => ({
      card: 'generic', kind: 'search', title: `ast_grep ${args.pat}${args.path === undefined ? '' : ` in ${args.path}`}`,
      locations: splitRoots(args.path).map(path => ({ path })),
    }),
    presentResult(_args, result: ToolResult): SearchResultView | undefined {
      const meta = result.meta as { matches?: Pick<Match, 'path' | 'line' | 'text'>[]; total?: number } | undefined
      if (result.isError || !Array.isArray(meta?.matches) || typeof meta.total !== 'number') return undefined
      return {
        card: 'search', shape: 'matches', total: meta.total, truncated: meta.matches.length < meta.total,
        files: [...groupBy(meta.matches, match => match.path)].map(([path, group]) => ({
          path, matches: group.map(({ line, text }) => ({ lineNumber: line, line: text })),
        })),
      }
    },
  }))
}
