import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once, on } from 'node:events'
import { createServer } from 'node:http'
import { handleApi } from '../server/api.ts'
import { exampleNetwork } from '../game/engine/network.ts'
import { attachLive } from '../server/live.ts'

async function roomClient(t) {
  let base = process.env.BEERGAME_TEST_URL
  if (!base) {
    const server = createServer(handleApi)
    attachLive(server)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    base = 'http://127.0.0.1:' + server.address().port
    t.after(() => server.close())
  }
  async function post(command) {
    const res = await fetch(base + '/api/room', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
    })
    assert.equal(res.status, 200)
    return res.json()
  }
  async function connect({ code, token }) {
    const socket = new WebSocket(base.replace(/^http/, 'ws') + '/api/live')
    t.after(() => socket.close())
    const messages = on(socket, 'message', { signal: t.signal })
    await once(socket, 'open')
    const send = command => socket.send(JSON.stringify(command))
    send({ action: 'state', code, token })
    return {
      send, close: () => socket.close(),
      async next(type = 'reply') {
        const { value: [event] } = await messages.next()
        const message = JSON.parse(event.data)
        assert.equal(message.type, type, message.message)
        assert.equal(message.room?.token, undefined)
        return message.room ?? message
      },
    }
  }

  return { post, connect }
}

test('live rooms push private updates, restore locked orders and settle once', { timeout: 8000 }, async t => {
  const { post, connect } = await roomClient(t)
  const host = await post({ action: 'create', name: 'Ada', role: 'shop',
    settings: { map: 'river', rounds: 16, policy: 'Echo' } })
  let a = await connect(host)
  assert.equal((await a.next()).members.length, 1)
  const guest = await post({ action: 'join', name: 'Lin', role: 'wholesale', code: host.code })
  assert.equal((await a.next('update')).members.length, 2)
  const invalid = await connect({ code: host.code, token: 'invalid' })
  assert.equal((await invalid.next('error')).status, 401)
  const b = await connect(guest)
  assert.equal((await b.next()).you, 'wholesale')
  b.send({ action: 'start', token: host.token })
  assert.equal((await b.next('error')).status, 403)
  a.send({ action: 'slot', revision: 1, role: 'depot', mode: 'closed' })
  const edited = await a.next()
  assert.equal(edited.slots[2].mode, 'closed')
  assert.deepEqual((await b.next('update')).slots, edited.slots)
  a.send({ action: 'move', revision: edited.revision, role: 'wholesale', to: 'brewery' })
  const moved = await a.next()
  assert.equal((await b.next('update')).you, 'brewery')
  a.send({ action: 'start', revision: moved.revision })
  assert.equal((await a.next()).phase, 'playing')
  const before = await b.next('update')
  a.send({ action: 'order', round: 1, quantity: 0 })
  const locked = await a.next()
  assert.equal(locked.view.history[0].order, 0)
  const waiting = await b.next('update')
  assert.equal(waiting.members[0].submitted, true)
  assert.deepEqual(waiting.view, before.view)
  assert.equal(waiting.results, undefined)
  a.close()
  a = await connect(host)
  assert.deepEqual(await a.next(), locked)
  a.send({ action: 'order', round: 1, quantity: 9 })
  assert.equal((await a.next('error')).status, 409)
  b.send({ action: 'order', round: 1, quantity: 4 })
  assert.equal((await b.next()).view.round, 2)
  assert.equal((await a.next('update')).view.round, 2)
  b.send({ action: 'leave' })
  await b.next('left')
  assert.equal((await a.next('update')).members.length, 1)
  const request = await post({ action: 'join', name: 'Teacher', role: 'director', code: host.code })
  const pending = await a.next('update')
  const viewer = await connect(request)
  assert.equal((await viewer.next()).ledger, undefined)
  a.send({ action: 'access', id: pending.requests[0].id, allow: true })
  assert.equal((await a.next()).ledger, undefined)
  assert.equal((await viewer.next('update')).ledger[0].seats.shop.order, 0)
  viewer.send({ action: 'demand', round: 3, through: 3, quantity: 19 })
  assert.deepEqual((await viewer.next()).overrides, { 3: 19 })
  a.send({ action: 'order', round: 2, quantity: 2 })
  assert.equal((await a.next()).view.history[2].incomingOrder, 19)
  assert.equal((await viewer.next('update')).ledger[2].demand, 19)
  a.send({ action: 'access', id: request.watchId, allow: false })
  assert.deepEqual((await a.next()).watchers, [])
  assert.equal((await viewer.next('error')).status, 401)
  a.send({ action: 'leave' })
  await a.next('left')
})

test('custom map upload and split decisions survive WebSocket reconnect without revealing future demand', { timeout: 8000 }, async t => {
  const { post, connect } = await roomClient(t)
  const network = { ...exampleNetwork(), rounds: 2 }
  // Exercise an upload above the usual 4 KiB command limit.
  const id = key => key.padEnd(41, 'a')
  for (let i = 7; i <= 8; i++) {
    network.sites.push({ ...network.sites[4], id: 's' + i, name: 'Shop ' + i })
    network.links.push({ from: 's3', to: 's' + i, delay: 1 })
  }
  for (const site of network.sites) {
    if (site.kind === 'shop') {
      site.demand = Array(100).fill(997)
      network.links.push({ from: 's1', to: site.id, delay: 2 }, { from: 's2', to: site.id, delay: 1 })
    }
    site.id = id(site.id)
  }
  network.links = network.links.map(l => ({ ...l, from: id(l.from), to: id(l.to) }))
  const settings = { map: 'network', network, rounds: 2, policy: 'Market' }
  assert.ok(JSON.stringify(settings).length > 4096)
  const host = await post({ action: 'create', name: 'Sam', role: id('s3'), settings })
  const guest = await post({ action: 'join', name: 'Pat', role: id('s2'), code: host.code })
  let a = await connect(host)
  const b = await connect(guest)
  await a.next()
  await b.next()
  a.send({ action: 'start' })
  await a.next()
  const before = await b.next('update')
  assert.ok(before.settings.network.sites.every(s => !s.demand.length))
  const orders = { [id('s1')]: 3, [id('s2')]: 5 }
  a.send({ action: 'decision', round: 1, decision: { price: 8, orders } })
  const locked = await a.next()
  assert.deepEqual((await b.next('update')).networkView, before.networkView)
  a.close()
  a = await connect(host)
  assert.deepEqual(await a.next(), locked)
  b.send({ action: 'decision', round: 1, decision: { price: 3, orders: { [id('s2')]: 0 } } })
  const end = await b.next()
  assert.deepEqual((await a.next('update')).networkLedger, end.networkLedger)
  assert.deepEqual(end.networkLedger[0][id('s3')].orders, orders)
  assert.equal(end.networkLedger[1][id('s3')].purchases, 27)
  assert.equal(end.networkLedger[1][id('s3')].price, 8)
  assert.equal(end.phase, 'finished')
})
