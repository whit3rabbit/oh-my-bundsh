/**
 * The stored grants of this plugin's own flows, as the harness credential seam
 * holds them: records under the `bundsh-providers` scope, one per provider id.
 *
 * The payload is this plugin's own {@link OAuthGrant} shape; the seam treats it
 * as opaque JSON. Values never reach the page, a log, or a settings document:
 * the page learns only that a record exists and what the flow reported as the
 * account and plan.
 */

import type { Context } from '@deepseek-ai/cordis'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import type { CredentialKey, CredentialProvider, CredentialRecord } from '@deepseek-ai/dsh-credentials'
import type { OAuthGrant } from './types.ts'

/** The scope every grant of this plugin's own flows is stored under. */
export const GRANT_SCOPE = 'bundsh-providers'

/** The credential record address for one provider id. */
export function grantKey(providerId: string): CredentialKey {
  return credentialKey(GRANT_SCOPE, providerId)
}

/** The store this plugin reads and writes, when the composition mounts one. */
export function storeOf(ctx: Context): CredentialProvider | undefined {
  return ctx.get('credentials') as CredentialProvider | undefined
}

/** The grant in a stored record, or undefined when it holds none. */
export function grantOf(record: CredentialRecord | undefined): OAuthGrant | undefined {
  return record?.kind === 'grant' && isGrant(record.payload) ? record.payload : undefined
}

/** The stored grant for one provider id, or undefined when the user has not signed in. */
export async function readGrant(ctx: Context, providerId: string): Promise<OAuthGrant | undefined> {
  return grantOf(await storeOf(ctx)?.readRecord(grantKey(providerId)))
}

function isGrant(value: unknown): value is OAuthGrant {
  return typeof value === 'object' && value !== null
    && typeof (value as OAuthGrant).accessToken === 'string'
    && (value as OAuthGrant).accessToken.length > 0
}

/** Store a grant that the user pasted. */
export async function writeGrant(ctx: Context, providerId: string, grant: OAuthGrant): Promise<void> {
  const credentials = storeOf(ctx)
  if (credentials === undefined) throw new Error('This profile mounts no credential store, so the sign-in cannot be kept.')
  await credentials.modifyRecord(grantKey(providerId), async () => ({ kind: 'grant' as const, payload: grant }))
}

/**
 * Sign out. The engine keeps a pasted API key of its own under the same address as its sign-in, and that one stays.
 */
export async function dropGrant(ctx: Context, key: CredentialKey): Promise<void> {
  const store = storeOf(ctx)
  if ((await store?.readRecord(key))?.kind === 'grant') await store!.deleteRecord(key)
}

export interface GrantSummary {
  readonly signedIn: boolean
  readonly account?: string
  readonly plan?: string
}

/** Which of these providers the user is signed in to, for the page. Never a token. */
export async function grantSummary(ctx: Context, keys: ReadonlyMap<string, CredentialKey>): Promise<Record<string, GrantSummary>> {
  const entries = [...keys]
  const records = await Promise.all(entries.map(([, key]) => storeOf(ctx)?.readRecord(key)))
  const out: Record<string, GrantSummary> = {}
  for (let i = 0; i < entries.length; i++) {
    const [id, key] = entries[i]!
    const record = records[i]
    // Only a grant of our own says who it belongs to. The engine's are opaque here.
    const grant = key.toString().startsWith(`${GRANT_SCOPE}/`) ? grantOf(record) : undefined
    out[id] = {
      signedIn: grant !== undefined || (record?.kind === 'grant' && !key.toString().startsWith(`${GRANT_SCOPE}/`)),
      ...(grant?.account === undefined ? {} : { account: grant.account }),
      ...(grant?.plan === undefined ? {} : { plan: grant.plan }),
    }
  }
  return out
}
