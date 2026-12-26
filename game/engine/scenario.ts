export const roles = ['shop', 'wholesale', 'depot', 'brewery'] as const
const harbor = ['shop', 'market', 'wholesale', 'depot', 'port', 'freight', 'storage', 'brewery'] as const
export type Role = typeof harbor[number]
export const mapNames = { river: 'River Town', harbor: 'Harbor Line' } as const
export type MapId = keyof typeof mapNames
export function sitesFor(map: MapId): readonly Role[] {
  if (map === 'river') return roles
  if (map === 'harbor') return harbor
  throw new Error('Unknown map')
}

export interface Scenario<Id extends string = string> {
  id: string
  version: number
  sites: Id[]
  routes: { from: Id; to: Id; orderRounds: number; shippingRounds: number }[]
  productionRounds: number
  demand: number[]
  opening: { inventory: number; backlog: number; incomingOrder: number; delivery: number }
  unitCost: { inventory: number; backlog: number }
}

export function createScenario(map: MapId, rounds: 16 | 40, active: readonly Role[] = sitesFor(map)): Scenario<Role> {
  if (rounds !== 16 && rounds !== 40) throw new RangeError('Choose 16 or 40 rounds')
  const layout = sitesFor(map)
  if (!Array.isArray(active)) throw new Error('Expected a list of active sites')
  const sites = layout.filter(role => active.includes(role))
  if (!sites.length || sites.length !== active.length || sites.some((id, i) => id !== active[i])) {
    throw new Error('Choose at least one site in map order')
  }
  // The crossing belongs to the waterway, even if either dock is closed.
  const crossing = layout.indexOf('port')
  const acrossWater = (from: Role, to: Role) =>
    crossing >= 0 && layout.indexOf(from) >= crossing && layout.indexOf(to) < crossing
  const demand = Array.from({ length: rounds }, (_, i) => {
    if (map === 'river') return i < 3 ? 4 : 8
    // A seasonal rush followed by a quiet stretch as stock reaches port.
    const week = i % 16
    return week < 5 ? 3 : week < 9 ? 9 : week < 12 ? 2 : 5
  })
  return {
    id: map,
    version: 2,
    sites,
    routes: sites.slice(1).map((from, index) => ({
      from, to: sites[index], orderRounds: 1, shippingRounds: acrossWater(from, sites[index]) ? 2 : 1,
    })),
    productionRounds: 2,
    demand,
    opening: { inventory: 15, backlog: 0, incomingOrder: 0, delivery: 0 },
    unitCost: { inventory: 1, backlog: 2 },
  }
}

export function leadTime<Id extends string>(scenario: Scenario<Id>, id: Id) {
  const route = scenario.routes.find(route => route.to === id)
  return route ? route.orderRounds + route.shippingRounds : scenario.productionRounds
}

function integer(value: number, min: number, max: number, field: string) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`Invalid ${field}, expected an integer from ${min} to ${max}`)
  }
}

// A single path makes the customer and producer unambiguous. Branches will
// need an explicit allocation policy before they can be simulated fairly.
export function validateScenario(scenario: Scenario) {
  const { sites, routes, opening, unitCost, demand } = scenario
  if (!scenario.id || typeof scenario.id !== 'string') {
    throw new Error('Invalid scenario metadata')
  }
  integer(scenario.version, 1, Number.MAX_SAFE_INTEGER, 'version')
  if (!Array.isArray(sites) || !Array.isArray(routes) || !Array.isArray(demand)) {
    throw new Error('Expected sites, routes and demand arrays')
  }
  integer(sites.length, 1, 8, 'site count')
  integer(demand.length, 1, 1000, 'round count')
  for (const value of demand) integer(value, 0, 9999, 'customer demand')
  for (const value of [opening.inventory, opening.delivery, opening.incomingOrder, opening.backlog,
    unitCost.inventory, unitCost.backlog]) integer(value, 0, 9999, 'opening balance or cost')
  integer(scenario.productionRounds, 1, 1000, 'production delay')

  const ids = new Set(sites)
  if (ids.size !== sites.length || sites.some(id => typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id))) {
    throw new Error('Invalid or duplicate site ID')
  }
  const suppliers = new Map<string, string>()
  const upstream = new Set<string>()
  for (const route of routes) {
    if (!ids.has(route.from) || !ids.has(route.to)) throw new Error('Unknown route endpoint')
    if (suppliers.has(route.to) || upstream.has(route.from)) throw new Error('Branched routes are unsupported')
    integer(route.orderRounds, 1, 1000, 'order delay')
    integer(route.shippingRounds, 1, 1000, 'shipping delay')
    suppliers.set(route.to, route.from)
    upstream.add(route.from)
  }
  let current = sites.find(id => !upstream.has(id))
  const visited = new Set<string>()
  while (current && !visited.has(current)) {
    visited.add(current)
    current = suppliers.get(current)
  }
  if (current || visited.size !== sites.length) throw new Error('Routes must form one connected chain')
}
