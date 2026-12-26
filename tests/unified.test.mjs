import test from 'node:test'
import assert from 'node:assert/strict'
import { builtInMaps, chainMap } from '../game/engine/maps.ts'
import { activeNetwork, exampleNetwork, networkBoard, validateNetwork } from '../game/engine/network.ts'
import { networkSession } from '../game/engine/network-solo.ts'
import { missions, missionMap, missionScore } from '../game/engine/campaign.ts'
import { roomAction } from '../server/rooms.ts'

const create = (network, role) => roomAction({ action: 'create', role, name: 'Jordan',
  settings: { map: 'network', network, rounds: network.rounds, policy: network.rules?.policy ?? 'Market' } })
const act = ({ code, token }, action, fields = {}) => roomAction({ code, token, action, ...fields })
const solo = (network, role) => networkSession({ network, version: 2, role, decisions: [] })

const custom = exampleNetwork()
custom.name = 'Edited route'
custom.links[0].delay = 4
custom.sites[4].demand = [0, 15, 2]
const maps = builtInMaps()
maps.set('custom', custom)
for (const [key, role, policy] of [
  ['river', 'shop', 'Overreact'], ['harbor', 'depot', 'Echo'], ['network-0', 's3', 'Market'], ['custom', 's3', 'Planner'],
]) {
  const network = maps.get(key)
  test(network.name + ' uses identical solo, replay and room decisions with ' + policy, () => {
    network.rounds = 9
    network.rules = { inventory: 7, holding: 3, penalty: 5, policy }
    const game = solo(network, role)
    const host = create(network, role)
    let room = act(host, 'start')
    assert.deepEqual(room.settings.network, game.board)
    assert.ok(room.settings.network.sites.every(s => s.demand.length === 0))
    assert.equal(game.view().history[0].operating, role === 'shop' ? 9 : 21)
    for (let round = 1; round < network.rounds; round++) {
      const view = game.view()
      assert.deepEqual(room.networkView, view)
      assert.equal(room.networkLedger, undefined)
      const orders = Object.fromEntries(view.sources.map(({ id }, i) => [id, round % 2 ? round + i : 0]))
      const decision = { orders, price: round % 2 ? 10 : 7 }
      game.submit(round, decision)
      room = act(host, 'decision', { round, decision })
    }
    assert.deepEqual(room.networkLedger, game.results())
    assert.deepEqual(networkSession(game.save()).results(), game.results())
    assert.throws(() => networkSession({ ...game.save(), version: 1 }), /Invalid network save/)
    const board = networkBoard(network)
    board.rules.inventory = 50
    assert.equal(network.rules.inventory, 7)
  })
}

test('a reordered copy of Harbor Line preserves the crossing, endpoint jobs and one-site production', () => {
  const network = chainMap('harbor')
  network.sites.reverse()
  const short = activeNetwork(network, ['market', 'freight'])
  validateNetwork(short)
  assert.deepEqual(short.links, [{ from: 'freight', to: 'market', delay: 2 }])
  assert.deepEqual(short.sites.map(s => s.kind), ['shop', 'brewery'])
  const trade = solo(short, 'market')
  assert.equal(trade.view().sources[0].delay, 3)
  for (let round = 1; round < 4; round++) {
    trade.submit(round, { price: 11, orders: { freight: round === 1 ? 6 : 0 } })
  }
  assert.deepEqual(trade.view().history.map(a => a.received), [0, 0, 0, 6])
  const separate = solo(activeNetwork(network, ['freight']), 'freight')
  assert.equal(separate.view().history[0].demand, 3)
  separate.submit(1, { price: 7, orders: { freight: 5 } })
  separate.submit(2, { price: 7, orders: { freight: 0 } })
  assert.deepEqual(separate.view().history.map(a => [a.purchases, a.received]), [[0, 0], [10, 0], [0, 5]])
})

test('director schedule follows the retail endpoint when a lobby closes a site', () => {
  const director = create(chainMap('harbor'), 'director')
  const guest = roomAction({ action: 'join', role: 'market', name: 'Kai', code: director.code })
  const setup = act(director, 'demand', { shop: 'shop', round: 1, through: 2, quantity: 17 })
  const edited = act(director, 'slot', { revision: setup.revision, role: 'shop', mode: 'closed' })
  assert.deepEqual(edited.shopOverrides.market, { 1: 17, 2: 17 })
  assert.equal(edited.shopOverrides.shop, undefined)
  act(director, 'start')
  const player = act(guest, 'state')
  assert.equal(player.networkView.history[0].demand, 17)
  assert.equal(player.shopOverrides, undefined)
  assert.equal(player.networkLedger, undefined)
  assert.equal(act(director, 'state').shopOverrides.market[2], 17)
})

test('campaign service counts only same-round fulfillment and budgets use team operating costs', () => {
  const scores = missions.map(({ options }, index) => {
    const game = solo(missionMap(index), options.role)
    while (!game.view().finished) {
      const view = game.view()
      const a = view.history.at(-1)
      game.submit(a.round, { price: a.price, orders: { [view.sources[0].id]: a.demand } })
    }
    return missionScore(index, game.results())
  })
  assert.deepEqual(scores, [
    { service: 68, teamCost: 382, passed: true },
    { service: 50, teamCost: 880, passed: true },
    { service: 56, teamCost: 1191, passed: true },
  ])
})
