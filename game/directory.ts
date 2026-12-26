import { mapNames } from './engine/scenario.ts'
import type { RoomListing } from './protocol.ts'

function entry(room: RoomListing, select: (code: string) => void) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'room-entry'
  const { invite, playing, open, players } = room
  const title = document.createElement('b')
  title.textContent = invite ? invite.host + '’s room' : 'Private room'
  const description = document.createElement('span')
  const titleMap = room.map === 'network' ? room.networkName ?? 'Private map' : mapNames[room.map]
  description.textContent = [titleMap, room.rounds + ' rounds', players + (players === 1 ? ' player' : ' players')].join(' · ')
  const state = document.createElement('strong')
  const status = playing ? 'In progress' : open ? open + ' open' : 'Full'
  if (invite) {
    state.textContent = open ? status + ' →' : status + ' · Watch'
    button.onclick = () => select(invite.code)
  } else {
    button.disabled = true
    state.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v4"/></svg>'
    state.append('Locked')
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
      if (!rooms.length) panel.textContent = 'No rooms yet. Host a game to get started.'
    }
    current.onclose = () => {
      if (current !== socket) return
      panel.textContent = 'Room list unavailable. Reconnecting…'
      timer = window.setTimeout(connect, 3000)
    }
  }
  panel.textContent = 'Looking for rooms…'
  connect()
  return () => {
    clearTimeout(timer)
    socket?.close()
    socket = undefined
  }
}
