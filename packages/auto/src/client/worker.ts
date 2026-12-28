/** Keeps the worker that runs the local model. It does everything, so a slow model never blocks the page. */
export function keepWorker(): () => void {
  let worker: Worker
  const start = (): void => {
    worker = new Worker('/bundsh-auto/worker.js', { type: 'module' })
    worker.onmessage = () => {
      worker.terminate()
      start()
    }
  }
  start()
  return () => { worker.terminate() }
}
