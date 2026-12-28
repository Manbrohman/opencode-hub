import { Plugin } from '@opencode/plugin'

export default Plugin.define({
  id: 'opencode-hub',
  async setup(ctx) {
    console.log(`[opencode-hub] loaded in OpenCode ${ctx.app.version} (${ctx.location.directory})`)

    // Observe the server's public event stream. OpenCode Hub reads these same
    // events directly via @opencode/client in the Electron main process, so this
    // plugin is an extension point rather than a required data path. Use it for
    // custom tool/hook behavior or custom RPC events.
    const controller = new AbortController()
    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
          console.log(`[opencode-hub] event: ${event.type}`)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error('[opencode-hub] event stream ended', err)
        }
      }
    })()

    return () => controller.abort()
  }
})
