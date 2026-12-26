import { validateScenario, type Scenario } from './scenario.ts'

export const maxOrder = 9999

export interface Seat {
  inventory: number
  backlog: number
  incomingOrder: number
  arrived: number
  shipped: number
  pending: number
  cost: number
  totalCost: number
  onTime: number
  oldestWait: number
  order?: number
}

export interface Round<Id extends string> {
  round: number
  demand: number
  seats: Record<Id, Seat>
}

interface Request {
  placed: number
  quantity: number
}

interface Movement<Id extends string> {
  kind: 'order' | 'shipment' | 'production'
  from: Id
  to: Id
  due: number
  quantity: number
}

export interface Match<Id extends string> {
  scenario: Scenario<Id>
  history: Round<Id>[]
  queue: Movement<Id>[]
  waiting: Record<Id, Request[]>
  finished: boolean
}

// Outstanding requests retain their original age even after a partial shipment.
function fulfill(requests: Request[], stock: number, round: number) {
  const remaining: Request[] = []
  let onTime = 0
  let backlog = 0
  for (const request of requests) {
    const filled = Math.min(stock, request.quantity)
    stock -= filled
    if (request.placed === round) onTime += filled
    const quantity = request.quantity - filled
    if (quantity > 0) {
      remaining.push({ placed: request.placed, quantity })
      backlog += quantity
    }
  }
  const oldestWait = remaining.length ? round - remaining[0].placed : 0
  return { remaining, inventory: stock, onTime, backlog, oldestWait }
}

function settle<Id extends string>(
  scenario: Scenario<Id>, history: Round<Id>[], movements: Movement<Id>[],
  previousWaiting: Partial<Record<Id, Request[]>>,
): Match<Id> {
  const { sites, routes, unitCost, opening } = scenario
  const round = history.length + 1
  const demand = scenario.demand[round - 1]
  const seats = {} as Record<Id, Seat>
  const waiting = {} as Record<Id, Request[]>
  const queue: Movement<Id>[] = []
  const arrivals = new Map<Id, number>()
  const orders = new Map<Id, number>()
  for (const batch of movements) {
    if (batch.due > round) {
      queue.push(batch)
      continue
    }
    const inbox = batch.kind === 'order' ? orders : arrivals
    inbox.set(batch.to, (inbox.get(batch.to) ?? 0) + batch.quantity)
  }

  for (const id of sites) {
    const downstream = routes.find(route => route.from === id)
    const previous = history.at(-1)?.seats[id]
    const arrived = round === 1 ? opening.delivery : arrivals.get(id) ?? 0
    const incomingOrder = downstream
      ? (round === 1 ? opening.incomingOrder : orders.get(id) ?? 0)
      : demand
    const requests = [...(previousWaiting[id] ?? [])]
    if (round === 1 && opening.backlog) requests.push({ placed: 0, quantity: opening.backlog })
    if (incomingOrder) requests.push({ placed: round, quantity: incomingOrder })

    const available = (previous?.inventory ?? opening.inventory) + arrived
    const { remaining, inventory, backlog, onTime, oldestWait } = fulfill(requests, available, round)
    waiting[id] = remaining
    const shipped = available - inventory
    if (downstream && shipped) {
      queue.push({
        kind: 'shipment', from: id, to: downstream.to,
        due: round + downstream.shippingRounds, quantity: shipped,
      })
    }
    const cost = unitCost.inventory * inventory + unitCost.backlog * backlog
    seats[id] = {
      arrived, incomingOrder, inventory, backlog, onTime, oldestWait, shipped,
      pending: 0, cost, totalCost: (previous?.totalCost ?? 0) + cost,
    }
  }

  // Every outstanding unit has exactly one location: an order traveling
  // upstream, a supplier's unfilled request, or a shipment/production batch.
  for (const { from, to } of routes) seats[to].pending = seats[from].backlog
  for (const batch of queue) {
    const owner = batch.kind === 'order' ? batch.from : batch.to
    seats[owner].pending += batch.quantity
  }
  return {
    scenario, queue, waiting, history: [...history, { round, demand, seats }],
    finished: round === scenario.demand.length,
  }
}

export function startMatch<Id extends string>(scenario: Scenario<Id>): Match<Id> {
  validateScenario(scenario)
  return settle(structuredClone(scenario), [], [], {})
}

export function advance<Id extends string>(
  match: Match<Id>, round: number, orders: Record<NoInfer<Id>, number>,
): Match<Id> {
  if (match.finished) throw new Error('Match already finished')
  const { scenario, history } = match
  const current = history.at(-1)!
  if (round !== current.round) throw new Error('Order is for a different round')
  if (Object.keys(orders).length !== scenario.sites.length) throw new Error('Expected one order per site')
  const seats = {} as Record<Id, Seat>
  const queue = [...match.queue]
  for (const id of scenario.sites) {
    const quantity = orders[id]
    if (!Object.hasOwn(orders, id) || !Number.isInteger(quantity) || quantity < 0 || quantity > maxOrder) {
      throw new RangeError(`Expected an order of 0–${maxOrder} for ${id}`)
    }
    seats[id] = { ...current.seats[id], order: quantity }
    if (!quantity) continue
    const route = scenario.routes.find(route => route.to === id)
    queue.push({
      kind: route ? 'order' : 'production', from: id, to: route?.from ?? id,
      due: round + (route?.orderRounds ?? scenario.productionRounds), quantity,
    })
  }
  const committed = [...history.slice(0, -1), { ...current, seats }]
  return settle(scenario, committed, queue, match.waiting)
}
