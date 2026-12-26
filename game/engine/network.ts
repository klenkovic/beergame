import type { Account, Decision, Network, Rules, Site, Strategy } from './network-types.ts'

import { planSupply, policies } from './solo.ts'

export const strategies = ['Market', ...policies] as const
export const defaultRules: Rules = { inventory: 15, holding: 1, penalty: 2, policy: 'Market' }

export function exampleNetwork(): Network {
  return {
    name: 'Twin Rivers', rounds: 16,
    sites: [
      { id: 's1', name: 'Hill Brewery', kind: 'brewery', x: 13, y: 24, price: 4, demand: [] },
      { id: 's2', name: 'Lake Brewery', kind: 'brewery', x: 13, y: 76, price: 3, demand: [] },
      { id: 's3', name: 'Central Depot', kind: 'depot', x: 50, y: 24, price: 7, demand: [] },
      { id: 's4', name: 'South Depot', kind: 'depot', x: 50, y: 76, price: 6, demand: [] },
      { id: 's5', name: 'Old Town', kind: 'shop', x: 87, y: 24, price: 12, demand: [4, 4, 4, 9, 9, 7, 5, 5] },
      { id: 's6', name: 'Riverside', kind: 'shop', x: 87, y: 76, price: 10, demand: [3, 5, 7, 3] },
    ],
    links: [
      { from: 's1', to: 's3', delay: 1 }, { from: 's2', to: 's3', delay: 2 },
      { from: 's2', to: 's4', delay: 1 }, { from: 's3', to: 's5', delay: 1 },
      { from: 's3', to: 's6', delay: 1 }, { from: 's4', to: 's6', delay: 2 },
    ],
  }
}

function integer(n: number, min: number, max: number) {
  return Number.isInteger(n) && n >= min && n <= max
}

function named(name: string, limit: number) {
  return typeof name === 'string' && !!name.trim() && name.length <= limit && !/\p{Cc}/u.test(name)
}

// Drafts may temporarily lack a source or destination. Stored data still needs
// safe identifiers, bounded values and references to existing sites.
export function checkDraft(graph: Network) {
  if (graph.terrain !== undefined && graph.terrain !== 'river' && graph.terrain !== 'harbor') throw new Error('Unknown landscape.')
  if (graph.rules !== undefined) {
    const rules = graph.rules
    if (!rules || !strategies.includes(rules.policy) ||
        ![rules.inventory, rules.holding, rules.penalty].every(n => integer(n, 0, 9999))) {
      throw new Error('Choose a strategy and whole stock and cost values from 0 to 9999.')
    }
  }
  if (!named(graph.name, 40)) throw new Error('Name the network using 1–40 characters.')
  if (!integer(graph.rounds, 2, 100)) throw new Error('Choose 2–100 rounds.')
  if (!Array.isArray(graph.sites) || !graph.sites.length || graph.sites.length > 8 || !Array.isArray(graph.links)) throw new Error('Use up to eight sites.')
  const ids = new Set<string>()
  for (const s of graph.sites) {
    if (typeof s.id !== 'string' || !/^[a-zA-Z][\w-]{0,40}$/.test(s.id) || s.id in Object.prototype ||
        s.id === 'customers' || ids.has(s.id)) throw new Error('Each site needs a unique ID.')
    ids.add(s.id)
    if (!named(s.name, 24)) throw new Error('Name each site using 1–24 characters.')
    if (!['brewery', 'depot', 'shop'].includes(s.kind)) throw new Error('Unknown site type.')
    if (![s.x, s.y].every(n => Number.isFinite(n) && n >= 0 && n <= 100)) throw new Error('Keep each site on the board.')
    if (!integer(s.price, 1, 99)) throw new Error('Prices must be whole dollars from 1 to 99.')
    if (!Array.isArray(s.demand) || s.demand.length > 100 || s.demand.some(q => !integer(q, 0, 999)) ||
        (s.kind === 'shop') !== !!s.demand.length) throw new Error('Give each shop 1–100 demand values from 0 to 999.')
  }
  const pairs = new Set<string>()
  for (const link of graph.links) {
    if (!ids.has(link.from) || !ids.has(link.to) || link.from === link.to) throw new Error('Connect two different sites.')
    const key = link.from + ':' + link.to
    if (pairs.has(key)) throw new Error('This route already exists.')
    pairs.add(key)
    if (!integer(link.delay, 1, 4)) throw new Error('Shipping takes 1–4 rounds.')
  }
}

export function validateNetwork(graph: Network) {
  checkDraft(graph)
  if (graph.sites.length === 1 && graph.sites[0].kind === 'shop') return
  if (graph.sites.length < 2) throw new Error('Add at least one brewery and one shop.')
  const names = new Set<string>()
  const outgoing = new Map(graph.sites.map(s => [s.id, graph.links.filter(l => l.from === s.id)]))
  for (const s of graph.sites) {
    const name = s.name.trim().toLowerCase()
    if (names.has(name)) throw new Error('Choose a different name for each site.')
    names.add(name)
    const supply = graph.links.some(l => l.to === s.id)
    const sales = outgoing.get(s.id)!.length > 0
    if (s.kind === 'brewery' && supply) throw new Error('Breweries produce their own beer. Remove incoming routes.')
    if (s.kind === 'shop' && sales) throw new Error('Shops sell to local customers. Remove outgoing routes.')
    if (s.kind !== 'brewery' && !supply) throw new Error(s.name + ' needs a supplier.')
    if (s.kind !== 'shop' && !sales) throw new Error(s.name + ' needs a customer.')
  }
  const visiting = new Set<string>()
  const done = new Set<string>()
  function visit(id: string) {
    if (visiting.has(id)) throw new Error('Remove the cycle. Beer must flow toward a shop.')
    if (done.has(id)) return
    visiting.add(id)
    for (const l of outgoing.get(id)!) visit(l.to)
    visiting.delete(id)
    done.add(id)
  }
  for (const s of graph.sites) visit(s.id)
}

// Allow only known scenario fields across file, browser and room boundaries.
export function cleanNetwork(network: Network): Network {
  validateNetwork(network)
  const { inventory, holding, penalty, policy } = network.rules ?? defaultRules
  return {
    ...(network.rules && { rules: { inventory, holding, penalty, policy } }),
    ...(network.terrain && { terrain: network.terrain }),
    name: network.name, rounds: network.rounds,
    sites: network.sites.map(({ id, name, kind, x, y, price, demand }) =>
      ({ id, name, kind, x, y, price, demand: [...demand] })),
    links: network.links.map(({ from, to, delay }) => ({ from, to, delay })),
  }
}

export function networkBoard(network: Network): Network {
  return structuredClone({ ...network, sites: network.sites.map(s => ({ ...s, demand: [] })) })
}

// Follow the supplier links so imported maps work in any site-array order.
export function singleChain(network: Network) {
  const shops = network.sites.filter(s => s.kind === 'shop')
  if (shops.length !== 1 || network.links.length !== network.sites.length - 1) return
  const path = [shops[0]]
  while (path.length < network.sites.length) {
    const link = network.links.find(l => l.to === path.at(-1)!.id)
    const source = network.sites.find(s => s.id === link?.from)
    if (!source || path.includes(source)) return
    path.push(source)
  }
  return path
}

export function activeNetwork(network: Network, active: string[]): Network {
  const sites = network.sites.filter(s => active.includes(s.id))
  const path = singleChain(network)
  if (!path || sites.length === network.sites.length || !sites.length) {
    const links = network.links.filter(l => active.includes(l.from) && active.includes(l.to))
    return { ...network, sites, links }
  }
  const remaining = path.filter(s => active.includes(s.id))
  const links = remaining.slice(1).map((supplier, i) => {
    const customer = remaining[i]
    // Preserve the longest crossing when neighboring sites start trading directly.
    const skipped = path.slice(path.indexOf(customer), path.indexOf(supplier))
    const delay = Math.max(...skipped.map(s => network.links.find(l => l.to === s.id)!.delay))
    return { from: supplier.id, to: customer.id, delay }
  })
  return { ...network, links, sites: remaining.map((s, i): Site => ({
    ...s, kind: i === 0 ? 'shop' : i === remaining.length - 1 ? 'brewery' : 'depot',
    demand: i === 0 ? path[0].demand : [],
  })) }
}

// A subset of a valid map stays acyclic, but removing a link can strand a site.
export function routeProblem({ sites, links }: Network) {
  if (sites.length === 1 && sites[0].kind === 'shop' && !links.length) return ''
  const stranded = sites.find(s => (s.kind !== 'brewery' && !links.some(l => l.to === s.id)) ||
    (s.kind !== 'shop' && !links.some(l => l.from === s.id)))
  return stranded ? stranded.name + ' needs a complete route from a brewery to a shop. Reopen a neighbor or close this site.' : ''
}

export type ShopOverrides = Record<string, Record<number, number>>

interface Claim {
  buyer: string
  round: number
  quantity: number
  price: number
}

interface Delivery {
  from: string
  to: string
  due: number
  quantity: number
}

export interface NetworkMatch {
  network: Network
  history: Record<string, Account>[]
  waiting: Record<string, Claim[]>
  transit: Delivery[]
  finished: boolean
}

export function retailDemand(site: Site, round: number, price: number) {
  const base = site.demand[(round - 1) % site.demand.length]
  return Math.max(0, Math.round(base * (2 * site.price - price) / site.price))
}

// Claims arrive in round order. Split each same-age group proportionally,
// assigning leftover whole cases by largest remainder then stable buyer ID.
function allocate(claims: Claim[], stock: number, ship: (c: Claim, count: number) => void) {
  const remaining: Claim[] = []
  let i = 0
  while (stock && i < claims.length) {
    const start = i
    let total = 0
    while (i < claims.length && claims[i].round === claims[start].round) total += claims[i++].quantity
    const available = Math.min(stock, total)
    const shares = claims.slice(start, i).map(c => ({
      c, count: Math.floor(c.quantity * available / total), fraction: c.quantity * available % total,
    }))
    shares.sort((a, b) => b.fraction - a.fraction || (a.c.buyer < b.c.buyer ? -1 : 1))
    let extras = available - shares.reduce((n, share) => n + share.count, 0)
    for (const { c, count } of shares) {
      const sent = count + (extras > 0 ? 1 : 0)
      if (extras > 0) extras--
      if (sent) ship(c, sent)
      if (sent < c.quantity) remaining.push({ ...c, quantity: c.quantity - sent })
    }
    stock -= available
  }
  return remaining.concat(claims.slice(i))
}

function settle(match: NetworkMatch, overrides: ShopOverrides, decisions?: Record<string, Decision>): NetworkMatch {
  const { network, history } = match
  const rules = network.rules ?? defaultRules
  const previous = history.at(-1)
  const round = history.length + 1
  const row: Record<string, Account> = {}
  const transit = match.transit.filter(t => t.due > round)
  const waiting: Record<string, Claim[]> = {}
  // Create all accounts before dispatch so iteration order cannot affect costs.
  for (const site of network.sites) {
    const id = site.id
    const prior = previous?.[id]
    const account: Account = {
      round, price: decisions?.[id].price ?? site.price, stock: prior?.stock ?? rules.inventory,
      demand: 0, onTime: 0, shipped: 0, received: 0, pending: 0, backlog: 0,
      revenue: 0, purchases: 0, operating: 0, profit: 0, totalProfit: prior?.totalProfit ?? 0,
      buyers: {}, suppliers: {},
    }
    row[id] = account
    waiting[id] = [...(match.waiting[id] ?? [])]
    const suppliers = site.kind === 'brewery' || network.sites.length === 1 ? [id] : network.links.filter(l => l.to === id).map(l => l.from)
    for (const from of suppliers) {
      const quantity = decisions?.[id].orders[from] ?? 0
      account.suppliers[from] = { received: 0, pending: (prior?.suppliers[from].pending ?? 0) + quantity }
      if (from === id && quantity) {
        transit.push({ from, to: id, quantity, due: round + 1 })
        account.purchases = 2 * quantity
      }
    }
  }
  for (const batch of match.transit) {
    if (batch.due !== round) continue
    const a = row[batch.to]
    a.suppliers[batch.from].received += batch.quantity
    a.suppliers[batch.from].pending -= batch.quantity
    a.received += batch.quantity
    a.stock += batch.quantity
  }
  for (const site of network.sites) {
    const id = site.id
    const account = row[id]
    const links = network.links.filter(l => l.from === id)
    function request(buyer: string, quantity: number, price: number) {
      account.buyers[buyer] = { demand: quantity, shipped: 0, backlog: 0 }
      account.demand += quantity
      if (quantity) waiting[id].push({ round, buyer, quantity, price })
    }
    if (site.kind === 'shop') request('customers', overrides[id]?.[round] ?? retailDemand(site, round, account.price), account.price)
    for (const l of links) request(l.to, decisions?.[l.to].orders[id] ?? 0, previous?.[id].price ?? site.price)
    waiting[id] = allocate(waiting[id], account.stock, (claim, quantity) => {
      account.stock -= quantity
      if (claim.round === round) account.onTime += quantity
      account.shipped += quantity
      account.buyers[claim.buyer].shipped += quantity
      account.revenue += claim.price * quantity
      if (claim.buyer === 'customers') return
      row[claim.buyer].purchases += claim.price * quantity
      const delay = links.find(l => l.to === claim.buyer)!.delay
      transit.push({ from: id, to: claim.buyer, quantity, due: round + delay })
    })
    for (const claim of waiting[id]) {
      account.buyers[claim.buyer].backlog += claim.quantity
      account.backlog += claim.quantity
    }
  }
  for (const a of Object.values(row)) {
    a.pending = Object.values(a.suppliers).reduce((n, s) => n + s.pending, 0)
    a.operating = rules.holding * a.stock + rules.penalty * a.backlog
    a.profit = a.revenue - a.purchases - a.operating
    a.totalProfit += a.profit
  }
  return { network, history: [...history, row], transit, waiting, finished: round === network.rounds }
}

export function startNetwork(network: Network, overrides: ShopOverrides = {}): NetworkMatch {
  return settle({ network: cleanNetwork(network), history: [], transit: [], waiting: {}, finished: false }, overrides)
}

export function validateDecision(account: Account, d: Decision) {
  if (!d || !integer(d.price, 1, 99)) throw new Error('Choose a price from $1 to $99.')
  const sources = Object.keys(account.suppliers)
  if (!d.orders || typeof d.orders !== 'object' || Array.isArray(d.orders) || Object.keys(d.orders).length !== sources.length ||
      sources.some(key => !Object.hasOwn(d.orders, key) || !integer(d.orders[key], 0, 9999))) {
    throw new Error('Order 0–9999 whole cases from each supplier.')
  }
}

export function advanceNetwork(match: NetworkMatch, round: number, decisions: Record<string, Decision>, overrides: ShopOverrides = {}) {
  if (match.finished || round !== match.history.length) throw new Error('Round is closed.')
  const current = match.history.at(-1)!
  const committed: Record<string, Account> = {}
  if (Object.keys(decisions).length !== match.network.sites.length) throw new Error('Expected one decision per site.')
  for (const [id, a] of Object.entries(current)) {
    const d = decisions[id]
    validateDecision(a, d)
    committed[id] = { ...a, nextPrice: d.price, orders: { ...d.orders } }
  }
  return settle({ ...match, history: [...match.history.slice(0, -1), committed] }, overrides, decisions)
}

export function networkView(match: NetworkMatch, id: string) {
  const { network, history } = match
  const site = network.sites.find(s => s.id === id)
  if (!site) throw new Error('Unknown site.')
  const sources = site.kind === 'brewery' || network.sites.length === 1 ? [{ id, delay: 2, price: 2 }] :
    network.links.filter(l => l.to === id).map(l => ({ id: l.from, delay: 1 + l.delay, price: history.at(-1)![l.from].price }))
  return {
    history: structuredClone(history.map(row => row[id])),
    prices: Object.fromEntries(network.sites.map(s => [s.id, history.at(-1)![s.id].price])),
    sources, rounds: network.rounds, finished: match.finished,
  }
}

export function networkBot(view: ReturnType<typeof networkView>, policy: Strategy = 'Market'): Decision {
  const a = view.history.at(-1)!
  const orders: Record<string, number> = Object.fromEntries(view.sources.map(s => [s.id, 0]))
  // Prefer inexpensive offers while accounting for the extra stock needed on slow routes.
  const available = view.sources.filter(s => s.price <= a.price && (policy !== 'Market' || a.round + s.delay <= view.rounds))
  const score = (s: typeof view.sources[number]) => s.price + s.delay
  const best = Math.min(...available.map(score))
  const preferred = available.filter(s => score(s) === best).sort((a,b) => a.id < b.id ? -1 : 1)
  let quantity = a.demand
  if (policy === 'Overreact') quantity += a.backlog
  if (policy === 'Planner' && preferred.length) {
    const recent = view.history.slice(-3).map(row => row.demand)
    quantity = planSupply(recent, a.stock + a.pending - a.backlog, preferred[0].delay).quantity
  }
  preferred.forEach((s, i) => { orders[s.id] = Math.min(9999, Math.floor((quantity + i) / preferred.length)) })
  return { orders, price: a.price }
}
