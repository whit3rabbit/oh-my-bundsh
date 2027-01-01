/** Fills the form from the JSON block that most READMEs of MCP servers have. It saves and starts nothing. */
import { useId, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { readPasted, type Entry } from '../entries.ts'
import type { ServerDraft } from '../shared.ts'
import { messageOf } from './api.ts'
import css from './McpPage.module.css'

export function Paste({ onTake, onCancel }: { onTake: (draft: ServerDraft) => void; onCancel: () => void }) {
  const id = useId()
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()
  const [entries, setEntries] = useState<readonly Entry[]>([])
  const choose = (entry: Entry): void => {
    if (entry.draft === undefined) setError(`${entry.name === '' ? 'This server' : entry.name} cannot be added. ${entry.blocked}`)
    else onTake(entry.draft)
  }
  const read = (): void => {
    setError(undefined)
    setEntries([])
    try {
      const found = readPasted(text)
      if (found.length === 1) choose(found[0] as Entry)
      else setEntries(found)
    } catch (failure) { setError(messageOf(failure)) }
  }
  return (
    <div className={css.field}>
      <label htmlFor={`${id}-json`}>JSON from the documentation of the server</label>
      <textarea id={`${id}-json`} rows={6} spellCheck={false} autoComplete="off" placeholder={'{ "mcpServers": { "notes": { "command": "npx", "args": ["-y", "notes-server"] } } }'} value={text} onChange={(event) => { setText(event.target.value) }} />
      {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      {entries.length > 0 && (
        <div className={css.actions} role="group" aria-label="Servers in this JSON">
          {entries.map(entry => <Button key={entry.name} size="sm" variant="outline" onClick={() => { choose(entry) }}>{`Use ${entry.name}`}</Button>)}
        </div>
      )}
      <div className={css.actions}>
        <Button size="sm" variant="outline" disabled={text.trim() === ''} onClick={read}>Fill in the form</Button>
        <Button size="sm" onClick={onCancel}>Close</Button>
      </div>
    </div>
  )
}
