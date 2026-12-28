// Capture what `opencode mini` actually emits (spawned the same way the app does:
// a PowerShell PTY that then runs `opencode mini`). Run: npx electron scripts/test-mini.cjs
const { app } = require('electron')
app.disableHardwareAcceleration()

app.whenReady().then(() => {
  try {
    const pty = require('node-pty')
    const term = pty.spawn('powershell.exe', ['-NoLogo'], {
      name: 'xterm-256color',
      cols: 60,
      rows: 20,
      cwd: process.cwd(),
      env: process.env,
      useConpty: true
    })
    let out = ''
    term.onData((d) => {
      out += d
    })
    setTimeout(() => term.write('opencode\r'), 1200)
    setTimeout(() => {
      console.log('=== RAW OUTPUT (last 2500 chars, JSON) ===')
      console.log(JSON.stringify(out.slice(-2500)))
      console.log('\n=== diagnostics ===')
      console.log('alt-screen ENTER (CSI ?1049h):', out.includes('\x1b[?1049h'))
      console.log('alt-screen EXIT  (CSI ?1049l):', out.includes('\x1b[?1049l'))
      console.log('clear screen (CSI 2J):', out.includes('\x1b[2J'))
      const positions = out.match(/\x1b\[\d+;\d+H/g) || []
      console.log('cursor-position seqs (last 6):', JSON.stringify(positions.slice(-6)))
      term.kill()
      app.exit(0)
    }, 9000)
  } catch (e) {
    console.error('ERROR', e && e.message ? e.message : e)
    app.exit(1)
  }
})
