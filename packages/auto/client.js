// Loaded by the Web UI. The worker does everything, so a slow model never blocks the page.
window.__ModuleLoader__.load({
  id: '@bundsh/auto',
  factory() {
    return {
      apply(ctx) {
        ctx.effect(() => {
          let worker
          const start = () => {
            worker = new Worker('/bundsh-auto/worker.js', { type: 'module' })
            worker.onmessage = () => {
              worker.terminate()
              start()
            }
          }
          start()
          return () => worker.terminate()
        })
      },
    }
  },
})
