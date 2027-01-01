import { hr, mapTitle, t, unit } from './i18n.ts'
import { mapNames } from './engine/scenario.ts'
import type { RoomListing } from './protocol.ts'

function entry(room: RoomListing, select: (code: string) => void) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'room-entry'
  const { invite, playing, open, players } = room
  const title = document.createElement('b')
  title.textContent = invite ? hr ? 'Soba · ' + invite.host : invite.host + '’s room' : t('Private room')
  const description = document.createElement('span')
  const titleMap = room.map === 'network' ? mapTitle(room.networkName ?? t('Private map')) : t(mapNames[room.map])
  description.textContent = [titleMap, room.rounds + ' ' + unit(room.rounds, 'round'), players + ' ' + unit(players, 'player')].join(' · ')
  const state = document.createElement('strong')
  const status = playing ? t('In progress') : open ? hr ? 'Slobodno · ' + open : open + ' open' : t('Full')
  if (invite) {
    state.textContent = open ? status + ' →' : status + t(' · Watch')
    button.onclick = () => select(invite.code)
  } else {
    button.disabled = true
    state.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v4"/></svg>'
    state.append(t('Locked'))
    description.append(' · ' + status)
  }
  button.append(title, description, state)
  return button
}

export function browseRooms(panel: HTMLElement, select: (code: string) => void) {
  const url = new URL('/api/rooms', location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  let socket: WebSocket | undefined
  let timer: number | undefined
  function connect() {
    const current = socket = new WebSocket(url)
    current.onmessage = event => {
      if (current !== socket) return
      const rooms: RoomListing[] = JSON.parse(event.data)
      panel.replaceChildren(...rooms.map(room => entry(room, select)))
      if (!rooms.length) panel.textContent = t('No rooms yet. Host a game to get started.')
    }
    current.onclose = () => {
      if (current !== socket) return
      panel.textContent = t('Room list unavailable. Reconnecting…')
      timer = window.setTimeout(connect, 3000)
    }
  }
  panel.textContent = t('Looking for rooms…')
  connect()
  return () => {
    clearTimeout(timer)
    socket?.close()
    socket = undefined
  }
}
