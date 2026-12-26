import assert from 'node:assert/strict'
import test from 'node:test'
import { createScenario, sitesFor, roles } from '../game/engine/scenario.ts'
import { advance, startMatch } from '../game/engine/simulation.ts'
import { createSolo, decide, policies, seatView } from '../game/engine/solo.ts'

const decisions = (shop = 0, wholesale = 0, depot = 0, brewery = 0) => ({ shop, wholesale, depot, brewery })

test('all seats on both maps complete on final settlement, including the long game', () => {
  for (const map of ['river', 'harbor']) {
    for (const role of sitesFor(map)) {
      const game = createSolo({ map, role, rounds: 40, policy: 'Planner' })
      for (let round = 1; round < 40; round++) game.submit(round, round % 7)
      const rows = game.results()
      assert.equal(rows.length, 40)
      assert.equal(rows.at(-1).seats[role].order, undefined)
      for (const id of sitesFor(map)) {
        let pending = 0
        for (const { seats } of rows) {
          const seat = seats[id]
          assert.equal(seat.pending, pending - seat.arrived)
          pending = seat.pending + (seat.order ?? 0)
        }
      }
    }
  }
})

test('partial deliveries clear old requests before new demand and preserve their age', () => {
  const scenario = createScenario('river', 16)
  scenario.demand = [9, 2, 1, 1]
  scenario.opening.inventory = 4
  let match = startMatch(scenario)
  match = advance(match, 1, decisions(4))
  match = advance(match, 2, decisions())
  const shop = match.history.at(-1).seats.shop
  assert.equal(shop.shipped, 4)
  assert.equal(shop.onTime, 0)
  assert.equal(shop.oldestWait, 2)
  assert.deepEqual(match.waiting.shop, [
    { placed: 1, quantity: 1 }, { placed: 2, quantity: 2 }, { placed: 3, quantity: 1 },
  ])
})

test('the 16-round game ends at settlement for every human seat and policy', () => {
  for (const role of roles) {
    for (const policy of policies) {
      const game = createSolo({ map: 'river', role, policy, rounds: 16 })
      for (let i = 1; i < 16; i++) game.submit(i, i % 2 ? 0 : 9999)
      assert.equal(game.view().finished, true)
      const rows = game.results()
      assert.equal(rows.length, 16)
      assert.throws(() => game.submit(16, 0), /finished/)
      for (const id of roles) {
        assert.equal(rows[15].seats[id].order, undefined)
        let inventory = 15
        let backlog = 0
        for (const { seats } of rows) {
          const seat = seats[id]
          assert.equal(seat.inventory + seat.shipped, inventory + seat.arrived)
          assert.equal(seat.backlog + seat.shipped, backlog + seat.incomingOrder)
          assert.ok(Object.values(seat).every(value => Number.isSafeInteger(value) && value >= 0))
          inventory = seat.inventory
          backlog = seat.backlog
        }
      }
      const rerun = rows.slice(0, -1).reduce((match, { round, seats }) =>
        advance(match, round, Object.fromEntries(roles.map(id => [id, seats[id].order]))),
      startMatch(createScenario('river', 16)))
      assert.deepEqual(rerun.history, rows)
    }
  }
})

test('an order stays pending through separate order, dispatch and receipt delays', () => {
  const scenario = createScenario('river', 16)
  const route = scenario.routes.find(route => route.to === 'shop')
  route.orderRounds = 2
  route.shippingRounds = 3
  scenario.productionRounds = 3
  let match = startMatch(scenario)
  match = advance(match, 1, decisions(20, 0, 0, 6))
  for (let i = 2; i < 6; i++) match = advance(match, i, decisions())
  const rows = match.history.map(row => row.seats)
  assert.deepEqual(rows.map(row => row.wholesale.incomingOrder), [0, 0, 20, 0, 0, 0])
  assert.deepEqual(rows.map(row => row.shop.pending), [0, 20, 20, 20, 20, 5])
  assert.deepEqual(rows.map(row => row.shop.arrived), [0, 0, 0, 0, 0, 15])
  assert.deepEqual(rows.map(row => row.brewery.arrived), [0, 0, 0, 6, 0, 0])
})

test('custom balances, costs and route order are independent of site iteration order', () => {
  const scenario = createScenario('river', 16)
  scenario.demand = [9, 0]
  scenario.opening = { inventory: 3, backlog: 2, incomingOrder: 1, delivery: 4 }
  scenario.unitCost = { inventory: 3, backlog: 5 }
  const first = startMatch(scenario)
  assert.equal(first.history[0].seats.shop.cost, 20)
  assert.equal(first.history[0].seats.wholesale.cost, 12)
  scenario.sites.reverse()
  scenario.routes.reverse()
  const reversed = startMatch(scenario)
  assert.deepEqual(advance(first, 1, decisions(5)).history,
    advance(reversed, 1, { brewery: 0, depot: 0, wholesale: 0, shop: 5 }).history)
  assert.equal(first.history[0].seats.shop.order, undefined)
})

test('private views and bot decisions ignore hidden demand and remote orders', () => {
  const altered = createScenario('river', 16)
  altered.demand[2] = 900
  const a = advance(startMatch(createScenario('river', 16)), 1, decisions(4))
  const b = advance(startMatch(altered), 1, decisions(4, 1, 2, 3))
  const view = seatView(a, 'shop')
  assert.deepEqual(view, seatView(b, 'shop'))
  assert.deepEqual(Object.keys(view).sort(), ['finished', 'history', 'leadTime', 'round'])
  assert.deepEqual(view.history[1], {
    inventory: 7, backlog: 0, incomingOrder: 4, arrived: 0, shipped: 4, pending: 4, cost: 7, totalCost: 18, onTime: 4, oldestWait: 0,
  })
  for (const policy of policies) {
    assert.equal(decide(policy, view), decide(policy, seatView(b, 'shop')))
  }
  assert.equal(decide('Planner', view), 0)
  view.history[1].inventory = 5000
  assert.equal(a.history[1].seats.shop.inventory, 7)
})

test('invalid submissions and out-of-turn requests cannot change a solo game', () => {
  const game = createSolo({ map: 'river', role: 'depot', policy: 'Planner', rounds: 16 })
  const before = game.view()
  assert.throws(() => game.results(), /Finish/)
  for (const value of [-1, 0.1, '2', NaN, Infinity, 10000, null]) {
    assert.throws(() => game.submit(1, value), RangeError)
    assert.deepEqual(game.view(), before)
  }
  game.submit(1, 0)
  assert.throws(() => game.submit(1, 1), /different round/)
  assert.equal(game.view().round, 2)
  assert.throws(() => advance(startMatch(createScenario('river', 16)), 1, { shop: 1 }), /one order/)
})

test('rejects invalid scenarios and disconnected or circular routes', () => {
  for (const change of [
    s => s.sites.push('shop'), s => s.routes.pop(), s => s.routes[0].from = 'unknown',
    s => s.routes.push({ from: 'shop', to: 'brewery', orderRounds: 1, shippingRounds: 1 }),
    s => s.routes[1].orderRounds = 0, s => s.routes[1].shippingRounds = 1.5,
    s => s.opening.delivery = -1, s => s.demand = [], s => s.demand[3] = NaN,
  ]) {
    const scenario = createScenario('river', 16)
    change(scenario)
    assert.throws(() => startMatch(scenario))
  }
})

test('chain length is scenario data, from a single producer through eight sites', () => {
  for (let count = 1; count <= 8; count++) {
    const sites = Array.from({ length: count }, (_, i) => 'site-' + i)
    const routes = sites.slice(1).map((from, i) => ({
      from, to: sites[i], orderRounds: 1, shippingRounds: 1,
    }))
    let match = startMatch({ ...createScenario('river', 16), sites, routes })
    while (!match.finished) {
      const current = match.history.at(-1)
      const orders = Object.fromEntries(sites.map(id => [id, current.seats[id].incomingOrder]))
      match = advance(match, current.round, orders)
    }
    const producer = sites.at(-1)
    assert.equal(match.history[count - 1].seats[producer].incomingOrder, 4)
    assert.equal(match.history[count + 1].seats[producer].arrived, 4)
  }
})

test('skipping creates no order or production batch and preserves earlier deliveries', () => {
  const first = startMatch(createScenario('river', 16))
  const second = advance(first, 1, decisions(20, 0, 0, 7))
  const third = advance(second, 2, decisions())
  assert.ok(third.queue.every(batch => batch.quantity > 0))
  assert.equal(third.history[2].seats.shop.arrived, 15)
  assert.equal(third.history[2].seats.shop.pending, 5)
  assert.equal(third.history[2].seats.brewery.arrived, 7)
  assert.equal(third.history[2].seats.wholesale.incomingOrder, 0)
})

test('Planner limits catch-up orders after a demand spike', () => {
  const view = { round: 1, leadTime: 2, finished: false, history: [
    { incomingOrder: 8, inventory: 0, pending: 0, backlog: 40 },
  ] }
  assert.equal(decide('Planner', view), 12)
})
