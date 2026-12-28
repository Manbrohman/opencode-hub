// Patch node-pty's native build to disable Spectre mitigation, so it compiles
// with a stock MSVC toolchain (no "Spectre-mitigated libraries" VS component
// required). Runs automatically before every electron-rebuild.
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..', 'node_modules', 'node-pty')
const files = [
  path.join(root, 'binding.gyp'),
  path.join(root, 'deps', 'winpty', 'src', 'winpty.gyp')
]

let changed = false
for (const file of files) {
  if (!fs.existsSync(file)) continue
  const src = fs.readFileSync(file, 'utf8')
  if (src.includes("'SpectreMitigation': 'Spectre'")) {
    fs.writeFileSync(
      file,
      src.replace(/'SpectreMitigation': 'Spectre'/g, "'SpectreMitigation': 'false'"),
      'utf8'
    )
    console.log('[patch-node-pty] patched', path.relative(root, file))
    changed = true
  }
}

// Force node-gyp to regenerate the .vcxproj files from the patched .gyp sources.
const buildDir = path.join(root, 'build')
if (fs.existsSync(buildDir)) {
  fs.rmSync(buildDir, { recursive: true, force: true })
  console.log('[patch-node-pty] removed stale generated build dir')
}

if (!changed) {
  console.log('[patch-node-pty] no Spectre flags found (already patched or clean)')
}
