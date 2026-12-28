import { OpenCode } from '@opencode/client'
import { Service } from '@opencode/client/service'

const endpoint = await Service.ensure()
const client = OpenCode.make({ baseUrl: endpoint.url, headers: Service.headers(endpoint) })

const list = await client.session.list()
const ping = list.data.find((s) => (s.title || '').toLowerCase().includes('ping'))
if (!ping) {
  console.log('no ping session found')
  process.exit(0)
}
console.log('ping session:', ping.id, '| dir:', ping.location.directory, '| agent:', ping.agent)

const dir = ping.location.directory
const agents = await client.agent.list({ location: { directory: dir } })
console.log('agent.list() for', dir)
console.log(JSON.stringify(agents.data.map((a) => ({ id: a.id, name: a.name, mode: a.mode, hidden: a.hidden, model: a.model })), null, 2))

const md = await client.model.default({ location: { directory: dir } })
console.log('model.default() data:', JSON.stringify(md.data, null, 2))
