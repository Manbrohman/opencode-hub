// Fast smoke test: load node-pty inside Electron (correct ABI) and spawn a
// ConPTY shell, confirming data flows and the process exits. Run via:
//   npx electron scripts/smoke-pty.cjs
const { app } = require('electron')

app.disableHardwareAcceleration()

let finished = false
function done(code) {
  if (finished) return
  finished = true
  setTimeout(() => app.exit(code), 150)
}

app.whenReady().then(() => {
  try {
    const pty = require('node-pty')
    console.log('[smoke] node-pty loaded in Electron OK')
    const term = pty.spawn(process.env.COMSPEC || 'cmd.exe', ['/c', 'echo SMOKE_OK'], {
      name: 'xterm-256color',
      cols: 80,
      rows: 24,
      cwd: 'C:\\',
      useConpty: true
    })
    let buf = ''
    term.onData((d) => {
      buf += d
    })
    term.onExit(({ exitCode }) => {
      console.log('[smoke] pty exited code=' + exitCode + ' output=' + JSON.stringify(buf.trim()))
      if (buf.includes('SMOKE_OK')) {
        console.log('[smoke] PASS')
        done(0)
      } else {
        console.log('[smoke] FAIL: expected SMOKE_OK in output')
        done(1)
      }
    })
  } catch (err) {
    console.error('[smoke] FAIL:', err && err.message ? err.message : err)
    done(1)
  }
})

setTimeout(() => {
  console.error('[smoke] TIMEOUT')
  done(1)
}, 15000)
