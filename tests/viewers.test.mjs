import { test } from 'node:test'
import assert from 'node:assert/strict'
import { roomAction, liveSeat } from '../server/rooms.ts'
import { sitesFor } from '../game/engine/scenario.ts'

const settings = { map: 'harbor', rounds: 16, policy: 'Echo' }
function room(role = 'shop') {
  const host = roomAction({ action: 'create', settings, role, name: 'Host' })
  const { code } = host
  const join = (role, name = role) => roomAction({ action: 'join', name, role, code })
  const act = (who, action, data = {}) => roomAction({ code, token: who.token, action, ...data })
  const access = (who, allow = true) => act(host, 'access', { id: who.watchId, allow })
  const demand = (who, round, quantity, through = round) => act(who, 'demand', { round, quantity, through })
  const order = (who, round, quantity) => act(who, 'order', { round, quantity })
  return { host, code, join, act, access, demand, order }
}

test('viewers require host approval, never occupy a site and cannot submit orders', () => {
  const { host, code, join, act, access, order, demand } = room()
  const players = [host, ...sitesFor('harbor').slice(1).map(role => join(role))]
  act(host, 'start')
  const observers = [join('observer'), join('observer')]
  const [a,b] = observers
  assert.equal(act(host, 'state').requests.length, 2)
  assert.equal(act(players[1], 'state').requests, undefined)
  assert.throws(() => act(a, 'access', { id: a.watchId, allow: true }), { status: 403 })
  assert.throws(() => act(players[1], 'access', { id: a.watchId, allow: true }), { status: 403 })
  assert.throws(() => roomAction({ action: 'state', code, token: a.watchId }), { status: 401 })
  for (const watcher of observers) {
    assert.equal(watcher.pending, true)
    assert.equal(liveSeat(code, watcher.token).ledger, undefined)
    access(watcher)
    assert.throws(() => order(watcher, 1, 4), { status: 403 })
    assert.throws(() => demand(watcher, 2, 4), { status: 403 })
    assert.throws(() => act(watcher, 'start'), { status: 403 })
  }
  order(host, 1, 0)
  order(players[1], 1, 27)
  for (const watcher of observers) {
    const state = liveSeat(code, watcher.token)
    assert.equal(state.watchers.length, 2)
    assert.equal(state.members.length, 8)
    assert.equal(state.ledger[0].seats.shop.order, 0)
    assert.equal(state.ledger[0].seats.market.order, 27)
    assert.equal(state.ledger[0].seats.depot.order, undefined)
    assert.equal(state.ledger[0].seats.shop.inventory, 12)
    assert.equal(state.controllers[0].shop, 'Host')
    state.ledger[0].seats.shop.inventory = 0
    assert.equal(state.view, undefined)
  }
  for (const state of [act(host, 'state'), liveSeat(code, players[1].token), roomAction({ action: 'inspect', code })]) {
    assert.equal(state.ledger, undefined)
    assert.equal(state.controllers, undefined)
    assert.equal(state.results, undefined)
    assert.equal(state.overrides, undefined)
  }
  access(a, false)
  assert.throws(() => liveSeat(code, a.token), { status: 401 })
  for (const player of players.slice(2)) order(player, 1, 3)
  assert.equal(act(b, 'state').ledger.length, 2)
})

test('director approval is exclusive and transferable without making a player a director', () => {
  const { host, join, act, access, demand } = room()
  const d = join('director')
  const other = join('director')
  assert.throws(() => demand(d, 1, 9), { status: 403 })
  access(d)
  assert.throws(() => access(other), { status: 409 })
  assert.throws(() => join('director'), { status: 409 })
  assert.throws(() => demand(host, 1, 9), { status: 403 })
  assert.throws(() => act(d, 'start'), { status: 403 })
  demand(d, 1, 9)
  assert.equal(act(host, 'state').overrides, undefined)
  act(d, 'leave')
  assert.throws(() => demand(d, 1, 4), { status: 401 })
  access(other)
  assert.deepEqual(act(other, 'state').overrides, { 1: 9 })
  access(other, false)
  assert.throws(() => act(other, 'state'), { status: 401 })
})

test('director host can set, revise and reset future retail demand on a shortened chain', () => {
  const { host, code, join, act, access, order, demand } = room('director')
  assert.equal(host.members.length, 0)
  assert.throws(() => act(host, 'start'), { status: 409 })
  act(host, 'slot', { revision: 0, role: 'shop', mode: 'closed' })
  const retailer = join('market', 'New retailer')
  const supplier = join('wholesale')
  const observer = join('observer')
  access(observer)
  for (const args of [[0, 7], [1, -1], [1, 10000], [1, 1.5], [2, 7, 1], [2, 7, 17], [2, '3']]) {
    assert.throws(() => demand(host, ...args), { status: 400 })
  }
  demand(host, 1, 20, 4)
  demand(host, 3, null, 4)
  const start = act(host, 'start')
  assert.equal(start.ledger[0].demand, 20)
  assert.equal(start.ledger[0].seats.market.backlog, 5)
  assert.equal(start.ledger[0].seats.market.cost, 10)
  assert.equal(start.ledger[0].seats.shop, undefined)
  order(retailer, 1, 8)
  demand(host, 2, 0)
  assert.throws(() => demand(host, 1, 42, 3), { status: 409 })
  assert.equal(liveSeat(code, observer.token).overrides, undefined)
  assert.equal(act(retailer, 'state').overrides, undefined)
  assert.equal(act(supplier, 'state').view.history[0].incomingOrder, 0)
  const next = order(supplier, 1, 1)
  assert.equal(next.view.history[1].incomingOrder, 8)
  assert.equal(act(retailer, 'state').view.history[1].incomingOrder, 0)
  assert.throws(() => demand(host, 2, 15), { status: 409 })
  order(supplier, 2, 0)
  act(supplier, 'leave')
  for (let i = 2; i < 16; i++) order(retailer, i, 0)
  const end = act(observer, 'state')
  assert.equal(end.phase, 'finished')
  assert.deepEqual(end.ledger.slice(0, 5).map(r => r.demand), [20, 0, 3, 3, 3])
  assert.equal(end.controllers[1].wholesale, 'wholesale')
  assert.equal(end.controllers[2].wholesale, 'Echo AI')
  assert.deepEqual(end.ledger, act(retailer, 'state').results)
  assert.throws(() => demand(host, 16, 1), { status: 409 })
})
