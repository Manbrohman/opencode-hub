import { OpenCode } from '@opencode/client'
import { Service } from '@opencode/client/service'

const endpoint = await Service.ensure()
const client = OpenCode.make({ baseUrl: endpoint.url, headers: Service.headers(endpoint) })
const dir = process.argv[2] || process.cwd()

const ac = new AbortController()
const seen = new Map()

void (async () => {
  try {
    for await (const ev of client.event.subscribe({ signal: ac.signal })) {
      const t = ev.type
      const d = ev.data ?? {}
      const sid = d.sessionID
      if (t === 'session.created') {
        console.log(`[created] sid=${sid?.slice(0, 12)} agent=${d.agent ?? '(none)'} model=${d.model?.id ?? '(none)'}`)
      } else if (t === 'session.agent.selected') {
        console.log(`[agent.selected] sid=${sid?.slice(0, 12)} agent=${d.agent}`)
      } else if (t === 'session.tool.input.started') {
        console.log(`[tool] sid=${sid?.slice(0, 12)} tool=${d.name}`)
      } else if (t === 'session.idle') {
        console.log(`[idle] sid=${sid?.slice(0, 12)}`)
      }
      if (sid) {
        const rec = seen.get(sid) ?? { agent: undefined, tools: new Set() }
        if (d.agent) rec.agent = d.agent
        if (d.name) rec.tools.add(d.name)
        seen.set(sid, rec)
      }
    }
  } catch (e) {
    if (!ac.signal.aborted) console.error('stream ended', e.message)
  }
})()

const session = await client.session.create({ location: { directory: dir } })
console.log('CREATED session', session.id.slice(0, 12), 'agent=', session.agent)
await client.session.prompt({
  sessionID: session.id,
  text: 'Use your subagents to explore this project and report a short summary. Ask the explorer agent to list the files and note anything unusual.'
})

const deadline = Date.now() + 150000
while (Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 3000))
  try {
    const info = await client.session.get({ sessionID: session.id })
    if (info?.outcome) {
      console.log('OUTCOME:', info.outcome)
      break
    }
  } catch {
    /* ignore */
  }
}

console.log('\n=== agents seen ===')
for (const [sid, rec] of seen) {
  console.log(sid.slice(0, 12), 'agent=', rec.agent ?? '?', 'tools=', [...rec.tools].join(','))
}
ac.abort()
process.exit(0)
