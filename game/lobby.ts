import { displayMap, errorText, hr, strategyName, t } from './i18n.ts'
import { activeNetwork, routeProblem, singleChain, strategies } from './engine/network.ts'
import { createNetworkMap } from './network-map.ts'
import { createPreview } from './board.ts'
import { policies, type Role } from './engine/solo.ts'
import type { LiveCommand, RoomState, Slot, SlotMode } from './protocol.ts'

type Labels = Record<string, string>

export function roomLabels(room: RoomState, defaults: Labels): Labels {
  const network = room.settings.network
  return network ? Object.fromEntries(displayMap(network).sites.map(s => [s.id, s.name])) : defaults
}

export function activeRoles(room: RoomState) {
  return room.slots.filter(slot => slot.mode !== 'closed').map(slot => slot.role)
}

export function blockedLaunch(room: RoomState) {
  if (!room.members.length || requiredSeats(room).length) return true
  return !!room.settings.network && !!routeProblem(activeNetwork(room.settings.network, activeRoles(room)))
}

export function vacant(room: RoomState, slot: Slot) {
  return (slot.mode === 'open' || slot.mode === 'human') && !room.members.some(m => m.role === slot.role)
}

export function requiredSeats(room: RoomState) {
  return room.slots.filter(slot => slot.mode === 'human' && vacant(room, slot))
}

export function modeLabel(mode: SlotMode) {
  if (mode === 'open') return t('Open · AI if empty')
  if (mode === 'human') return t('Human only')
  if (mode === 'closed') return t('Closed')
  return (hr ? 'Računalo · ' : 'AI · ') + strategyName(mode)
}

const el = (id: string) => document.getElementById(id)!

export function preview(room: RoomState, labels: Labels) {
  const active = activeRoles(room)
  const host = el('room-preview')
  const dark = document.documentElement.hasAttribute('data-dark')
  const network = room.settings.network && displayMap(room.settings.network)
  const key = JSON.stringify([room.code, room.settings.map, active, room.you, dark, hr])
  if (host.dataset.key !== key) {
    host.dataset.key = key
    if (network) {
      createNetworkMap(host, activeNetwork(network, active), { selected: room.you ?? '' })
      host.setAttribute('aria-label', hr ? 'Dostavne rute · ' + network.name : network.name + ' delivery routes')
    } else if (room.settings.map !== 'network') {
      createPreview(host, room.settings.map, active as Role[], room.you as Role | undefined, dark)
      host.setAttribute('aria-label', hr ? 'Dostavna ruta · ' + [...active].reverse().map(role => labels[role]).join(' → ') + ' → kupci' : 'Delivery route from ' + [...active].reverse().map(role => labels[role]).join(' to ') + ' to customers')
    }
  }
  const open = room.slots.filter(slot => vacant(room, slot)).length
  const bots = active.length - room.members.length - open
  const counts = hr ? [`Lokacije · ${active.length} od ${room.slots.length}`, `Igrači · ${room.members.length}`, `Slobodno · ${open}`, `Računalo · ${bots}`] : [
    `${active.length} of ${room.slots.length} sites`, `${room.members.length} joined`, `${open} open`, `${bots} AI`,
  ]
  el('chain-counts').replaceChildren(...counts.map(text => {
    const badge = document.createElement('span')
    badge.textContent = text
    return badge
  }))
  if (network) {
    const board = activeNetwork(network, active)
    el('chain-route').textContent = errorText(routeProblem(board)) ||
      (hr ? `Rute · ${board.links.length} · Trgovine · ${board.sites.filter(s => s.kind === 'shop').length}`
        : board.links.length + ' routes · ' + board.sites.filter(s => s.kind === 'shop').length + ' retail sites')
    el('slot-guide').textContent = (hr ? `Slobodna mjesta preuzima računalo (${strategyName(room.settings.policy)}). Mjesta samo za igrače moraju biti popunjena. `
      : room.settings.policy + ' AI fills open slots. Human-only slots require a player. ') +
      (singleChain(network) ? t('Neighbors trade directly across closed sites.') : t('Closing a site removes its routes.'))
    return
  }
  const first = labels[active[0]]
  const last = labels[active.at(-1)!]
  el('chain-route').textContent = hr ? `Proizvodnja · ${last}. Prodaja kupcima · ${first}.` : first === last ? `${first} produces and serves customers directly.`
    : `${last} produces. ${first} serves customers.`
  el('slot-guide').textContent = hr ? `Slobodna mjesta preuzima računalo (${strategyName(room.settings.policy)}). Mjesta samo za igrače moraju biti popunjena. Zatvorene lokacije se preskaču.`
    : `Open slots go to ${room.settings.policy} AI at launch. Human-only slots must be filled. Closed sites are skipped.`
}

// A player moves with their private seat token. Selecting another occupied
// destination exchanges both assignments in one server transaction.
export function slotPicker(
  room: RoomState, slot: Slot, labels: Labels, commit: (action: LiveCommand, removed?: string) => void,
) {
  const { role, mode } = slot
  const member = room.members.find(m => m.role === role)
  const picker = document.createElement('select')
  picker.setAttribute('aria-label', t('Manage ') + labels[role])
  picker.dataset.role = role
  if (member) {
    picker.add(new Option(t('Move or swap…'), ''))
    for (const target of room.slots) {
      if (target.role === role) continue
      const other = room.members.find(m => m.role === target.role)
      const title = other ? t('Swap with ') + other.name : t('Move to ') + labels[target.role]
      picker.add(new Option(other ? title + ' · ' + labels[target.role] : title, 'move:' + target.role))
    }
  }
  if (!member?.host) {
    const modes: SlotMode[] = room.settings.network ? ['open', 'human', ...strategies, 'closed'] : ['open', 'human', ...policies, 'closed']
    for (const value of modes) {
      picker.add(new Option((member ? t('Remove → ') : '') + modeLabel(value), value))
    }
  }
  const original = member ? '' : mode
  picker.value = original
  picker.onchange = () => {
    const value = picker.value
    picker.value = original
    if (original === value) return
    const to = room.slots.find(s => 'move:' + s.role === value)?.role
    const revision = room.revision
    if (to) commit({ action: 'move', role, to, revision })
    else commit({ action: 'slot', role, mode: value as SlotMode, revision }, member?.name)
  }
  return picker
}
