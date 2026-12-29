/** The question before a program starts, which shows all of what will run. */
import { useEffect, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { PROGRAM_ROUTE, type Program } from '../shared.ts'
import { messageOf, post } from './api.ts'
import { commandLine } from './text.ts'
import css from './McpPage.module.css'

export interface Local {
  readonly name: string
  /** Not there when the settings are of a kind that the page cannot read. */
  readonly command?: string | undefined
  readonly args: readonly string[]
  readonly folder: string
  /** Written by hand without a folder, so the engine uses its own. */
  readonly startFolder?: boolean
}

export function Confirm({ local, action, onCancel, onConfirm }: { local: Local; action: string; onCancel: () => void; onConfirm: () => void }) {
  const { name, command, args, folder, startFolder } = local
  const [program, setProgram] = useState<Program>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    if (command === undefined) return
    let ended = false
    post<Program>(PROGRAM_ROUTE, { command, cwd: folder }).then(
      (found) => { if (!ended) setProgram(found) },
      (failure: unknown) => { if (!ended) setError(messageOf(failure)) },
    )
    return () => { ended = true }
  }, [command, folder])
  return (
    <Modal open tone="warning" title={`Start ${name}?`} closeLabel="Close" onClose={onCancel} className={css.dialog as string}
      footer={(
        <>
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button variant="primary" disabled={error !== undefined || (command !== undefined && program === undefined)} onClick={onConfirm}>{action}</Button>
        </>
      )}>
      <div className={css.confirm}>
        <p>This program runs with your permissions and outside the sandbox: now, and each time bundsh starts.</p>
        {command === undefined
          ? <p>The page cannot show what it runs. Look at the server in cordis.patch.yml first.</p>
          : (
              <dl>
                <dt>Command</dt><dd><pre tabIndex={0}>{commandLine(command, args)}</pre></dd>
                <dt>Program</dt><dd>{program?.path ?? '…'}</dd>
                <dt>Folder</dt><dd>{startFolder ? 'The folder that bundsh is started in, whose files can then change what the command does. Edit and save the server to use a fixed folder.' : program?.folder ?? '…'}</dd>
              </dl>
            )}
        {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      </div>
    </Modal>
  )
}
