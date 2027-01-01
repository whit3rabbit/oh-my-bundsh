/** The MCP servers that the person has in other apps, each with a button that copies it into the form. */
import { useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { AppServers, FoundServer, State } from '../shared.ts'
import { useFound } from './api.ts'
import type { Tr } from './locales.ts'
import { ServerForm, type Copy } from './ServerForm.tsx'
import { SourceIcon } from './SourceIcon.tsx'
import { commandLine, hostText } from './text.ts'
import css from './McpPage.module.css'

/** Without what follows `?`, which can hold a key. The form shows the whole address. */
const targetOf = ({ draft, blocked }: FoundServer, tr: Tr): string => draft === undefined ? hostText(blocked ?? '', tr)
  : draft.transport === 'stdio' ? commandLine(draft.command, draft.args) : draft.url.replace(/[?#].*$/u, '')

function statusOf({ added, disabled }: FoundServer, name: string, tr: Tr): string {
  if (added !== undefined) return added === name ? tr('added') : tr('addedAs', { name: added })
  return disabled ? tr('offThere') : ''
}

export function AppsTab({ state, offline, refresh, tr }: { state: Extract<State, { available: true }>; offline: boolean; refresh: () => Promise<State | undefined>; tr: Tr }) {
  const { apps, error, look } = useFound(offline)
  const [copy, setCopy] = useState<Copy>()
  const [busy, setBusy] = useState(false)
  const again = async (): Promise<void> => {
    setBusy(true)
    await look()
    setBusy(false)
  }
  const open = ({ key, label }: AppServers, { id, digest, draft }: FoundServer): void => {
    if (draft !== undefined) setCopy({ draft, label, origin: { app: key, id, digest } })
  }
  return (
    <>
      <div className={css.heading}>
        <p className={css.note}>{tr('appsNote')}</p>
        <Button size="sm" variant="outline" disabled={busy || offline} onClick={() => { void again() }}>{tr('lookAgain')}</Button>
      </div>
      {error !== undefined && !offline && <p className={css.error} role="alert">{error}</p>}
      {apps !== undefined && apps.every(app => app.servers.length === 0 && app.problems.length === 0) && <p className={css.empty}>{tr('noneFound')}</p>}
      {apps?.filter(app => app.servers.length > 0 || app.problems.length > 0).map(app => (
        <section key={app.key} className={css.group} aria-labelledby={`bundsh-mcp-app-${app.key}`}>
          <h2 id={`bundsh-mcp-app-${app.key}`} className={css.app}><SourceIcon app={app.key} label={app.label} />{app.label}</h2>
          {app.problems.map(problem => <p key={problem} className={css.error}>{hostText(problem, tr)}</p>)}
          <ul className={css.rows}>
            {app.servers.map(server => (
              <li key={server.id} className={css.found} data-server={server.name}>
                <div className={css.name}>{server.name}</div>
                <span className={css.status}>{statusOf(server, server.draft?.name ?? server.name, tr)}</span>
                {server.draft !== undefined && server.added === undefined
                  ? <Button size="sm" variant="outline" aria-label={tr('addFromAria', { name: server.name, app: app.label })} disabled={offline} onClick={() => { open(app, server) }}>{tr('add')}</Button>
                  : <span />}
                <div className={css.target}>{targetOf(server, tr)}</div>
                {server.project !== undefined && <div className={css.target}>{tr('onlyFor', { project: server.project })}</div>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {copy !== undefined && <ServerForm state={state} copy={copy} refresh={async () => { const next = await refresh(); await look(); return next }} onClose={() => { setCopy(undefined) }} tr={tr} />}
    </>
  )
}
