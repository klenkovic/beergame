import test from 'node:test'
import assert from 'node:assert/strict'
import { missions, meetsGoal, performanceFor, restore } from '../game/engine/campaign.ts'
import { createSolo } from '../game/engine/solo.ts'

test('campaign missions are achievable, saved midway and scored on both goals', () => {
  for (const [mission, level] of missions.entries()) {
    const game = createSolo(level.options)
    const orders = []
    for (let round = 1; round <= 8; round++) {
      const quantity = game.view().history.at(-1).incomingOrder
      game.submit(round, quantity)
      orders.push(quantity)
    }
    const save = { version: 2, options: level.options, mission, orders }
    const resumed = restore(JSON.parse(JSON.stringify(save))).game
    assert.deepEqual(resumed.view(), game.view())
    while (!resumed.view().finished) {
      const { round, history } = resumed.view()
      resumed.submit(round, history.at(-1).incomingOrder)
    }
    const results = resumed.results()
    assert.ok(meetsGoal(level, results))
    assert.equal(meetsGoal({ ...level, budget: 0 }, results), false)
    assert.equal(meetsGoal({ ...level, service: 100 }, results), false)
  }
})

test('custom costs and a zero-demand schedule survive replay', () => {
  const options = {
    map: 'harbor', role: 'shop', rounds: 16, policy: 'Echo',
    tuning: { inventory: 7, holding: 3, penalty: 9, demand: Array(16).fill(0) },
  }
  const save = { version: 2, options, mission: null, orders: Array(15).fill(0) }
  const { game } = restore(save)
  assert.deepEqual(performanceFor(game.results(), 'shop'), { service: null, teamCost: 7 * 3 * 16 * 8 })
  assert.throws(() => restore({ ...save, version: 1 }))
  assert.throws(() => restore({ ...save, mission: -1 }))
  assert.throws(() => restore({ ...save, orders: [1, -3] }))
  assert.throws(() => restore({ ...save, orders: Array(16).fill(0) }))
})
