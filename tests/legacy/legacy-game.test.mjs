import test from 'node:test'
import assert from 'node:assert/strict'
import { startGame, roles, replay } from './legacy-game.mjs'

test('the checked-in example starts with an already settled first round', () => {
  const { game, rounds: [first] } = startGame()
  assert.equal(game.currentRound, 1)
  assert.deepEqual(game.__initDemand.map(row => row.demand), [4, 4, 4, ...Array(37).fill(8)])
  assert.deepEqual(roles.map(role => first['data' + role].costSum), [11, 15, 15, 15])
  assert.equal(first.dataRetailer.outgoingDelivery, 4)
  assert.equal(first.dataRetailer.nextIncomingOrder, undefined)
  assert.equal(first.dataRetailer.nextIncomingDelivery, undefined)
})

test('the fourth submission advances the round and zero counts as a decision', () => {
  const { game, rounds, order } = startGame()
  order('Factory', 0)
  order('Distributor', 0)
  order('Retailer', 0)
  assert.equal(rounds.length, 1)
  order('Wholesaler', 0)
  assert.equal(game.currentRound, 2)
  assert.equal(rounds.length, 2)
  assert.equal(rounds[1].dataWholesaler.incomingOrder, 0)
})

test('an order reaches the supplier one round later and goods take another round', () => {
  const { rounds, order } = startGame({ visibleShippings: true, visibleDemands: true })
  order('Retailer', 20)
  assert.equal(rounds[0].dataWholesaler.nextIncomingOrder, 20)
  order('Wholesaler', 7)
  order('Distributor', 2)
  order('Factory', 6)
  const second = rounds[1]
  assert.deepEqual(roles.map(role => second['data' + role].incomingOrder), [4, 20, 7, 2])
  assert.equal(second.dataRetailer.incomingDelivery, 0)
  assert.equal(second.dataRetailer.pendingDelivery, 20)
  assert.equal(second.dataRetailer.nextIncomingDelivery, 15)
  assert.equal(second.dataWholesaler.backorder, 5)
  assert.equal(second.dataWholesaler.costSum, 25)
  assert.equal(second.dataFactory.incomingDelivery, 0)
  for (const role of roles) order(role, 1)
  const third = rounds[2]
  assert.deepEqual(roles.map(role => third['data' + role].incomingDelivery), [15, 7, 2, 6])
  assert.equal(third.dataWholesaler.outgoingDelivery, 6)
  assert.equal(third.dataWholesaler.backorder, 0)
  assert.equal(third.dataRetailer.nextIncomingOrder, 8)
})

test('custom starting balances and costs apply before the final orders close play', () => {
  const { game, rounds, order } = startGame({
    initDemand: [{ roundNumber: 1, demand: 9 }],
    initStock: 3, initBackorder: 2, initIncomingDelivery: 4, initIncomingOrder: 1,
    initInventoryCost: 3, initBackorderCost: 5
  })
  assert.equal(rounds[0].dataRetailer.backorder, 4)
  assert.equal(rounds[0].dataWholesaler.inventory, 4)
  for (const role of roles) order(role, 100)
  assert.equal(game.status, 'finished')
  assert.equal(rounds.length, 1)
  assert.equal(rounds[0].dataRetailer.costSum, 20)
  assert.equal(rounds[0].dataWholesaler.costSum, 12)
})

test('40 rounds of matching incoming orders give a reference score per seat', () => {
  const rounds = replay(seat => seat.incomingOrder)
  assert.deepEqual(roles.map(role => rounds.at(-1)['data' + role].costSum), [292, 241, 190, 139])
  assert.deepEqual(roles.map(role => rounds.at(-1)['data' + role].backorder), [4, 3, 2, 1])
})

test('reordering the entire backlog each round amplifies the same demand step', () => {
  const rounds = replay(seat => seat.incomingOrder + seat.backorder)
  const peak = role => Math.max(...rounds.map(round => round['data' + role].myOrder))
  assert.deepEqual(roles.map(peak), [12, 26, 50, 80])
  assert.equal(rounds[10].dataFactory.myOrder, 80)
  assert.deepEqual(roles.map(role => rounds.at(-1)['data' + role].costSum), [592, 1486, 2833, 3345])
  assert.deepEqual(roles.map(role => rounds.at(-1)['data' + role].backorder), [0, 0, 0, 0])
})
