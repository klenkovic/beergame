import { activeNetwork, advanceNetwork, cleanNetwork, networkBoard, networkBot, networkView,
  singleChain, startNetwork, strategies, validateDecision, type NetworkMatch, type ShopOverrides } from '../game/engine/network.ts'
import type { Decision } from '../game/engine/network-types.ts'
import { randomBytes, randomInt } from 'node:crypto'
import { createScenario, sitesFor, type Role } from '../game/engine/scenario.ts'
import { advance, maxOrder, startMatch, type Match } from '../game/engine/simulation.ts'
import { decide, policies, seatView } from '../game/engine/solo.ts'
import type { RoomListing, RoomSettings, RoomState, Slot, SlotMode, WatchRole } from '../game/protocol.ts'

interface Identity {
  name: string
  token: string
  lastSeen: number
}

interface Player extends Identity {
  role: string
}

interface Watcher extends Identity {
  id: string
  role: WatchRole
  approved: boolean
}

type Participant = Player | Watcher

interface Room {
  code: string
  settings: RoomSettings
  players: Map<string, Player>
  slots: Slot[]
  revision: number
  host: Participant
  watchers: Map<string, Watcher>
  overrides: Record<number, number>
  controllers: Partial<Record<string, string>>[]
  botFrom: Partial<Record<string, number>>
  orders: Map<string, number>
  decisions: Map<string, Decision>
  shopOverrides: ShopOverrides
  match?: Match<Role> | NetworkMatch
  expires: number
}

const rooms = new Map<string, Room>()
const idleLifetime = 2 * 60 * 60 * 1000
const disconnectAfter = 60_000
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export class RoomError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// The room code is the invitation. Never derive private listings from snapshots.
export function listRooms(now = Date.now()): RoomListing[] {
  const entries: RoomListing[] = []
  for (const room of rooms.values()) {
    if (room.expires <= now || room.match?.finished) continue
    const { map, rounds, visibility } = room.settings
    const open = room.match ? 0 : room.slots.filter(s =>
      (s.mode === 'open' || s.mode === 'human') && !room.players.has(s.role)).length
    const entry: RoomListing = { map, rounds, playing: !!room.match, players: room.players.size, open }
    if (visibility === 'public') {
      entry.invite = { code: room.code, host: room.host.name }
      if (room.settings.network) entry.networkName = room.settings.network.name
    }
    entries.push(entry)
  }
  return entries.reverse().sort((a, b) => Number(!!b.invite) - Number(!!a.invite))
}

function newCode() {
  let code: string
  do {
    code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')
  } while (rooms.has(code))
  return code
}

function settingsFor(input: unknown): RoomSettings {
  if (!input || typeof input !== 'object') throw new RoomError(400, 'Choose room settings.')
  const { map, rounds, policy, visibility = 'private' } = input as Partial<RoomSettings>
  if (visibility !== 'private' && visibility !== 'public') throw new RoomError(400, 'Choose public or private.')
  if (map === 'network') {
    try {
      const network = cleanNetwork((input as RoomSettings).network!)
      const strategy = policy ?? network.rules?.policy ?? 'Market'
      if (network.rounds !== rounds || !strategies.includes(strategy) || (network.rules && network.rules.policy !== strategy)) throw new Error('Check network length and AI.')
      return { map, rounds, network, policy: strategy, visibility }
    } catch (e) {
      throw new RoomError(400, e instanceof Error && e.constructor === Error ? e.message : 'Invalid network map.')
    }
  }
  if (map !== 'river' && map !== 'harbor') throw new RoomError(400, 'Unknown map.')
  if (rounds !== 16 && rounds !== 40) throw new RoomError(400, 'Choose 16 or 40 rounds.')
  if (!policy || !policies.includes(policy)) throw new RoomError(400, 'Choose a bot policy.')
  return { map, rounds, policy, visibility }
}

function identity(name: unknown, now: number): Identity {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 24 || /\p{Cc}/u.test(name)) {
    throw new RoomError(400, 'Choose a name with 1 to 24 characters.')
  }
  return { name: name.trim(), token: randomBytes(32).toString('base64url'), lastSeen: now }
}

function watcherFor(name: unknown, role: WatchRole, now: number, approved = false): Watcher {
  return { ...identity(name, now), role, approved, id: randomBytes(12).toString('hex') }
}

function roomSites(settings: RoomSettings): readonly string[] {
  return settings.network ? settings.network.sites.map(s => s.id) : sitesFor(settings.map)
}

function playerFor(settings: RoomSettings, name: unknown, role: unknown, now: number): Player {
  const requested = settings.network && typeof role === 'string' ? role.replace(/^site:/, '') : role
  const seat = roomSites(settings).find(id => id === requested)
  if (!seat) throw new RoomError(400, 'Choose a role on this map.')
  return { role: seat, ...identity(name, now) }
}

function connected(player: Participant, now: number) {
  return now - player.lastSeen < disconnectAfter
}

function snapshot(room: Room, now: number, player?: Participant): RoomState {
  const { match, settings } = room
  const watchers = [...room.watchers.values()]
  const info = (w: Watcher) => ({
    id: w.id, role: w.role, name: w.name, host: w === room.host, connected: connected(w, now),
  })
  const state: RoomState = {
    watchers: watchers.filter(w => w.approved).map(info),
    code: room.code,
    slots: room.slots.map(slot => ({ ...slot })),
    revision: room.revision,
    settings: settings.network
      ? { ...settings, network: networkBoard(match && 'network' in match ? match.network : settings.network) }
      : { ...settings },
    phase: !match ? 'lobby' : match.finished ? 'finished' : 'playing',
    members: Array.from(room.players.values(), member => ({
      role: member.role,
      name: member.name,
      host: member === room.host,
      connected: connected(member, now),
      submitted: room.orders.has(member.role) || room.decisions.has(member.role),
    })),
  }
  if (player === room.host) state.requests = watchers.filter(w => !w.approved).map(info)
  if (player && 'id' in player) {
    state.watchId = player.id
    state.watchRole = player.role
    state.pending = !player.approved
    if (!player.approved) return state
    if (player.role === 'director') {
      const future = (values: Record<number, number>) => Object.fromEntries(Object.entries(values)
        .filter(([round]) => Number(round) > (match?.history.length ?? 0)))
      if (settings.network) {
        state.shopOverrides = Object.fromEntries(Object.entries(room.shopOverrides).map(([id, values]) => [id, future(values)]))
      } else state.overrides = future(room.overrides)
    }
    if (match) {
      // Overlay locked decisions on a detached ledger. Never write into a player's history.
      state.controllers = structuredClone(room.controllers)
      state.botFrom = { ...room.botFrom }
      if ('network' in match) {
        state.networkLedger = structuredClone(match.history)
        for (const [id, d] of room.decisions) {
          const account = state.networkLedger.at(-1)![id]
          account.orders = { ...d.orders }
          account.nextPrice = d.price
        }
      } else {
        state.ledger = structuredClone(match.history)
        for (const [role, quantity] of room.orders) state.ledger.at(-1)!.seats[role as Role].order = quantity
      }
    }
  } else if (player) {
    state.you = player.role
    if (match && 'network' in match) {
      state.networkView = networkView(match, player.role)
      const locked = room.decisions.get(player.role)
      if (locked) {
        const account = state.networkView.history.at(-1)!
        account.orders = { ...locked.orders }
        account.nextPrice = locked.price
      }
      if (match.finished) state.networkLedger = structuredClone(match.history)
    } else if (match) {
      state.view = seatView(match, player.role as Role)
      const locked = room.orders.get(player.role)
      if (locked !== undefined) state.view.history.at(-1)!.order = locked
      if (match.finished) state.results = match.history
    }
  }
  return state
}

function controllers(room: Room) {
  const names: Partial<Record<string, string>> = {}
  for (const slot of room.slots) {
    if (slot.mode !== 'closed') names[slot.role] = room.players.get(slot.role)?.name ?? slot.mode + ' AI'
  }
  return names
}

function director(room: Room) {
  return [...room.watchers.values()].find(w => w.role === 'director' && w.approved)
}

function changeDemand(room: Room, actor: Participant, command: Record<string, unknown>) {
  if (actor !== director(room)) throw new RoomError(403, 'Only the director can change demand.')
  const { round, through, quantity } = command
  if (typeof round !== 'number' || typeof through !== 'number' || !Number.isInteger(round) ||
      !Number.isInteger(through) || round < 1 || through < round || through > room.settings.rounds ||
      (quantity !== null && (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 0 || quantity > maxOrder))) {
    throw new RoomError(400, 'Choose valid rounds and a demand of 0–9999 cases.')
  }
  if (round <= (room.match?.history.length ?? 0)) throw new RoomError(409, 'That round has already settled. Choose an upcoming round.')
  if (room.settings.network) {
    const active = activeNetwork(room.settings.network, room.slots.filter(s => s.mode !== 'closed').map(s => s.role))
    const site = active.sites.find(s => s.id === command.shop && s.kind === 'shop')
    if (!site || !room.slots.some(s => s.role === site.id && s.mode !== 'closed')) throw new RoomError(400, 'Choose an active shop.')
    const schedule = room.shopOverrides[site.id] ??= {}
    for (let n = round; n <= through; n++) {
      if (quantity === null) delete schedule[n]
      else schedule[n] = quantity
    }
    return
  }
  const defaults = createScenario(room.settings.map, room.settings.rounds).demand
  for (let n = round; n <= through; n++) {
    if (quantity === null) delete room.overrides[n]
    else room.overrides[n] = quantity
    if (room.match && 'scenario' in room.match) room.match.scenario.demand[n - 1] = quantity ?? defaults[n - 1]
  }
}

// One Node process owns the room. Keep validation, bot decisions and commit
// synchronous so another request cannot enter between the last order and advance.
function settleIfReady(room: Room) {
  const { match, orders, players } = room
  if (!match || match.finished) return
  if ('network' in match) {
    for (const id of players.keys()) if (!room.decisions.has(id)) return
    const choices: Record<string, Decision> = {}
    for (const slot of room.slots) {
      if (slot.mode === 'closed') continue
      const strategy = slot.mode === 'open' || slot.mode === 'human' ? room.settings.policy : slot.mode
      choices[slot.role] = room.decisions.get(slot.role) ?? networkBot(networkView(match, slot.role), strategy)
    }
    room.match = advanceNetwork(match, match.history.length, choices, room.shopOverrides)
    room.decisions.clear()
  } else {
    for (const role of players.keys()) if (!orders.has(role)) return
    if (room.settings.network) throw new Error('Mismatched game settings.')
    const batch = {} as Record<Role, number>
    for (const role of match.scenario.sites) {
      const slot = room.slots.find(s => s.role === role)!
      const policy = policies.find(p => p === slot.mode) ?? room.settings.policy
      // Honour even a zero order from a human who left after submitting.
      batch[role] = orders.get(role) ?? decide(policy, seatView(match, role))
    }
    room.match = advance(match, match.history.length, batch)
    orders.clear()
  }
  room.controllers.push(controllers(room))
}

function submitDecision(room: Room, player: Player, round: unknown, input: unknown) {
  const { match, decisions } = room
  if (!match || !('network' in match)) throw new RoomError(409, 'Wait for a network game to start.')
  const id = player.role
  const d = input as Decision
  try {
    validateDecision(match.history.at(-1)![id], d)
  } catch (e) {
    throw new RoomError(400, e instanceof Error ? e.message : 'Invalid decision.')
  }
  const current = match.history.length
  const same = (price?: number, orders?: Record<string, number>) =>
    price === d.price && Object.entries(d.orders).every(([key, n]) => orders?.[key] === n)
  if (round !== current || match.finished) {
    const previous = match.history.at(-2)?.[id]
    if (round === current - 1 && same(previous?.nextPrice, previous?.orders)) return
    throw new RoomError(409, 'That round is closed or unavailable.')
  }
  const locked = decisions.get(id)
  if (locked) {
    if (same(locked.price, locked.orders)) return
    throw new RoomError(409, 'Your decision is already locked for this round.')
  }
  decisions.set(id, { price: d.price, orders: { ...d.orders } })
  settleIfReady(room)
}

function submit(room: Room, player: Player, round: unknown, quantity: unknown) {
  const { match, orders } = room
  if (!match || 'network' in match) throw new RoomError(409, 'Wait for a classic game to start.')
  if (typeof round !== 'number' || !Number.isInteger(round) || round < 1 ||
      typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 0 || quantity > maxOrder) {
    throw new RoomError(400, 'Invalid round or order quantity.')
  }
  const current = match.history.length
  if (round !== current || match.finished) {
    // A previous response may have been lost after the round committed.
    if (round === current - 1 && match.history[round - 1].seats[player.role as Role].order === quantity) return
    throw new RoomError(409, 'That round is closed or unavailable.')
  }
  if (orders.has(player.role)) {
    if (orders.get(player.role) === quantity) return
    throw new RoomError(409, 'Your order is already locked for this round.')
  }
  orders.set(player.role, quantity)
  settleIfReady(room)
}

function successors(room: Room) {
  const d = director(room)
  return d ? [d, ...room.players.values()] : [...room.players.values()]
}

function removeParticipant(room: Room, player: Participant, now: number) {
  if ('id' in player) room.watchers.delete(player.id)
  else {
    room.players.delete(player.role)
    room.revision++
    if (room.match) {
      room.slots.find(slot => slot.role === player.role)!.mode = room.settings.policy
      // A submitted decision still belongs to the departing player, even if
      // their display name happens to match a generated bot label.
      const submitted = room.orders.has(player.role) || room.decisions.has(player.role)
      room.botFrom[player.role] = room.controllers.length + Number(submitted)
      if (!submitted) room.controllers.at(-1)![player.role] = room.settings.policy + ' AI'
    }
  }
  const remaining = successors(room)
  if (!remaining.length || (room.match && !room.players.size)) {
    rooms.delete(room.code)
    return
  }
  if (room.host === player) {
    room.host = remaining.find(member => connected(member, now)) ?? remaining[0]
  }
  if (!('id' in player)) settleIfReady(room)
}

const modes: readonly SlotMode[] = ['open', 'human', 'closed', ...policies]

function editLobby(room: Room, player: Participant, command: Record<string, unknown>) {
  if (room.host !== player) throw new RoomError(403, 'Only the host can manage slots.')
  if (room.match) throw new RoomError(409, 'Slots are locked after launch.')
  if (command.revision !== room.revision) throw new RoomError(409, 'The lobby changed. Check the slots and try again.')
  const path = room.settings.network && singleChain(room.settings.network)
  const retail = () => path?.find(site => room.slots.some(s => s.role === site.id && s.mode !== 'closed'))
  const previousShop = retail()
  const slot = room.slots.find(s => s.role === command.role)
  if (!slot) throw new RoomError(400, 'Unknown slot.')
  const member = room.players.get(slot.role)
  if (command.action === 'move') {
    const target = room.slots.find(s => s.role === command.to)
    if (!member || !target || target === slot) throw new RoomError(400, 'Choose a player and a different slot.')
    // Move the entire assignment, including the vacancy policy, with its owner.
    const other = room.players.get(target.role)
    const previous = slot.mode
    slot.mode = target.mode
    target.mode = previous
    room.players.delete(slot.role)
    if (other) {
      other.role = slot.role
      room.players.set(slot.role, other)
    }
    member.role = target.role
    room.players.set(target.role, member)
  } else {
    const choices: readonly SlotMode[] = room.settings.network ? ['open', 'human', 'closed', ...strategies] : modes
    const mode = choices.find(value => value === command.mode)
    if (!mode) throw new RoomError(400, 'Unknown slot type.')
    if (mode === 'closed' && !room.slots.some(s => s !== slot && s.mode !== 'closed')) {
      throw new RoomError(409, 'Keep at least one active site.')
    }
    if (member === player) throw new RoomError(409, 'Move yourself to another slot first.')
    if (member) room.players.delete(slot.role)
    slot.mode = mode
  }
  const nextShop = retail()
  if (previousShop && nextShop && previousShop !== nextShop && room.shopOverrides[previousShop.id]) {
    room.shopOverrides[nextShop.id] = room.shopOverrides[previousShop.id]
    delete room.shopOverrides[previousShop.id]
  }
  room.revision++
}

function launch(room: Room) {
  if (!room.players.size) throw new RoomError(409, 'At least one person must play a site.')
  const active: string[] = []
  for (const { role, mode } of room.slots) {
    if (mode === 'closed') continue
    if (mode === 'human' && !room.players.has(role)) throw new RoomError(409, 'Waiting for a human player.')
    active.push(role)
  }
  if (room.settings.network) {
    try {
      room.match = startNetwork(activeNetwork(room.settings.network, active), room.shopOverrides)
    } catch (e) {
      throw new RoomError(409, e instanceof Error ? e.message : 'Check the active routes.')
    }
  } else {
    const scenario = createScenario(room.settings.map, room.settings.rounds, active as Role[])
    for (const [round, value] of Object.entries(room.overrides)) scenario.demand[Number(round) - 1] = value
    room.match = startMatch(scenario)
  }
  for (const slot of room.slots) {
    if (slot.mode === 'open' && !room.players.has(slot.role)) slot.mode = room.settings.policy
    if (slot.mode !== 'closed' && !room.players.has(slot.role)) room.botFrom[slot.role] = 1
  }
  room.controllers.push(controllers(room))
}

function identify(room: Room, token: unknown) {
  const player = [...room.players.values(), ...room.watchers.values()].find(member => member.token === token)
  if (!player) throw new RoomError(401, 'Your room access has ended.')
  return player
}

function touch(room: Room, player: Participant, now: number) {
  player.lastSeen = now
  if ('id' in player && !player.approved) return
  room.expires = now + idleLifetime
  if (!connected(room.host, now)) {
    room.host = successors(room).find(member => connected(member, now)) ?? room.host
  }
}

// Only incoming activity extends a seat's lifetime. Sending an update never does.
export function liveSeat(code: string, token: string, heartbeat = false) {
  const now = Date.now()
  const room = rooms.get(code)
  if (!room || room.expires <= now) throw new RoomError(404, 'Room not found or expired.')
  const player = identify(room, token)
  if (heartbeat) touch(room, player, now)
  return snapshot(room, now, heartbeat ? undefined : player)
}

export function roomAction(command: Record<string, unknown>, now = Date.now()) {
  const { action, name, role, token } = command
  if (action === 'create') {
    const settings = settingsFor(command.settings)
    let host: Participant
    if (role === 'director') host = watcherFor(name, role, now, true)
    else host = playerFor(settings, name, role, now)
    // Sweep when allocating memory. Other actions only check their own room.
    for (const [code, room] of rooms) {
      if (room.expires <= now) rooms.delete(code)
    }
    if (rooms.size >= 1000) throw new RoomError(503, 'All rooms are occupied. Try again later.')
    const room: Room = {
      code: newCode(), settings, host, players: new Map(), watchers: new Map(), overrides: {}, controllers: [], botFrom: {},
      slots: roomSites(settings).map(role => ({ role, mode: 'open' })), revision: 0,
      orders: new Map(), decisions: new Map(), shopOverrides: {}, expires: now + idleLifetime,
    }
    if ('id' in host) room.watchers.set(host.id, host)
    else room.players.set(host.role, host)
    rooms.set(room.code, room)
    return { ...snapshot(room, now, host), token: host.token }
  }

  const code = typeof command.code === 'string' ? command.code.trim().toUpperCase() : ''
  const room = rooms.get(code)
  if (!room || room.expires <= now) {
    rooms.delete(code)
    throw new RoomError(404, 'Room not found or expired.')
  }
  if (action === 'inspect') return snapshot(room, now)

  if (action === 'join' && (role === 'director' || role === 'observer')) {
    if (room.match?.finished) throw new RoomError(409, 'The game is over.')
    if (role === 'director' && director(room)) throw new RoomError(409, 'This room already has a director.')
    for (const watcher of room.watchers.values()) {
      if (!watcher.approved && !connected(watcher, now)) room.watchers.delete(watcher.id)
    }
    if (room.watchers.size >= 100) throw new RoomError(409, 'The viewing gallery is full.')
    const watcher = watcherFor(name, role, now)
    room.watchers.set(watcher.id, watcher)
    return { ...snapshot(room, now, watcher), token: watcher.token }
  }
  if (action === 'join') {
    if (room.match) throw new RoomError(409, 'This game has already started.')
    const member = playerFor(room.settings, name, role, now)
    if (room.players.has(member.role)) throw new RoomError(409, 'That seat is taken.')
    const mode = room.slots.find(slot => slot.role === member.role)!.mode
    if (mode !== 'open' && mode !== 'human') throw new RoomError(409, 'That slot is unavailable.')
    room.players.set(member.role, member)
    room.revision++
    room.expires = now + idleLifetime
    return { ...snapshot(room, now, member), token: member.token }
  }

  const player = identify(room, token)
  touch(room, player, now)
  switch (action) {
    case 'state':
      break
    case 'access': {
      if (player !== room.host) throw new RoomError(403, 'Only the host can manage viewing access.')
      const watcher = typeof command.id === 'string' && room.watchers.get(command.id)
      if (!watcher || watcher === player || typeof command.allow !== 'boolean') throw new RoomError(409, 'Choose another viewer.')
      if (!command.allow) room.watchers.delete(watcher.id)
      else {
        if (room.match?.finished) throw new RoomError(409, 'The game is over.')
        if (watcher.role === 'director' && director(room)) throw new RoomError(409, 'This room already has a director.')
        watcher.approved = true
      }
      break
    }
    case 'demand':
      changeDemand(room, player, command)
      break
    case 'slot':
    case 'move':
      editLobby(room, player, command)
      break
    case 'start':
      if (room.host !== player) throw new RoomError(403, 'Only the host can start the game.')
      if (!room.match && command.revision !== undefined && command.revision !== room.revision) {
        throw new RoomError(409, 'The lobby changed. Review the slots before starting.')
      }
      if (!room.match) launch(room)
      break
    case 'decision':
      if ('id' in player) throw new RoomError(403, 'Only site players can make decisions.')
      submitDecision(room, player, command.round, command.decision)
      break
    case 'order':
      if ('id' in player) throw new RoomError(403, 'Only site players can order.')
      submit(room, player, command.round, command.quantity)
      break
    case 'leave':
      removeParticipant(room, player, now)
      return {}
    case 'replace': {
      if (room.host !== player) throw new RoomError(403, 'Only the host can replace a player.')
      const member = [...room.players.values()].find(candidate => candidate.role === role)
      if (!member || connected(member, now)) throw new RoomError(409, 'Choose a disconnected player.')
      if (room.match && room.players.size === 1) throw new RoomError(409, 'The last site player must reconnect to continue.')
      removeParticipant(room, member, now)
      break
    }
    default:
      throw new RoomError(400, 'Unknown room action.')
  }
  return snapshot(room, now, player)
}
