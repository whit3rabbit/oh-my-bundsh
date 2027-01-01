/** Directory-scoped Git identity profiles using standard Git `[includeIf "gitdir:..."]`. */
import { useMemo, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  isProfileId, keyBaseName, normalizeProfileDir, PROFILE_DELETE_ROUTE, PROFILE_SAVE_ROUTE, profilePreview, signingChanges, signingOf, wrongValue,
  type GitProfile, type State, type Values,
} from '../shared.ts'
import { ask, messageOf } from './api.ts'
import { hostText } from './host-text.ts'
import { en, type Key as LocaleKey, type Translate } from './locales.ts'
import css from './GitPage.module.css'

interface ProfileDraft {
  readonly id: string
  readonly label: string
  readonly directory: string
  readonly name: string
  readonly email: string
  readonly signing: string
  readonly existing: boolean
}

const slugOf = (label: string): string =>
  label.toLowerCase().replaceAll(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '').slice(0, 48)

const EMPTY: ProfileDraft = { id: '', label: '', directory: '', name: '', email: '', signing: '', existing: false }

export function ProfilesSection({ state, onChange, t }: { state: State; onChange: (more: Partial<State>) => void; t?: Translate }) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: LocaleKey, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  }), [t])
  const profiles = state.profiles ?? []
  const [draft, setDraft] = useState<ProfileDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)

  const editExisting = (profile: GitProfile): void => {
    setNote(null)
    setDraft({
      id: profile.id,
      label: profile.label,
      directory: profile.directory,
      name: profile.values['user.name'] ?? '',
      email: profile.values['user.email'] ?? '',
      signing: signingOf(profile.values, state.keys, state.home),
      existing: true,
    })
  }

  const valuesOf = (entry: ProfileDraft): Values => {
    const base: Values = {}
    if (entry.name.trim()) base['user.name'] = entry.name.trim()
    if (entry.email.trim()) base['user.email'] = entry.email.trim()
    if (entry.signing && entry.signing !== 'other') {
      const patch = signingChanges(entry.signing, {}, state.keys)
      for (const [key, val] of Object.entries(patch)) {
        if (typeof val === 'string') (base as Record<string, string>)[key] = val
      }
    }
    return base
  }

  /** Two profiles may have the same label, but never the same file. */
  const freeId = (slug: string): string => {
    const taken = new Set(profiles.map(({ id }) => id))
    const base = slug || 'profile'
    if (!taken.has(base)) return base
    let more = 2
    while (taken.has(`${base.slice(0, 44)}-${more}`)) more++
    return `${base.slice(0, 44)}-${more}`
  }
  const effectiveId = draft ? (draft.existing ? draft.id : freeId(slugOf(draft.label))) : ''
  const normDir = draft ? normalizeProfileDir(draft.directory) : undefined
  const nameErr = draft && draft.name.trim() !== '' ? wrongValue('user.name', draft.name.trim()) : undefined
  const emailErr = draft && draft.email.trim() !== '' ? wrongValue('user.email', draft.email.trim()) : undefined
  const dirErr = draft && draft.directory.trim() !== '' && !normDir ? tr('dirErr') : undefined
  const idErr = draft && !draft.existing && effectiveId !== '' && !isProfileId(effectiveId) ? tr('idErr') : undefined
  const canSave = draft !== null && draft.label.trim() !== '' && isProfileId(effectiveId) && normDir !== undefined && !nameErr && !emailErr && (draft.name.trim() !== '' || draft.email.trim() !== '' || draft.signing !== '')

  const save = async (): Promise<void> => {
    if (!draft || !normDir) return
    setBusy(true)
    setNote(null)
    try {
      const result = await ask<{ profiles: GitProfile[] }>(PROFILE_SAVE_ROUTE, {
        id: effectiveId,
        label: draft.label.trim(),
        directory: normDir,
        values: valuesOf(draft),
        create: !draft.existing,
      })
      onChange({ profiles: result.profiles })
      setDraft(null)
      setNote({ text: tr('profileSaved', { label: draft.label.trim(), dir: normDir }) })
    } catch (cause) {
      setNote({ text: messageOf(cause), bad: true })
    } finally {
      setBusy(false)
    }
  }

  const remove = async (profile: GitProfile): Promise<void> => {
    setBusy(true)
    setNote(null)
    try {
      const result = await ask<{ profiles: GitProfile[] }>(PROFILE_DELETE_ROUTE, { id: profile.id })
      onChange({ profiles: result.profiles })
      if (draft?.id === profile.id) setDraft(null)
      setNote({ text: tr('profileRemoved', { label: profile.label }) })
    } catch (cause) {
      setNote({ text: messageOf(cause), bad: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={css.part}>
      <h3 className={css.subtitle}>{tr('profilesTitle')}</h3>
      <p className={css.hint}>
        {tr('profIntro1')}<code>~/work/</code>{tr('profIntro2')}<code>~/oss/</code>{tr('profIntro3')}<code>includeIf &quot;gitdir:...&quot;</code>{tr('profIntro4')}
      </p>

      {profiles.length === 0 && draft === null && <p className={css.hint}>{tr('noProfiles')}</p>}
      {profiles.length > 0 && (
        <ul className={css.list}>
          {profiles.map(profile => (
            <li key={profile.id} className={css.card}>
              <div className={css.row}>
                <div className={css.hostMeta}>
                  <div className={css.badges}>
                    <strong>{profile.label}</strong>
                    <span className={`${css.badge} ${profile.active ? css.badgeOk : css.badgeWarn}`}>{profile.active ? tr('activeBadge') : tr('missingInclude')}</span>
                  </div>
                  <div className={css.hint}>
                    <code>{profile.directory}</code>
                    {' · '}
                    {[profile.values['user.name'], profile.values['user.email']].filter(Boolean).join(' ') || tr('noIdentity')}
                    {profile.values['user.signingkey'] ? tr('signedSuffix') : ''}
                  </div>
                </div>
                <Button variant="outline" size="sm" disabled={busy} aria-label={`${tr('edit')}: ${profile.label}`} onClick={() => { editExisting(profile) }}>{tr('edit')}</Button>
                <Button variant="ghost" size="sm" disabled={busy} aria-label={tr('ariaRemoveProfile', { name: profile.label })} onClick={() => { void remove(profile) }}>{tr('remove')}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {draft !== null && (
        <div className={css.card}>
          <div className={css.pair}>
            <div className={css.field}>
              <label className={css.label} htmlFor="bundsh-git-profile-label">{tr('profileLabel')}</label>
              <input id="bundsh-git-profile-label" className={css.input} aria-invalid={Boolean(idErr) || undefined} aria-describedby={idErr ? 'bundsh-git-profile-label-error' : undefined} placeholder={tr('phProfileLabel')} value={draft.label} disabled={busy} onChange={(event) => { setDraft({ ...draft, label: event.currentTarget.value }) }} />
            </div>
            <div className={css.field}>
              <label className={css.label} htmlFor="bundsh-git-profile-dir">{tr('appliesToFolder')}</label>
              <input id="bundsh-git-profile-dir" className={css.input} aria-invalid={Boolean(dirErr) || undefined} aria-describedby={dirErr ? 'bundsh-git-profile-dir-error' : undefined} placeholder="~/work/" spellCheck={false} autoComplete="off" value={draft.directory} disabled={busy} onChange={(event) => { setDraft({ ...draft, directory: event.currentTarget.value }) }} />
              {dirErr && <p id="bundsh-git-profile-dir-error" className={css.error}>{dirErr}</p>}
            </div>
          </div>
          {idErr && <p id="bundsh-git-profile-label-error" className={css.error}>{idErr}</p>}
          <div className={css.pair}>
            <div className={css.field}>
              <label className={css.label} htmlFor="bundsh-git-profile-name">{tr('profileName')}</label>
              <input id="bundsh-git-profile-name" className={css.input} aria-invalid={Boolean(nameErr) || undefined} aria-describedby={nameErr ? 'bundsh-git-profile-name-error' : undefined} placeholder="Ada Lovelace" autoComplete="off" value={draft.name} disabled={busy} onChange={(event) => { setDraft({ ...draft, name: event.currentTarget.value }) }} />
              {nameErr && <p id="bundsh-git-profile-name-error" className={css.error}>{hostText(nameErr, tr)}</p>}
            </div>
            <div className={css.field}>
              <label className={css.label} htmlFor="bundsh-git-profile-email">{tr('profileEmail')}</label>
              <input id="bundsh-git-profile-email" className={css.input} aria-invalid={Boolean(emailErr) || undefined} aria-describedby={emailErr ? 'bundsh-git-profile-email-error' : undefined} placeholder="ada@company.com" autoComplete="off" value={draft.email} disabled={busy} onChange={(event) => { setDraft({ ...draft, email: event.currentTarget.value }) }} />
              {emailErr && <p id="bundsh-git-profile-email-error" className={css.error}>{hostText(emailErr, tr)}</p>}
            </div>
          </div>
          <div className={css.field}>
            <label className={css.label} htmlFor="bundsh-git-profile-signing">{tr('profileSigning')}</label>
            <select id="bundsh-git-profile-signing" className={css.input} value={draft.signing} disabled={busy} onChange={(event) => { setDraft({ ...draft, signing: event.currentTarget.value }) }}>
              <option value="">{tr('inheritSigning')}</option>
              {state.keys.map(entry => (
                <option key={entry.source === 'agent' ? entry.fingerprint : entry.name} value={entry.source === 'agent' ? `agent:${entry.fingerprint}` : `key:${keyBaseName(entry.name)}`}>
                  {entry.source === 'agent' ? tr('optAgentKey', { name: entry.name }) : entry.source === 'pub-only' ? tr('optPubKey', { name: entry.name }) : tr('optSshKey', { name: entry.name })}
                </option>
              ))}
            </select>
          </div>
          {canSave && normDir && (
            <div className={css.changes}>
              <p>{tr('saveAddsRule')}<code>{state.userConfigFile || '~/.gitconfig'}</code>{tr('saveAddsRuleEnd')}</p>
              <pre>{profilePreview(normDir, `${state.profilesFolder ?? ''}/${effectiveId}.gitconfig`, valuesOf(draft))}</pre>
            </div>
          )}
          <div className={css.actions}>
            <Button variant="primary" size="sm" disabled={busy || !canSave} onClick={() => { void save() }}>{tr('saveProfile')}</Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setDraft(null) }}>{tr('cancel')}</Button>
          </div>
        </div>
      )}

      {draft === null && (
        <div className={css.actions}>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => { setNote(null); setDraft(EMPTY) }}>{tr('addProfile')}</Button>
        </div>
      )}
      <div role="status" style={{ display: 'contents' }}>{note !== null && <p className={note.bad ? css.error : css.hint}>{note.text}</p>}</div>
    </section>
  )
}
