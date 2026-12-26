import { createScenario, mapNames, type MapId, type Role } from './scenario.ts'
import type { Network, Site } from './network-types.ts'
import { exampleNetwork } from './network.ts'

export const roleNames: Record<Role, string> = {
  shop: 'Retailer', market: 'Market', wholesale: 'Wholesaler', depot: 'Distributor',
  port: 'Port', freight: 'Freight', storage: 'Warehouse', brewery: 'Brewery',
}

export function chainMap(map: MapId): Network {
  const scenario = createScenario(map, 16)
  const sites = scenario.sites.map((id, i): Site => {
    const harbor = map === 'harbor'
    const column = i < 4 ? i : 7 - i
    return {
      id, name: roleNames[id],
      kind: i === 0 ? 'shop' : i === scenario.sites.length - 1 ? 'brewery' : 'depot',
      x: 11 + column * 26, y: harbor ? (i < 4 ? 23 : 77) : (i % 2 ? 64 : 36),
      price: 12 - i * (harbor ? 1 : 2),
      demand: i === 0 ? scenario.demand : [],
    }
  })
  return {
    name: mapNames[map], sites, rounds: 16, terrain: map,
    links: scenario.routes.map(({ from, to, shippingRounds }) => ({ from, to, delay: shippingRounds })),
  }
}

export function builtInMaps() {
  return new Map([['river', chainMap('river')], ['harbor', chainMap('harbor')], ['network-0', exampleNetwork()]])
}
