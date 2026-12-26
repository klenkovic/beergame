import { createScenario, leadTime, type MapId, type Role } from './scenario.ts'
import { advance, maxOrder, startMatch, type Match, type Round, type Seat } from './simulation.ts'

export { type Role, type Seat }
export const policies = ['Echo', 'Overreact', 'Planner'] as const
export type Policy = typeof policies[number]
export interface SoloOptions {
  map: MapId
  active?: readonly Role[]
  tuning?: { inventory: number; holding: number; penalty: number; demand?: number[] }
  role: Role
  rounds: 16 | 40
  policy: Policy
}
export interface SeatView {
  round: number
  finished: boolean
  history: Seat[]
  leadTime: number
}

export interface SoloGame {
  view(): SeatView
  submit(round: number, quantity: number): void
  results(): Round<Role>[]
}

// Give both humans and bots a detached copy of exactly one seat's ledger.
export function seatView<Id extends string>(match: Match<Id>, id: NoInfer<Id>): SeatView {
  if (!match.scenario.sites.includes(id)) throw new Error('Unknown seat')
  return {
    round: match.history.length,
    leadTime: leadTime(match.scenario, id),
    finished: match.finished,
    history: match.history.map(row => ({ ...row.seats[id] })),
  }
}

export function decide(policy: Policy, view: SeatView): number {
  const seat = view.history.at(-1)!
  switch (policy) {
    case 'Echo':
      return seat.incomingOrder
    case 'Overreact':
      return Math.min(maxOrder, seat.incomingOrder + seat.backlog)
    case 'Planner':
      return planOrder(view).quantity
  }
}

export function planOrder(view: SeatView) {
  const seat = view.history.at(-1)!
  const recent = view.history.slice(-3).map(row => row.incomingOrder)
  return planSupply(recent, seat.inventory + seat.pending - seat.backlog, view.leadTime)
}

export function planSupply(recent: number[], position: number, leadTime: number) {
  const average = recent.reduce((sum, quantity) => sum + quantity, 0) / recent.length
  // Cover the replenishment delay and half a round of reserve. Limit sudden
  // catch-up orders so each supplier has time to respond before the next surge.
  const target = Math.round(average * (leadTime + 0.5))
  const limit = Math.min(maxOrder, Math.ceil(Math.max(...recent) * 1.25) + 2)
  const quantity = Math.max(0, Math.min(limit, target - position))
  return { recent, target, position, limit, quantity }
}

export function createSolo({ map, active, role, policy, rounds, tuning }: SoloOptions): SoloGame {
  const scenario = createScenario(map, rounds, active)
  const roles = scenario.sites
  if (!roles.includes(role) || !policies.includes(policy)) throw new Error('Unknown seat or bot policy')
  if (tuning) {
    scenario.opening.inventory = tuning.inventory
    scenario.unitCost = { inventory: tuning.holding, backlog: tuning.penalty }
    if (tuning.demand) {
      if (tuning.demand.length !== rounds) throw new Error('Demand must cover the whole game')
      scenario.demand = tuning.demand
    }
  }
  let match = startMatch(scenario)
  return {
    view: () => seatView(match, role),
    submit(round, quantity) {
      const orders = {} as Record<Role, number>
      for (const id of roles) {
        orders[id] = id === role ? quantity : decide(policy, seatView(match, id))
      }
      match = advance(match, round, orders)
    },
    results() {
      if (!match.finished) throw new Error('Finish the game to reveal other seats')
      return structuredClone(match.history)
    },
  }
}
