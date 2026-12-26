import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { handleApi } from '../server/api.ts'
import { roomAction } from '../server/rooms.ts'
import { sitesFor } from '../game/engine/scenario.ts'
import { createSolo } from '../game/engine/solo.ts'

const server = createServer(handleApi)
before(async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
})
after(() => server.close())

async function post(command, status = 200) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/room`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(command),
  })
  const body = await response.json()
  assert.equal(response.status, status, body.error)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  if (status !== 200) assert.equal(typeof body.error, 'string')
  return body
}

const settings = { map: 'river', rounds: 16, policy: 'Echo' }
const create = { action: 'create', name: 'Ada', role: 'shop', settings }
const join = { action: 'join', name: 'Lin', role: 'wholesale' }
const auth = ({ code, token }) => ({ code, token })

test('room actions validate settings, enforce seats and give only the host control', async () => {
  await post({ ...create, settings: { ...settings, map: 'other' } }, 400)
  await post({ ...create, role: 'port' }, 400)
  await post({ ...create, name: ' ' }, 400)
  await post({ ...create, name: 'a'.repeat(5000) }, 413)
  const host = await post(create)
  const code = host.code
  const guest = await post({ ...join, code: code.toLowerCase() })
  assert.notEqual(guest.token, host.token)
  await post({ ...join, code }, 409)
  await post({ ...auth(guest), action: 'start' }, 403)
  await post({ ...auth(host), action: 'replace', role: guest.you }, 409)
  await post({ action: 'state', code, token: 'invalid' }, 401)
  const started = await post({ ...auth(host), action: 'start' })
  assert.equal(started.phase, 'playing')
  assert.equal(started.view.history[0].incomingOrder, 4)
  assert.equal(started.token, undefined)
  await post({ ...join, role: 'depot', code }, 409)
  const publicState = await post({ action: 'inspect', code })
  assert.deepEqual(Object.keys(publicState).sort(), ['code', 'members', 'phase', 'revision', 'settings', 'slots', 'watchers'])
  assert.deepEqual(Object.keys(publicState.members[0]).sort(), ['connected', 'host', 'name', 'role', 'submitted'])
})

test('retries and concurrent submissions resolve exactly once, with private reconnects', async () => {
  const host = await post(create)
  const guest = await post({ ...join, code: host.code })
  await post({ ...auth(host), action: 'start' })
  const guestBefore = await post({ ...auth(guest), action: 'state' })
  const order = { ...auth(host), action: 'order', quantity: 31, round: 1 }
  for (const quantity of [-1, 1.5, '4', null, 10000]) await post({ ...order, quantity }, 400)
  const waiting = await post(order)
  assert.equal(waiting.view.round, 1)
  assert.equal(waiting.view.history[0].order, 31)
  assert.deepEqual(await post({ ...auth(host), action: 'state' }), waiting)
  assert.equal(waiting.members.find(member => member.role === 'shop').submitted, true)
  assert.deepEqual(await post(order), waiting)
  await post({ ...order, quantity: 32 }, 409)
  const before = await post({ ...auth(guest), action: 'state' })
  assert.equal(before.view.history[0].incomingOrder, 0)
  // Only the readiness flag can change in another player's view.
  guestBefore.members.find(member => member.role === 'shop').submitted = true
  assert.deepEqual(before, guestBefore)
  assert.equal(before.results, undefined)
  assert.equal(before.view.history[0].order, undefined)
  const skip = { ...order, ...auth(guest), quantity: 0 }
  const both = await Promise.all([post(skip), post(skip)])
  assert.deepEqual(both[0], both[1])
  assert.equal(both[0].view.round, 2)
  assert.equal(both[0].view.history[1].incomingOrder, 31)
  await post({ ...order, quantity: 4 }, 409)
  await post({ ...order, round: 3 }, 409)
  const [a, b] = await Promise.all([post({ ...skip, round: 2 }), post({ ...order, round: 2 })])
  assert.deepEqual([a.view.round, b.view.round].sort(), [2, 3])
  const latest = await post({ ...auth(host), action: 'state' })
  assert.equal(latest.view.round, 3)
  assert.equal(latest.view.history[2].arrived, 15)
  await post(order, 409)
})

test('host departure passes control and preserves an already submitted order', async () => {
  const host = await post(create)
  const guest = await post({ ...join, code: host.code })
  await post({ ...auth(host), action: 'start' })
  await post({ ...auth(host), action: 'order', round: 1, quantity: 0 })
  assert.deepEqual(await post({ ...auth(host), action: 'leave' }), {})
  await post({ ...auth(host), action: 'state' }, 401)
  const state = await post({ ...auth(guest), action: 'order', round: 1, quantity: 4 })
  assert.equal(state.members[0].host, true)
  assert.equal(state.view.history[1].incomingOrder, 0)
  await post({ ...auth(guest), action: 'leave' })
  await post({ action: 'inspect', code: host.code }, 404)
})

test('a disconnected host can be replaced, and dormant rooms expire', () => {
  const now = Date.now()
  const host = roomAction(create, now)
  const guest = roomAction({ ...join, code: host.code }, now)
  roomAction({ ...auth(host), action: 'start' }, now)
  const poll = { ...auth(guest), action: 'state' }
  roomAction({ ...auth(guest), action: 'order', round: 1, quantity: 0 }, now + 30000)
  const state = roomAction(poll, now + 61000)
  assert.equal(state.members.find(member => member.role === 'shop').connected, false)
  assert.equal(state.members.find(member => member.role === 'wholesale').host, true)
  const next = roomAction({ ...poll, action: 'replace', role: 'shop' }, now + 62000)
  assert.equal(next.view.round, 2)
  assert.equal(next.view.history[1].incomingOrder, 4)
  assert.throws(() => roomAction({ ...auth(host), action: 'state' }, now + 63000), { status: 401 })
  assert.throws(() => roomAction(poll, now + 3 * 60 * 60 * 1000), { status: 404 })
})

test('all eight human seats can finish together and inspect results privately', async () => {
  const roles = sitesFor('harbor')
  const host = await post({ ...create, settings: { ...settings, map: 'harbor' } })
  const others = await Promise.all(roles.slice(1).map(role =>
    post({ ...join, code: host.code, name: role, role })))
  const players = [host, ...others]
  const start = await post({ ...auth(host), action: 'start' })
  assert.equal(start.members.length, 8)
  for (let round = 1; round < 16; round++) {
    await Promise.all(players.map(player =>
      post({ ...auth(player), action: 'order', round, quantity: round })))
  }
  const end = await post({ ...auth(host), action: 'state' })
  assert.equal(end.phase, 'finished')
  assert.equal(end.results.length, 16)
  for (const role of roles) assert.equal(end.results[14].seats[role].order, 15)
  const inspect = await post({ action: 'inspect', code: host.code })
  assert.equal(inspect.results, undefined)
  await post({ ...auth(host), action: 'order', round: 16, quantity: 0 }, 409)
})

test('one online human with Planner bots gets the same outcome as a local skirmish', async () => {
  const options = { map: 'harbor', rounds: 40, policy: 'Planner' }
  const solo = createSolo({ ...options, role: 'depot' })
  const host = await post({ ...create, settings: options, role: 'depot' })
  let state = await post({ ...auth(host), action: 'start' })
  for (let round = 1; round < options.rounds; round++) {
    assert.deepEqual(state.view, solo.view())
    const quantity = round % 7
    solo.submit(round, quantity)
    state = await post({ ...auth(host), action: 'order', quantity, round })
  }
  assert.deepEqual(state.results, solo.results())
})
