/** The sign-in panel for a provider that signs in with a subscription. */

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ProviderCatalogEntry } from '../types.ts'
import type { DshPrimitives } from './dsh-types.ts'
import { hostText, termsText } from './host-text.ts'
import { trOf, type Translate } from './locales.ts'
import {
  answerAttempt,
  cancelAttempt,
  importCredential,
  signOut,
  startAttempt,
  watchAttempt,
  type AttemptState,
  type GrantStatus,
} from './oauth.ts'

export interface OAuthSignInProps {
  readonly ui: DshPrimitives
  /** The framework's `t` seat, handed down from the page. */
  readonly t?: Translate
  readonly entry: ProviderCatalogEntry
  /** Which grants exist right now, to show this provider's state. */
  readonly status: GrantStatus
  /** The provider is already in the settings. */
  readonly saved: boolean
  /** Called after a sign-in or sign-out, so the page reloads its state. */
  readonly onChanged: () => void
  /** Whether a sign-in is under way, which ends when this panel goes away. */
  readonly onActive?: (active: boolean) => void
}

const messageOf = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause)

/** Nothing starts, and nothing is stored, before the terms note is accepted. */
export function OAuthSignIn({ ui, t, entry, status, saved, onChanged, onActive }: OAuthSignInProps) {
  // A composition without a `t` seat (the tests) reads English.
  const tr = useMemo(() => trOf(t), [t])
  const oauth = entry.oauth
  const [accepted, setAccepted] = useState(false)
  const [attempt, setAttempt] = useState<AttemptState | undefined>()
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const [answer, setAnswer] = useState('')
  const [pasting, setPasting] = useState(false)
  const [pasted, setPasted] = useState('')
  const [importing, setImporting] = useState(false)
  /** Aborted when the panel goes away. */
  const gone = useRef<AbortController | undefined>(undefined)

  useEffect(() => {
    const controller = new AbortController()
    gone.current = controller
    return () => controller.abort()
  }, [])

  const promptId = useId()
  const active = starting || attempt?.outcome === 'running'
  useEffect(() => { onActive?.(active) }, [active, onActive])

  if (oauth === undefined) return null
  const grant = status[entry.provider]
  const signedIn = grant?.signedIn === true

  const begin = async (): Promise<void> => {
    const signal = gone.current?.signal
    if (starting || !accepted || signal === undefined) return
    setStarting(true)
    setError(undefined)
    setAttempt(undefined)
    setAnswer('')
    try {
      const id = await startAttempt(entry.provider)
      // Nobody would see the rest of it, and it would hold a port or keep asking the provider.
      const leave = (): void => { void cancelAttempt(id).catch(() => {}) }
      if (signal.aborted) {
        leave()
        return
      }
      signal.addEventListener('abort', leave, { once: true })
      try {
        const last = await watchAttempt(id, setAttempt, { signal })
        if (signal.aborted) return
        if (last === undefined) {
          setAttempt(undefined)
          setError(tr('signInLost'))
        }
      } finally {
        signal.removeEventListener('abort', leave)
      }
      onChanged()
    } catch (cause) {
      setAttempt(undefined)
      setError(messageOf(cause))
    } finally {
      setStarting(false)
    }
  }

  /** The watch above then sees how it ended. */
  const stop = async (id: string): Promise<void> => {
    await cancelAttempt(id).catch((cause: unknown) => { setError(messageOf(cause)) })
  }

  const forget = async (): Promise<void> => {
    setError(undefined)
    try {
      await signOut(entry.provider)
      setAttempt(undefined)
      onChanged()
    } catch (cause) {
      setError(messageOf(cause))
    }
  }

  const reply = async (id: string, value: string): Promise<void> => {
    setAnswer('')
    await answerAttempt(id, value).catch((cause: unknown) => { setError(messageOf(cause)) })
  }

  const bring = async (): Promise<void> => {
    if (importing || !accepted || pasted.trim() === '') return
    setImporting(true)
    setError(undefined)
    try {
      await importCredential(entry.provider, pasted)
      setPasted('')
      setPasting(false)
      setAttempt(undefined)
      onChanged()
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setImporting(false)
    }
  }

  const running = attempt?.outcome === 'running'
  const done = attempt !== undefined && !running

  return (
    <div className="bpv-field bpv-oauth">
      <div className="bpv-field-head">
        <span className="bpv-label">{tr('subscriptionLabel')}</span>
        {signedIn && <span className="bpv-badge bpv-badge-ok">{tr('badgeSignedIn')}</span>}
      </div>

      <div className="bpv-banner bpv-banner-warn bpv-tos">
        <p>{termsText(entry.provider, oauth.tosNote, tr)}</p>
        <label className="bpv-tos-accept">
          <input
            type="checkbox"
            checked={accepted}
            disabled={running}
            onChange={(e) => { setAccepted(e.target.checked) }}
          />
          {' '}{tr('tosAccept')}
        </label>
      </div>

      {signedIn && (grant.account || grant.plan) && (
        <p className="bpv-hint">
          {tr('signedInStatus', {
            account: grant.account ? tr('asAccount', { account: grant.account }) : '',
            plan: grant.plan ? tr('planSuffix', { plan: grant.plan }) : '',
          })}
        </p>
      )}

      {!running && (
        <ui.Button variant="outline" size="sm" type="button" disabled={!accepted || starting} onClick={() => void begin()}>
          {starting ? tr('starting') : signedIn ? tr('signInAgain') : tr('startSignIn')}
        </ui.Button>
      )}

      {oauth.importHint !== undefined && !running && (
        <div className="bpv-oauth-import">
          <button
            type="button"
            className="bpv-toggle-btn"
            aria-expanded={pasting}
            onClick={() => setPasting(open => !open)}
          >
            <span>{pasting ? '▾' : '▸'} {tr('useSaved')}</span>
          </button>
          {pasting && (
            <>
              <p className="bpv-hint">
                {hostText(oauth.importHint, tr)} {tr('importNote')}
              </p>
              <div className="bpv-model-add">
                <input
                  className="bpv-input bpv-input-sm"
                  type="password"
                  aria-label={tr('tokenAria')}
                  placeholder={tr('pastePlaceholder')}
                  value={pasted}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => { setPasted(e.target.value) }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); void bring() }
                  }}
                />
                <ui.Button variant="outline" size="sm" type="button" disabled={!accepted || pasted.trim() === '' || importing} onClick={() => void bring()}>
                  {importing ? tr('checking') : tr('useIt')}
                </ui.Button>
              </div>
            </>
          )}
        </div>
      )}

      {attempt !== undefined && (
        <div className="bpv-oauth-run">
          {attempt.notices.map((notice, index) => (
            <p key={index} className="bpv-hint">
              {hostText(notice.message, tr)}
              {notice.url !== undefined && (
                <> <a className="bpv-link" href={notice.url} target="_blank" rel="noreferrer">{tr('openPage')}</a>
                  {notice.code !== undefined && <span>{tr('andEnter')}<code className="bpv-oauth-code">{notice.code}</code></span>}
                </>
              )}
            </p>
          ))}
          {attempt.prompt !== undefined && (
            <div className="bpv-oauth-prompt">
              <p className="bpv-hint" id={promptId}>{hostText(attempt.prompt.message, tr)}</p>
              {attempt.prompt.kind === 'select' && attempt.prompt.options !== undefined ? (
                attempt.prompt.options.map(option => (
                  <ui.Button key={option.id} variant="outline" size="sm" type="button" onClick={() => void reply(attempt.id, option.id)}>
                    {option.label}
                  </ui.Button>
                ))
              ) : (
                <div className="bpv-model-add">
                  <input
                    className="bpv-input bpv-input-sm"
                    type={attempt.prompt.kind === 'secret' ? 'password' : 'text'}
                    aria-labelledby={promptId}
                    placeholder={attempt.prompt.placeholder ?? ''}
                    value={answer}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(e) => { setAnswer(e.target.value) }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); void reply(attempt.id, answer) }
                    }}
                  />
                  <ui.Button variant="outline" size="sm" type="button" disabled={answer.trim() === ''} onClick={() => void reply(attempt.id, answer)}>{tr('send')}</ui.Button>
                </div>
              )}
            </div>
          )}
          {done && (
            <div className={`bpv-banner ${attempt.outcome === 'authorized' ? 'bpv-banner-ok' : 'bpv-banner-err'}`}>
              {attempt.outcome === 'authorized'
                ? saved ? tr('signedInDone') : tr('signedInSave')
                : attempt.outcome === 'cancelled'
                  ? tr('signInCancelled')
                  : attempt.error === undefined ? tr('signInFailed') : hostText(attempt.error, tr)}
            </div>
          )}
          {!done && (
            <ui.Button variant="ghost" size="sm" type="button" onClick={() => void stop(attempt.id)}>{tr('cancelSignIn')}</ui.Button>
          )}
        </div>
      )}

      {error !== undefined && <div className="bpv-banner bpv-banner-err">{hostText(error, tr)}</div>}

      {signedIn && !running && (
        <ui.Button variant="ghost" size="sm" type="button" onClick={() => void forget()}>{tr('signOut')}</ui.Button>
      )}
    </div>
  )
}
