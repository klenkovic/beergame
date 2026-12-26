import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createScenario, sitesFor } from '../game/engine/scenario.ts'
import { createSolo } from '../game/engine/solo.ts'
import { restore } from '../game/engine/campaign.ts'
import { roomAction } from '../server/rooms.ts'

const settings = { map: 'harbor', rounds: 16, policy: 'Echo' }
function create() {
  const { code, token } = roomAction({ action: 'create', settings, name: 'Host', role: 'shop' })
  const host = (action, data) => roomAction({ code, token, action, ...data })
  const edit = (role, mode) => host('slot', { role, mode, revision: host('state').revision })
  const join = role => roomAction({ action: 'join', name: 'Guest', role, code })
  return { host, edit, join, code }
}

test('host manages capacity, human reservations, AI choices and stale edits', () => {
  const { host, edit, join, code } = create()
  assert.equal(host('state').slots.length, 8)
  assert.throws(() => edit('shop', 'closed'), { status: 409 })
  assert.throws(() => edit('market', 'invalid'), { status: 400 })
  assert.throws(() => edit('unknown', 'closed'), { status: 400 })
  edit('market', 'human')
  edit('wholesale', 'Planner')
  const { revision } = edit('port', 'closed')
  assert.throws(() => join('wholesale'), { status: 409 })
  assert.throws(() => join('port'), { status: 409 })
  assert.throws(() => host('start'), { status: 409 })
  const { token } = join('market')
  const guest = (action, data) => roomAction({ code, token, action, ...data })
  assert.throws(() => guest('slot', { role: 'shop', mode: 'closed', revision: revision + 1 }), { status: 403 })
  assert.throws(() => guest('move', { role: 'market', to: 'port', revision: revision + 1 }), { status: 403 })
  assert.throws(() => host('slot', { revision, role: 'market', mode: 'closed' }), { status: 409 })
  assert.throws(() => host('start', { revision }), { status: 409 })
  const swap = host('move', { role: 'shop', to: 'market', revision: host('state').revision })
  assert.equal(swap.you, 'market')
  assert.equal(guest('state').you, 'shop')
  assert.equal(guest('state').members.find(m => m.host).role, 'market')
  const move = host('move', { role: 'shop', to: 'port', revision: swap.revision })
  assert.equal(move.slots[0].mode, 'closed')
  assert.equal(guest('state').you, 'port')
  edit('port', 'Overreact')
  assert.throws(() => guest('state'), { status: 401 })
  const started = host('start')
  assert.equal(started.view.history[0].incomingOrder, 3)
  assert.throws(() => edit('depot', 'closed'), { status: 409 })
  assert.throws(() => host('move', { role: 'market', to: 'depot', revision: started.revision }), { status: 409 })
})

test('closed docks preserve the crossing while closed endpoints inherit no stock, orders or cost', () => {
  const { host, edit } = create()
  for (const id of ['market', 'wholesale', 'port', 'depot', 'storage', 'brewery']) edit(id, 'closed')
  edit('freight', 'Planner')
  const initial = host('start')
  assert.equal(initial.view.leadTime, 3)
  let state
  for (let round = 1; round < 16; round++) {
    state = host('order', { round, quantity: round === 1 ? 10 : 0 })
  }
  for (const { seats } of state.results) assert.deepEqual(Object.keys(seats), ['shop', 'freight'])
  const [first, second, third, fourth] = state.results
  assert.equal(first.seats.shop.cost + first.seats.freight.cost, 27)
  assert.equal(second.seats.freight.incomingOrder, 10)
  assert.equal(second.seats.freight.shipped, 10)
  assert.equal(second.seats.freight.order, 8) // Planner targets 13 cases and has 5 left in stock
  assert.equal(third.seats.shop.arrived, 0)
  assert.equal(fourth.seats.shop.arrived, 10)
  assert.equal(fourth.seats.freight.arrived, 8)
})

test('a single remaining seat produces locally and serves customers in online and saved solo play', () => {
  const { host, edit } = create()
  host('move', { role: 'shop', to: 'depot', revision: 0 })
  for (const id of sitesFor('harbor')) if (id !== 'depot') edit(id, 'closed')
  const options = { ...settings, role: 'depot', active: ['depot'] }
  const solo = createSolo(options)
  assert.deepEqual(host('start').view, solo.view())
  const orders = []
  for (let round = 1; round < 16; round++) {
    const quantity = round === 1 ? 9 : 0
    orders.push(quantity)
    solo.submit(round, quantity)
    const online = host('order', { round, quantity })
    assert.deepEqual(online.view, solo.view())
    if (round === 2) {
      assert.equal(online.view.history[2].arrived, 9)
      assert.equal(online.view.history[2].incomingOrder, 3)
    }
    if (online.phase === 'finished') assert.deepEqual(online.results, solo.results())
  }
  assert.deepEqual(restore({ version: 2, options, orders, mission: null }).game.results(), solo.results())
})

test('all nonempty slot combinations form playable chains in map order', () => {
  for (const map of ['river', 'harbor']) {
    const layout = sitesFor(map)
    for (let mask = 1; mask < 2 ** layout.length; mask++) {
      const active = layout.filter((_, i) => mask & (1 << i))
      const game = createSolo({ ...settings, map, active, role: active[0] })
      for (let round = 1; round < 16; round++) game.submit(round, 4)
      assert.deepEqual(Object.keys(game.results().at(-1).seats), active)
    }
  }
  for (const invalid of [[], ['shop', 'shop'], ['market'], ['depot', 'shop']]) {
    assert.throws(() => createScenario('river', 16, invalid))
  }
  assert.throws(() => createSolo({ ...settings, active: ['market'], role: 'shop' }))
})
