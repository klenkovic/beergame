import test from 'node:test'
import assert from 'node:assert/strict'
import { exampleNetwork } from '../game/engine/network.ts'
import { networkSession } from '../game/engine/network-solo.ts'
import { listRooms, roomAction } from '../server/rooms.ts'

function create(network = exampleNetwork(), role = 's3', visibility = 'private') {
  return roomAction({ action: 'create', role, name: 'Kim',
    settings: { map: 'network', network, rounds: network.rounds, policy: 'Market', visibility } })
}
const join = ({ code }, role) => roomAction({ action: 'join', role, name: 'Lee', code })
const act = ({ code, token }, action, fields = {}) => roomAction({ code, token, action, ...fields })
const decision = (seat, round, price, orders) => act(seat, 'decision', { round, decision: { price, orders } })
const state = seat => act(seat, 'state')
const denied = (fn, status) => assert.throws(fn, e => e.status === status)

test('network rooms reject invalid maps, strip metadata and keep schedules out of listings and snapshots', () => {
  for (const rounds of [1, 101, 2.5, '5']) denied(() => create({ ...exampleNetwork(), rounds }), 400)
  const map = exampleNetwork()
  map.sites[4].demand = Array(101).fill(711)
  denied(() => create(map), 400)
  map.sites[4].demand = Array(100).fill(711)
  map.sites[4].metadata = { secret: 711 }
  map.links[1].hint = 711
  map.future = 711
  const host = create(map)
  const guest = join(host, 's5')
  const inspected = roomAction({ action: 'inspect', code: host.code })
  for (const snapshot of [host, guest, inspected]) {
    assert.ok(snapshot.settings.network.sites.every(site => !site.demand.length))
    assert.ok(!JSON.stringify(snapshot.settings).includes('711'))
  }
  assert.equal(listRooms()[0].networkName, undefined)
  assert.equal(listRooms()[0].invite, undefined)
  map.name = 'Public example'
  const other = create(map, 's6', 'public')
  const entry = listRooms().find(r => r.invite?.code === other.code)
  assert.equal(entry.networkName, map.name)
  assert.equal(entry.network, undefined)
  map.sites[4].demand[0] = 92
  act(host, 'start')
  assert.equal(state(guest).networkView.history[0].demand, 711)
  assert.equal(state(host).networkLedger, undefined)
  assert.equal(listRooms().find(r => !r.invite).open, 0)
})

test('custom slots support swapping, human reservations, Market AI and pruning valid branches', () => {
  const host = create()
  const player = join(host, 's5')
  const slot = (role, mode) => act(host, 'slot', { role, mode, revision: state(host).revision })
  act(host, 'move', { role: 's3', to: 's5', revision: 1 })
  assert.equal(state(player).you, 's3')
  slot('s1', 'Planner')
  denied(() => slot('s1', 'Unknown'), 400)
  slot('s6', 'human')
  denied(() => act(host, 'start'), 409)
  slot('s6', 'closed')
  denied(() => act(host, 'start'), 409) // South Depot now has no customer.
  slot('s4', 'closed')
  slot('s1', 'Market')
  denied(() => join(host, 's1'), 409)
  const launched = act(host, 'start')
  assert.deepEqual(launched.settings.network.sites.map(s => s.id), ['s1', 's2', 's3', 's5'])
  assert.deepEqual(launched.settings.network.links.map(l => l.to), ['s3', 's3', 's5'])
  denied(() => slot('s6', 'open'), 409)
  denied(() => act(player, 'order', { quantity: 0, round: 1 }), 409)
  for (const orders of [{ s1: 1 }, { s1: 0, s2: 0, s4: 1 }, { s1: 0, s2: -1 }, { s1: 0, s2: 1.5 }]) {
    denied(() => decision(player, 1, 7, orders), 400)
  }
  denied(() => decision(player, 1, 100, { s1: 1, s2: 2 }), 400)
  decision(player, 1, 8, { s1: 0, s2: 2 })
  act(player, 'leave')
  const next = decision(host, 1, 12, { s3: 4 })
  assert.equal(next.networkView.prices.s3, 8)
  assert.equal(next.networkView.history[1].purchases, 28)
  assert.equal(next.slots.find(s => s.role === 's3').mode, 'Market')
})

test('viewer access, private decisions and exact director demand are isolated by site and round', () => {
  const network = { ...exampleNetwork(), rounds: 3 }
  const host = create(network, 'director')
  const shop = join(host, 's5')
  const depot = join(host, 's3')
  const observer = join(host, 'observer')
  const demand = (seat, shop, round, through, quantity) => act(seat, 'demand', { shop, round, through, quantity })
  denied(() => demand(shop, 's5', 1, 2, 1), 403)
  denied(() => demand(host, 's1', 1, 1, 0), 400)
  demand(host, 's5', 1, 3, 19)
  demand(host, 's6', 1, 1, 0)
  demand(host, 's5', 3, 3, null)
  const start = act(host, 'start')
  assert.equal(start.networkLedger[0].s5.demand, 19)
  assert.equal(start.networkLedger[0].s6.demand, 0)
  assert.deepEqual(start.shopOverrides.s5, { 2: 19 })
  assert.equal(state(observer).networkLedger, undefined)
  act(host, 'access', { id: observer.watchId, allow: true })
  denied(() => demand(host, 's5', 1, 2, 0), 409)
  denied(() => demand(observer, 's6', 2, 2, 5), 403)
  denied(() => decision(observer, 1, 8, { s1: 1, s2: 2 }), 403)
  const before = state(shop).networkView
  const locked = decision(depot, 1, 9, { s1: 4, s2: 8 })
  assert.deepEqual(state(depot), locked)
  assert.deepEqual(state(shop).networkView, before)
  assert.equal(state(shop).shopOverrides, undefined)
  assert.equal(state(shop).networkLedger, undefined)
  assert.equal(state(observer).shopOverrides, undefined)
  assert.deepEqual(state(observer).networkLedger[0].s3.orders, { s1: 4, s2: 8 })
  assert.equal(state(observer).networkLedger[0].s3.nextPrice, 9)
  denied(() => decision(depot, 1, 10, { s1: 4, s2: 8 }), 409)
  decision(shop, 1, 24, { s3: 1 })
  assert.equal(state(shop).networkView.history[1].demand, 19)
  assert.equal(state(host).networkLedger[1].s6.demand, 5)
  assert.equal(decision(depot, 1, 9, { s2: 8, s1: 4 }).networkView.history.length, 2)
  denied(() => decision(depot, 1, 9, { s2: 7, s1: 4 }), 409)
  decision(shop, 2, 6, { s3: 0 })
  const end = decision(depot, 2, 7, { s1: 0, s2: 0 })
  assert.equal(end.phase, 'finished')
  assert.equal(end.networkLedger[2].s5.demand, 6) // Restored base 4 × 150%.
  assert.deepEqual(end.networkLedger, state(observer).networkLedger)
  assert.deepEqual(decision(shop, 2, 6, { s3: 0 }).networkLedger, end.networkLedger)
})

test('solo replay and a hosted skirmish use identical pricing, demand and AI over a custom length', () => {
  const network = { ...exampleNetwork(), rounds: 23 }
  network.sites[4].demand = [0, 5, 6, 14]
  const solo = networkSession({ network, version: 2, role: 's3', decisions: [] })
  const host = create(network)
  let live = act(host, 'start')
  for (let r = 1; r < network.rounds; r++) {
    assert.deepEqual(live.networkView, solo.view())
    const orders = { s1: r % 7, s2: r % 5 }
    const price = 6 + r % 4
    solo.submit(r, { orders, price })
    live = decision(host, r, price, orders)
  }
  assert.deepEqual(live.networkLedger, networkSession(solo.save()).results())
})
