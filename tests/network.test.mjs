import { networkSession } from '../game/engine/network-solo.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  advanceNetwork, exampleNetwork, networkBot, networkView, startNetwork, validateNetwork,
} from '../game/engine/network.ts'

// Two sources converge on one depot. Each retail customer has its own demand
// and shipping time. These fixtures are independent of the editor preset.
function crossroads() {
  return {
    name: 'Crossroads', rounds: 16,
    sites: [
      { id: 's1', name: 'Hills', kind: 'brewery', x: 15, y: 25, price: 3, demand: [] },
      { id: 's2', name: 'Fields', kind: 'brewery', x: 15, y: 75, price: 7, demand: [] },
      { id: 's3', name: 'Hub', kind: 'depot', x: 50, y: 50, price: 8, demand: [] },
      { id: 's4', name: 'Plaza', kind: 'shop', x: 85, y: 25, price: 10, demand: [2, 5] },
      { id: 's5', name: 'Station', kind: 'shop', x: 85, y: 75, price: 12, demand: [6, 3, 0] },
    ],
    links: [
      { from: 's1', to: 's3', delay: 1 }, { from: 's2', to: 's3', delay: 2 },
      { from: 's3', to: 's4', delay: 1 }, { from: 's3', to: 's5', delay: 2 },
    ],
  }
}

function decisions({ brew = 0, hills = 0, fields = 0, plaza = 0, station = 0 } = {}) {
  return {
    s1: { price: 3, orders: { s1: brew } },
    s2: { price: 7, orders: { s2: 0 } },
    s3: { price: 8, orders: { s1: hills, s2: fields } },
    s4: { price: 10, orders: { s3: plaza } },
    s5: { price: 12, orders: { s3: station } },
  }
}

test('split purchases keep distinct prices, shipment times and pending balances', () => {
  const opening = startNetwork(crossroads())
  const choices = decisions({ brew: 5, hills: 7, fields: 5 })
  choices.s1.price = 11
  let match = advanceNetwork(opening, 1, choices)
  assert.equal(opening.history[0].s3.orders, undefined)
  const { s1, s2, s3 } = match.history[1]
  assert.equal(s1.price, 11)
  assert.equal(s1.revenue, 21)
  assert.equal(s2.revenue, 35)
  assert.equal(s3.purchases, 56)
  assert.equal(s1.profit, 21 - 8 - 10) // 8 cases held, 5 brewed at $2
  assert.equal(s1.pending, 5)
  assert.equal(s3.pending, 12)
  assert.equal(s3.received, 0)
  assert.equal(s3.suppliers.s1.pending, 7)
  assert.equal(s3.suppliers.s2.pending, 5)
  match = advanceNetwork(match, 2, decisions())
  assert.equal(match.history[2].s1.received, 5)
  assert.equal(match.history[2].s1.pending, 0)
  assert.equal(match.history[2].s3.suppliers.s1.received, 7)
  assert.equal(match.history[2].s3.pending, 5)
  match = advanceNetwork(match, 3, decisions())
  assert.equal(match.history[3].s3.suppliers.s2.received, 5)
  assert.equal(match.history[3].s3.pending, 0)
  assert.equal(match.history[3].s3.purchases, 0)
})

test('oldest requests take priority and each partial shipment retains its original quote', () => {
  const first = decisions({ hills: 7, fields: 5, plaza: 18, station: 12 })
  first.s3.price = 10
  let match = advanceNetwork(startNetwork(crossroads()), 1, first)
  const hub = match.history[1].s3
  assert.equal(hub.shipped, 15)
  assert.equal(hub.backlog, 15)
  assert.equal(hub.operating, 30)
  assert.equal(hub.revenue, 15 * 8)
  assert.equal(hub.buyers.s4.shipped, 9)
  assert.equal(hub.buyers.s5.shipped, 6)
  assert.equal(match.history[1].s4.purchases, 9 * 8)
  assert.equal(match.history[1].s5.purchases, 6 * 8)

  // Seven units arrive in round 3. The older 9:6 claim wins all seven,
  // divided 4:3 by largest remainder even with a large new Plaza order.
  match = advanceNetwork(match, 2, decisions({ hills: 7, plaza: 50 }))
  const third = match.history[2]
  assert.equal(third.s3.buyers.s4.shipped, 4)
  assert.equal(third.s3.buyers.s5.shipped, 3)
  assert.equal(third.s3.revenue, 7 * 8)
  assert.equal(third.s4.received, 9)
  assert.equal(third.s5.received, 0)
  assert.equal(third.s4.pending, 18 + 50 - 9)
  assert.equal(third.s5.pending, 12)
  // Twelve units arrive together, settling the remaining eight old claims
  // and four of the new ones at the higher price.
  match = advanceNetwork(match, 3, decisions())
  const fourth = match.history[3]
  assert.equal(fourth.s3.received, 12)
  assert.equal(fourth.s3.buyers.s5.backlog, 0)
  assert.equal(fourth.s3.buyers.s4.backlog, 46)
  assert.equal(fourth.s3.revenue, 8 * 8 + 4 * 10)
  assert.equal(fourth.s4.purchases + fourth.s5.purchases, fourth.s3.revenue)
  assert.equal(fourth.s5.received, 6)
})

test('equal claims use stable buyer IDs regardless of route and site iteration order', () => {
  const network = crossroads()
  const choices = decisions({ plaza: 10, station: 10 })
  const settle = () => advanceNetwork(startNetwork(network), 1, choices).history
  const forward = settle()
  assert.equal(forward[1].s3.buyers.s4.shipped, 8)
  assert.equal(forward[1].s3.buyers.s5.shipped, 7)
  network.links.reverse()
  network.sites.reverse()
  assert.deepEqual(settle(), forward)
})

test('each shop follows its own repeating demand and responds only to its own next price', () => {
  const first = decisions()
  first.s4.price = 15
  const second = decisions()
  second.s5.price = 30
  let match = advanceNetwork(startNetwork(crossroads()), 1, first)
  assert.equal(match.history[1].s4.revenue, 3 * 15)
  match = advanceNetwork(match, 2, second)
  const third = decisions()
  third.s5.price = 30
  match = advanceNetwork(match, 3, third)
  assert.deepEqual(match.history.map(r => r.s4.demand), [2, 3, 2, 5])
  assert.deepEqual(match.history.map(r => r.s5.demand), [6, 3, 0, 0])
  assert.deepEqual(match.transit, [])
  for (const row of match.history) {
    for (const account of Object.values(row)) {
      assert.equal(account.pending, 0)
      assert.equal(account.received, 0)
      assert.equal(account.purchases, 0)
    }
  }
})

test('a seat and its bot receive detached local information with no other orders or future demand', () => {
  const other = crossroads()
  other.sites[3].demand.push(934)
  const a = advanceNetwork(startNetwork(crossroads()), 1, decisions())
  const b = advanceNetwork(startNetwork(other), 1, decisions({ fields: 51, station: 12 }))
  const view = networkView(a, 's4')
  const altered = networkView(b, 's4')
  assert.deepEqual(view, altered)
  assert.deepEqual(Object.keys(view).sort(), ['finished', 'history', 'prices', 'rounds', 'sources'])
  assert.deepEqual(networkBot(view), networkBot(altered))
  assert.deepEqual(view.history, a.history.map(r => r.s4))
  assert.throws(() => networkView(a, 'missing'))
  view.history[0].stock = 50
  view.history[0].orders.s3 = 893
  assert.equal(a.history[0].s4.stock, 13)
  assert.equal(a.history[0].s4.orders.s3, 0)
})

test('reject invalid routes, prices, store demand and incomplete or stale decisions', () => {
  for (const edit of [
    n => n.links.push(n.links[0]),
    n => n.links.pop(),
    n => n.links[0].from = 'missing',
    n => n.links.push({ from: 's4', to: 's1', delay: 1 }),
    n => n.links[0].delay = 0,
    n => n.sites[0].price = 100,
    n => n.sites[3].demand = [],
    n => n.sites[3].demand = [-1],
    n => n.sites[4].id = 's3',
  ]) {
    const network = crossroads()
    edit(network)
    assert.throws(() => validateNetwork(network))
  }
  const cycle = crossroads()
  cycle.sites.push({ ...cycle.sites[2], id: 's6', name: 'Loop' })
  cycle.links.push({ from: 's3', to: 's6', delay: 1 }, { from: 's6', to: 's3', delay: 1 })
  assert.throws(() => validateNetwork(cycle))
  const match = startNetwork(crossroads())
  const before = structuredClone(match)
  for (const edit of [
    d => delete d.s1, d => delete d.s3.orders.s2, d => d.s4.orders.s2 = 1,
    d => d.s1.price = 0, d => d.s1.price = 1.5, d => d.s3.orders.s1 = 10000,
    d => d.s5.orders.s3 = -1, d => d.s4.orders.s3 = '5',
  ]) {
    const batch = decisions()
    edit(batch)
    assert.throws(() => advanceNetwork(match, 1, batch))
  }
  assert.throws(() => advanceNetwork(match, 2, decisions()))
  assert.deepEqual(match, before)
})

test('bot games conserve orders, inventory and money through final settlement and replay', () => {
  const network = exampleNetwork()
  network.rounds = 40
  let match = startNetwork(network)
  const script = []
  for (let round = 1; round < network.rounds; round++) {
    const batch = Object.fromEntries(network.sites.map(({ id }) => [id, networkBot(networkView(match, id))]))
    script.push(batch)
    match = advanceNetwork(match, round, batch)
  }
  assert.equal(match.finished, true)
  assert.throws(() => advanceNetwork(match, 40, script[0]))
  for (const [i, row] of match.history.entries()) {
    let net = 0
    for (const { id, kind } of network.sites) {
      const current = row[id]
      const prev = match.history[i - 1]?.[id]
      const ordered = Object.values(prev?.orders ?? {}).reduce((a, b) => a + b, 0)
      assert.equal(current.pending, (prev?.pending ?? 0) + ordered - current.received)
      assert.equal(current.stock + current.shipped, (prev?.stock ?? 15) + current.received)
      assert.equal(current.backlog + current.shipped, (prev?.backlog ?? 0) + current.demand)
      assert.equal(current.totalProfit, (prev?.totalProfit ?? 0) + current.profit)
      if (kind === 'shop') net += current.revenue
      if (kind === 'brewery') net -= ordered * 2
      net -= current.stock + current.backlog * 2
    }
    assert.equal(Object.values(row).reduce((total, a) => total + a.profit, 0), net)
  }
  const replay = script.reduce((m, d, i) => advanceNetwork(m, i + 1, d), startNetwork(network))
  assert.deepEqual(replay.history, match.history)
})

test('parallel chains remain independent and retail backorders keep their sale price', () => {
  const network = crossroads()
  network.sites = network.sites.filter(s => s.id !== 's3')
  network.sites.find(s => s.id === 's4').demand = [18, 0, 0]
  network.links = [{ from: 's1', to: 's4', delay: 1 }, { from: 's2', to: 's5', delay: 1 }]
  const choices = {
    s1: { price: 3, orders: { s1: 0 } },
    s2: { price: 7, orders: { s2: 0 } },
    s4: { price: 15, orders: { s1: 5 } },
    s5: { price: 12, orders: { s2: 0 } },
  }
  const first = startNetwork(network)
  assert.equal(first.history[0].s4.backlog, 3)
  const second = advanceNetwork(first, 1, choices)
  choices.s4.orders.s1 = 0
  const third = advanceNetwork(second, 2, choices).history[2]
  assert.equal(third.s4.price, 15)
  assert.equal(third.s4.backlog, 0)
  assert.equal(third.s4.revenue, 3 * 10)
  assert.equal(third.s4.stock, 2)
  assert.equal(third.s2.stock, 15)
  assert.equal(third.s5.stock, 6)
  assert.equal(third.s5.received, 0)
})

test('AI switches suppliers when a higher posted price outweighs an extra round of freight', () => {
  const a = startNetwork(crossroads())
  const affordable = decisions({ plaza: 4 })
  const expensive = decisions({ plaza: 4 })
  expensive.s1.price = 11
  const orderFrom = d => networkBot(networkView(advanceNetwork(a, 1, d), 's3')).orders
  assert.deepEqual(orderFrom(affordable), { s1: 4, s2: 0 })
  assert.deepEqual(orderFrom(expensive), { s1: 0, s2: 4 })
})

test('AI avoids buying at a loss or choosing a route that arrives after settlement', () => {
  const match = startNetwork(crossroads())
  const choices = decisions({ plaza: 5 })
  choices.s1.price = 11
  choices.s2.price = 9
  const view = networkView(advanceNetwork(match, 1, choices), 's3')
  assert.deepEqual(networkBot(view).orders, { s1: 0, s2: 0 })
  const early = networkView(advanceNetwork(match, 1, decisions({ plaza: 5 })), 's3')
  assert.deepEqual(networkBot(early).orders, { s1: 5, s2: 0 })
  assert.deepEqual(networkBot({ ...early, rounds: 3 }).orders, { s1: 0, s2: 0 })
})

test('network skirmishes replay decisions across each site type and hide unplayed demand', () => {
  for (const role of ['s1', 's3', 's5']) {
    const network = exampleNetwork()
    const game = networkSession({ version: 2, role, network, decisions: [] })
    assert.ok(game.board.sites.every(s => !s.demand.length))
    assert.throws(() => game.results())
    for (let round = 1; round < 16; round++) {
      const price = round % 2 ? 5 : 6
      const orders = Object.fromEntries(game.view().sources.map(({ id }, i) => [id, round % 8 + i]))
      game.submit(round, { price, orders })
      assert.equal(game.view().history.at(-1).price, price)
      if (round === 7) {
        const save = JSON.parse(JSON.stringify(game.save()))
        assert.deepEqual(networkSession(save).view(), game.view())
        assert.throws(() => networkSession({ ...save, version: 42 }))
        save.decisions[0].price = 0
        assert.throws(() => networkSession(save))
      }
    }
    assert.deepEqual(networkSession(game.save()).results(), game.results())
  }
})
