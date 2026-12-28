# opencode-hub-plugin

A starter **OpenCode V2 plugin** for [OpenCode Hub](..), demonstrating the
lifecycle-event extension point.

## Why this exists

OpenCode Hub reads agent lifecycle events directly from the shared OpenCode
service via `@opencode/client` (see `src/main/events/agentEvents.ts`). Because
OpenCode V2 is client/server, no HTTP bridge or forwarding plugin is needed for
standard events — the desktop app subscribes to the same event stream the TUI
uses.

This plugin is the extension point for things the client stream does *not* cover:

- custom **RPC** events you invent and expose to the app (`@opencode/plugin` RPC)
- custom **tools** / **commands** / **hooks** that alter OpenCode behavior

## Install

Plugins are loaded from a project's `.opencode/plugins/` directory, or referenced
from `opencode.json(c)`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["./opencode-plugin"]
}
```

Or drop the plugin folder into any project as `.opencode/plugins/opencode-hub/`.

## Structure

- `index.ts` — the **server** part (`Plugin.define({ id, setup(ctx) })`), which
  subscribes to `ctx.event.subscribe()` and logs event types as a demo.
- `package.json` — exposes `.` as the server entrypoint; `@opencode/plugin` is the
  only runtime dependency.

See <https://opencode.ai/docs/build/plugins> for the full plugin API.
