import { networkSetup, siteOption } from './network-setup.ts'
import { renderNetworkRoom } from './network-game.ts'
import { setupNetworkWatch } from './network-watch.ts'
import './online.css'
import { browseRooms } from './directory.ts'
import { setupWatch } from './watch.ts'
import { activeRoles, blockedLaunch, modeLabel, preview, roomLabels, requiredSeats, slotPicker, vacant } from './lobby.ts'
import { mapNames } from './engine/scenario.ts'
import { type Role, type SoloGame, type SoloOptions } from './engine/solo.ts'
import type { LiveCommand, RoomEvent, RoomRequest, RoomState, Visibility, WatcherInfo } from './protocol.ts'

interface Hooks {
  labels: Record<Role, string>
  portrait(role: Role): string
  onMatch(options: SoloOptions, game: SoloGame, first: boolean): void
  onEnter(): void
  onExit(): void
}

interface Session {
  code: string
  token: string
}

const key = 'beergame-room-v2'
const el = (id: string) => document.getElementById(id)!
const dialog = el('room-dialog') as HTMLDialogElement
const content = el('room-content')
const team = el('room-team') as HTMLDetailsElement
const start = el('start-room') as HTMLButtonElement
const submit = el('submit') as HTMLButtonElement
const leave = el('leave-room') as HTMLButtonElement
const online = el('online') as HTMLButtonElement

class RoomError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function request(command: RoomRequest): Promise<RoomState> {
  const response = await fetch('/api/room', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(8000),
  })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Room service unavailable')
  }
  const data = await response.json()
  if (!response.ok) throw new RoomError(data.error, response.status)
  return data
}

function showDialog(title: string, html: string) {
  el('room-title').textContent = title
  content.innerHTML = html
  if (!dialog.open) dialog.showModal()
}

el('room-close').onclick = () => dialog.close()

// Use a tab-scoped secret so separate browsers can join with the same invite.
// The copied URL contains only the public room code.
function store(session: Session | undefined) {
  try {
    if (session) sessionStorage.setItem(key, JSON.stringify(session))
    else sessionStorage.removeItem(key)
  } catch {
    // Rooms still work in browsers with site storage disabled.
  }
}

function restore(): Session | undefined {
  try {
    sessionStorage.removeItem('beergame-room')
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (typeof saved?.code === 'string' && typeof saved.token === 'string') return saved
  } catch {
    store(undefined)
  }
}

function pick<T extends string>(select: HTMLSelectElement, items: readonly T[], labels: Record<T, string>) {
  select.replaceChildren(...items.map(item => new Option(labels[item], siteOption(item))))
}

function roomTitle(room: RoomState) {
  return room.settings.network ? room.settings.network.name : mapNames[room.settings.map]
}

function roomForm(labels: Hooks['labels'], enter: (room: RoomState) => void, invite = '') {
  showDialog('Multiplayer', `
    <div class="room-tabs">
      <button id="browse-tab">Browse</button>
      <button id="host-tab">Host</button>
      <button id="join-tab">Join by code</button>
    </div>
    <section id="directory">
      <div id="room-list" aria-label="Available rooms"></div>
      <p>Locked rooms require an invite link or room code. Watching requires host approval.</p>
    </section>
    <form id="room-form">
      <label>Your name<input id="player-name" required maxlength="24" autocomplete="nickname" /></label>
      <label id="code-label">Room code<input id="join-code" maxlength="6" autocomplete="off" /></label>
      <div id="room-options">
        <label>Visibility<select id="room-visibility"><option value="private">Private · invite only</option><option value="public">Public · anyone can join</option></select></label>
        <p id="visibility-note"></p>
        <label>Map<select id="room-scenario"></select></label>
        <fieldset class="preset-options" hidden disabled></fieldset>
      </div>
      <p id="join-info"></p>
      <label id="role-label">Your role<select id="room-role"></select></label>
      <p id="watch-info" hidden></p>
      <p class="room-error" id="entry-error" role="alert"></p>
      <button class="primary" id="room-action"></button>
    </form>`)
  const form = el('room-form') as HTMLFormElement
  const name = el('player-name') as HTMLInputElement
  const code = el('join-code') as HTMLInputElement
  const map = el('room-scenario') as HTMLSelectElement
  const role = el('room-role') as HTMLSelectElement
  const action = el('room-action') as HTMLButtonElement
  const error = el('entry-error')
  const info = el('join-info')
  const browseTab = el('browse-tab') as HTMLButtonElement
  const visibility = el('room-visibility') as HTMLSelectElement
  function explainVisibility() {
    el('visibility-note').textContent = visibility.value === 'public'
      ? 'The browser shows the host and map names. Anyone can choose an open seat.'
      : 'The browser shows a locked room without your name or invite code.'
  }
  visibility.onchange = explainVisibility
  explainVisibility()
  let stopBrowsing: (() => void) | undefined
  dialog.addEventListener('close', () => stopBrowsing?.(), { once: true })
  const hostTab = el('host-tab') as HTMLButtonElement
  const joinTab = el('join-tab') as HTMLButtonElement
  let joining = false
  let inspected = false
  code.value = invite
  const fields = form.querySelector('fieldset')!
  const picker = networkSetup(map, role, fields)
  function describeRole() {
    const watching = role.value === 'observer' || role.value === 'director'
    const note = el('watch-info')
    note.hidden = !watching
    note.textContent = (joining ? 'Host approval required. ' : '') +
      (role.value === 'director' ? 'See every site and set retail demand without playing a site.' : 'Watch every site and its history without playing.')
    action.textContent = joining ? watching ? 'Request access' : 'Join room' : 'Create room'
  }
  role.onchange = describeRole
  function hostRoles() {
    picker.load()
    info.textContent = 'Guests receive the map automatically. Manage seats in the lobby.'
    role.add(new Option('Director · no site', 'director'))
    describeRole()
  }
  function mode(join: boolean, browsing = false) {
    stopBrowsing?.()
    stopBrowsing = undefined
    el('directory').hidden = !browsing
    form.hidden = browsing
    browseTab.setAttribute('aria-pressed', String(browsing))
    name.required = !join
    joining = join
    if (join) fields.disabled = true
    inspected = false
    code.required = join
    code.pattern = join ? '[A-Za-z0-9]{6}' : '.*'
    el('code-label').hidden = !join
    el('room-options').hidden = join
    el('role-label').hidden = join
    hostTab.setAttribute('aria-pressed', String(!join && !browsing))
    joinTab.setAttribute('aria-pressed', String(join))
    error.textContent = ''
    action.textContent = join ? 'Find room' : 'Create room'
    info.textContent = ''
    el('watch-info').hidden = true
    if (!join) hostRoles()
    if (browsing) stopBrowsing = browseRooms(el('room-list'), selected => {
      code.value = selected
      mode(true)
      form.requestSubmit()
    })
  }

  browseTab.onclick = () => mode(false, true)
  hostTab.onclick = () => mode(false)
  joinTab.onclick = () => mode(true)
  code.oninput = () => mode(true)
  map.onchange = hostRoles
  mode(!!invite, !invite)
  form.onsubmit = async event => {
    event.preventDefault()
    if (action.disabled) return
    const player = name.value.trim()
    const roomCode = code.value.toUpperCase()
    const seat = role.value
    if (!player && (!joining || inspected)) {
      error.textContent = 'Enter a player name.'
      return
    }
    error.textContent = ''
    online.disabled = action.disabled = true
    browseTab.disabled = hostTab.disabled = joinTab.disabled = true
    code.readOnly = true
    try {
      if (joining && !inspected) {
        const room = await request({ action: 'inspect', code: roomCode })
        if (!form.isConnected) return
        const open = room.phase === 'lobby' ? room.slots.filter(slot => vacant(room, slot)).map(slot => slot.role) : []
        if (room.phase === 'finished') {
          error.textContent = 'This game has ended.'
          return
        }
        pick(role, open, roomLabels(room, labels))
        role.add(new Option('Observer · no site', 'observer'))
        if (!room.watchers.some(w => w.role === 'director')) role.add(new Option('Director · no site', 'director'))
        info.textContent = `${roomTitle(room)} · ${room.settings.rounds} rounds · ${room.settings.policy} bots`
        el('role-label').hidden = false
        name.required = true
        inspected = true
        describeRole()
        if (player) role.focus()
        else name.focus()
        return
      }
      let command: RoomRequest
      if (joining) command = { action: 'join', name: player, code: roomCode, role: seat }
      else {
        const network = picker.read()
        command = { action: 'create', name: player, role: seat, settings: {
          visibility: visibility.value as Visibility, map: 'network', network, rounds: network.rounds,
          policy: network.rules!.policy,
        } }
      }
      const room = await request(command)
      if (!dialog.open || !form.isConnected) {
        await request({ action: 'leave', code: room.code, token: room.token! })
        return
      }
      dialog.close()
      enter(room)
    } catch (reason) {
      if (!form.isConnected) return
      if (joining && inspected) mode(true)
      error.textContent = reason instanceof RoomError ? reason.message : 'Cannot reach multiplayer. Check the connection and try again.'
    } finally {
      online.disabled = action.disabled = false
      browseTab.disabled = hostTab.disabled = joinTab.disabled = false
      code.readOnly = false
    }
  }
}

export function setupOnline({ labels, portrait, onMatch, onEnter, onExit }: Hooks) {
  let saved = restore()
  let session: Session | undefined
  let snapshot: RoomState | undefined
  let timer: number | undefined
  let socket: WebSocket | undefined
  let retry = 500
  let busy = false
  let offline = false
  let rosterKey = ''
  let accessKey = ''
  const watch = el('watch')
  const showWatch = setupWatch(watch, labels, send)
  const showNetworkWatch = setupNetworkWatch(watch, send)
  const networkHost = el('room-network')

  function problem(message = '') {
    el('room-problem').textContent = message
    el('room-problem').hidden = !message
  }

  function lock(value: boolean) {
    for (const control of networkHost.querySelectorAll<HTMLInputElement | HTMLButtonElement>('form input, form [type=submit]')) {
      control.disabled = value
    }
    el('order').inert = value
    submit.disabled = value
    start.disabled = value || !!snapshot && blockedLaunch(snapshot)
    el('view-access').inert = busy || offline
    watch.inert = busy || offline
    el('room-roster').inert = busy || offline
    leave.disabled = busy
  }

  function confirmation(locked: boolean, quantity?: number, producing = false) {
    el('order').hidden = locked
    el('order-confirmation').hidden = !locked
    if (!locked) return
    el('locked-quantity').textContent = quantity === undefined ? 'Order locked'
      : quantity === 0 ? 'Skipped this round'
      : `${quantity} ${quantity === 1 ? 'case' : 'cases'} ${producing ? 'queued' : 'ordered'}`
  }

  function layout(lobby: boolean, watching = false) {
    el('room').hidden = false
    el('room').classList.toggle('live', !lobby)
    el('online').hidden = el('new').hidden = true
    el('help').hidden = lobby || watching
    document.querySelector<HTMLElement>('.heading')!.hidden = lobby || watching
    if (lobby || watching) {
      el('play').hidden = el('results').hidden = true
      const mission = document.getElementById('mission')
      if (mission) mission.hidden = true
    }
  }

  function exit(message = '') {
    clearTimeout(timer)
    socket?.close()
    socket = undefined
    saved = session = snapshot = undefined
    store(undefined)
    busy = offline = false
    rosterKey = accessKey = ''
    watch.hidden = true
    watch.replaceChildren()
    networkHost.hidden = true
    networkHost.replaceChildren()
    el('view-access').hidden = true
    el('audience').removeAttribute('open')
    problem()
    lock(false)
    confirmation(false)
    dialog.close()
    el('room').hidden = true
    el('online').hidden = el('new').hidden = el('help').hidden = false
    document.querySelector<HTMLElement>('.heading')!.hidden = false
    onExit()
    if (message) {
      showDialog('Room closed', '<p id="closed-message"></p>')
      el('closed-message').textContent = message
    }
  }

  function configure(command: LiveCommand, removed?: string) {
    if (!removed) return send(command)
    showDialog('Remove player?', '<p id="remove-info"></p><button class="primary confirm" id="remove-player">Remove player</button>')
    el('remove-info').textContent = `${removed} will lose access to this room. They can rejoin if another slot is open.`
    el('remove-player').onclick = () => {
      dialog.close()
      send(command)
    }
  }

  function roster(room: RoomState, host: boolean) {
    const names = roomLabels(room, labels)
    const next = JSON.stringify([room.members, room.phase, room.revision, room.you, host])
    if (next === rosterKey) return
    rosterKey = next
    const lobby = room.phase === 'lobby'
    if (lobby) preview(room, labels)
    const entries = room.slots.filter(s => lobby || s.mode !== 'closed').map(slot => {
      const { role, mode } = slot
      const row = document.createElement('li')
      const title = document.createElement('b')
      title.textContent = names[role]
      const player = document.createElement('span')
      const member = room.members.find(member => member.role === role)
      player.className = member ? 'player' : 'bot'
      if (role === room.you) player.classList.add('self')
      const parts = member ? [member.name] : [modeLabel(mode)]
      if (role === room.you) parts.push('you')
      if (member?.host) parts.push('host')
      if (member && !member.connected) parts.push('offline')
      if (room.phase === 'playing' && member?.submitted) parts.push('ready')
      player.textContent = parts.join(' · ')
      if (lobby) {
        const image = document.createElement('div')
        image.className = 'slot-icon'
        const site = room.settings.network?.sites.find(s => s.id === role)
        image.innerHTML = portrait(site?.kind ?? role as Role)
        const detail = document.createElement('div')
        detail.append(title)
        if (member || !host) detail.append(player)
        row.classList.toggle('closed', mode === 'closed')
        row.append(image, detail)
        if (host) row.append(slotPicker(room, slot, names, configure))
      } else row.append(title, player)
      if (!lobby && host && member && !member.connected && room.members.length > 1 && room.phase !== 'finished') {
        const replace = document.createElement('button')
        replace.className = 'room-kick'
        replace.textContent = 'Replace with bot'
        replace.onclick = () => {
          showDialog('Release seat?', '<p id="replace-info"></p><button class="primary confirm" id="replace">Confirm</button>')
          el('replace-info').textContent = `${member.name} will lose access to the ${names[role]} seat.`
          el('replace').onclick = () => {
            dialog.close()
            if (session) send({ action: 'replace', role })
          }
        }
        row.append(replace)
      }
      return row
    })
    el('room-roster').replaceChildren(...entries)
  }

  function access(room: RoomState, host: boolean) {
    const requests = room.phase === 'finished' ? [] : room.requests ?? []
    const key = JSON.stringify([requests, room.watchers, room.watchId, host, room.phase])
    if (accessKey === key) return
    accessKey = key
    const director = room.watchers.find(w => w.role === 'director')
    function row(w: WatcherInfo, pending: boolean) {
      const item = document.createElement('div')
      const name = document.createElement('span')
      const role = w.role === 'director' ? 'Director' : 'Observer'
      name.textContent = pending
        ? `${w.name} requests ${role} access · all records${w.role === 'director' ? ' and demand control' : ''}`
        : [w.name, role, w.host && 'host', w.id === room.watchId && 'you', !w.connected && 'offline'].filter(Boolean).join(' · ')
      item.append(name)
      function control(text: string, allow: boolean) {
        const button = document.createElement('button')
        button.textContent = text
        button.onclick = () => send({ action: 'access', id: w.id, allow })
        item.append(button)
      }
      if (host && !w.host && room.phase !== 'finished') {
        if (pending && !(director && w.role === 'director')) control('Approve', true)
        control(pending ? 'Decline' : 'Remove', false)
      }
      return item
    }
    el('view-access').hidden = !requests.length && !room.watchers.length
    el('access-requests').replaceChildren(...requests.map(w => row(w, true)))
    el('audience').hidden = !room.watchers.length
    const observers = room.watchers.length - Number(!!director)
    el('audience').querySelector('summary')!.textContent = [
      director && 'Director · ' + director.name, observers && observers + (observers === 1 ? ' observer' : ' observers'),
    ].filter(Boolean).join(' · ')
    el('watchers').replaceChildren(...room.watchers.map(w => row(w, false)))
  }

  function apply(room: RoomState) {
    const me = room.members.find(member => member.role === room.you)
    const watching = !!room.watchRole
    const host = me?.host ?? room.watchers.some(w => w.id === room.watchId && w.host)
    const lobby = room.phase === 'lobby'
    const renderNetwork = room.networkView && (room.networkView.history.length !== snapshot?.networkView?.history.length ||
      !!room.networkView.history.at(-1)?.orders !== !!snapshot?.networkView?.history.at(-1)?.orders)
    const first = !snapshot?.view
    const changed = room.view && (first || room.view.round !== snapshot?.view?.round || room.phase !== snapshot?.phase)
    if (snapshot?.phase !== room.phase || snapshot?.pending !== room.pending) {
      layout(lobby, watching)
      if (room.settings.network) {
        document.querySelector<HTMLElement>('main > .heading')!.hidden = true
        el('play').hidden = el('results').hidden = true
        networkHost.hidden = !room.networkView
      }
      // Keep requests above a long lobby roster and below the compact in-game controls.
      if (lobby) el('room-lobby').before(el('view-access'))
      else el('room-lobby').after(el('view-access'))
      team.open = lobby
      el('room-lobby').hidden = !!room.pending
      el('room-code').textContent = room.code
      el('room-map').textContent = roomTitle(room)
      el('room-settings').textContent = `${room.settings.rounds} rounds · ${room.settings.visibility} · ${room.settings.policy} default AI`
      el('copy-invite').hidden = !!room.pending || room.phase === 'finished'
      el('copy-invite').textContent = 'Copy invite'
      leave.textContent = room.phase === 'finished' ? 'Main menu' : 'Leave room'
    }
    if (room.phase === 'finished') {
      clearTimeout(timer)
      socket?.close()
      socket = undefined
      busy = false
    }
    snapshot = room
    watch.hidden = !watching || !!room.pending
    if (!watch.hidden) {
      if (room.settings.network) showNetworkWatch(room)
      else showWatch(room)
    }
    if (!room.pending) {
      roster(room, host)
      access(room, host)
    }
    start.hidden = !lobby || !host
    const waiting = room.members.filter(m => !m.submitted)
    let status = host ? 'Invite your team, then start when everyone has joined.' : 'Waiting for the host to start.'
    const required = requiredSeats(room)
    if (lobby && required.length) {
      const names = roomLabels(room, labels)
      status = 'Waiting for players at ' + required.map(s => names[s.role]).join(', ') + '.'
    }
    if (lobby && !room.members.length) status = 'At least one person must join a site to start.'
    if (room.phase === 'playing') {
      const names = waiting.map(m => m.name).join(', ')
      if (!me) status = 'Watching live · Waiting for ' + names + '.'
      else if (me.submitted) status = (room.settings.network ? 'Decision' : 'Order') + ' locked. Waiting for ' + names + '.'
      else status = room.settings.network ? 'Your turn. Submit your quantities and next price together.' : 'Your turn. Submit your order to continue.'
      if (room.members.some(m => !m.connected)) {
        status += host && room.members.length > 1 ? ' Open Players to replace an offline seat.' : ' A player is offline.'
      }
    }
    if (room.pending) status = room.watchRole === 'director' && room.watchers.some(w => w.role === 'director')
      ? 'Another director was approved. Leave and request observer access to watch instead.'
      : `Waiting for the host to approve your ${room.watchRole} request.`
    if (room.phase === 'finished') status = room.pending ? 'The game ended before approval.' : 'Game complete'
    if (el('room-status').textContent !== status) el('room-status').textContent = status
    if (renderNetwork) {
      renderNetworkRoom(networkHost, room, send)
      if (!me?.submitted) window.scrollTo(0, 0)
    }
    lock(busy || offline || (room.phase === 'playing' && !!me?.submitted))
    if (!me || room.settings.network) return
    const active = activeRoles(room) as Role[]
    confirmation(room.phase === 'playing' && me.submitted, room.view?.history.at(-1)?.order, active.at(-1) === me.role)
    if (changed) {
      onMatch({ ...room.settings, role: me.role as Role, active }, {
        view: () => snapshot!.view!,
        results: () => snapshot!.results!,
        submit(round, quantity) {
          if (!busy && !offline && session && !snapshot?.members.find(m => m.role === me.role)?.submitted) {
            send({ action: 'order', quantity, round })
          }
        },
      }, first)
    }
  }

  function reconnect() {
    clearTimeout(timer)
    socket?.close()
    socket = undefined
    busy = false
    offline = true
    lock(true)
    problem('Connection lost. Reconnecting…')
    timer = window.setTimeout(connect, retry)
    retry = Math.min(8000, retry * 2)
  }

  function connect() {
    if (!session) return
    offline = true
    lock(true)
    const url = new URL('/api/live', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const current = socket = new WebSocket(url)
    timer = window.setTimeout(reconnect, 10000)
    current.onopen = () => {
      if (current === socket) current.send(JSON.stringify({ ...session, action: 'state' }))
    }
    current.onclose = () => {
      if (current === socket) reconnect()
    }
    current.onmessage = event => {
      if (current !== socket) return
      const message: RoomEvent = JSON.parse(event.data)
      // A teammate's action can arrive before our own acknowledgement.
      if (message.type === 'update') {
        apply(message.room)
        return
      }
      clearTimeout(timer)
      busy = false
      if (message.type === 'left') return exit()
      if (message.type === 'error') {
        if ([401, 404].includes(message.status)) return exit(message.message)
        if (offline || message.status >= 500) return reconnect()
        if (snapshot) apply(snapshot)
        problem(message.message)
        return
      }
      offline = false
      retry = 500
      problem()
      apply(message.room)
    }
  }

  function send(command: LiveCommand) {
    if (busy || offline || !socket || socket.readyState !== WebSocket.OPEN) return
    busy = true
    lock(true)
    problem()
    socket.send(JSON.stringify(command))
    // Recover the authoritative seat on timeout. Never replay a decision blindly.
    timer = window.setTimeout(reconnect, 10000)
  }

  function open(invite = '') {
    roomForm(labels, room => {
      session = { code: room.code, token: room.token! }
      store(session)
      onEnter()
      apply(room)
      connect()
    }, invite)
  }

  window.addEventListener('online', () => {
    if (session && snapshot?.phase !== 'finished') reconnect()
  })
  online.onclick = () => open()
  start.onclick = () => {
    if (snapshot) send({ action: 'start', revision: snapshot.revision })
  }
  el('copy-invite').onclick = async () => {
    const url = new URL(location.pathname, location.origin)
    url.searchParams.set('room', session!.code)
    try {
      await navigator.clipboard.writeText(url.href)
      el('copy-invite').textContent = 'Link copied'
    } catch {
      showDialog('Share this invite', '<input aria-label="Room link" id="room-link" readonly>')
      const link = el('room-link') as HTMLInputElement
      link.value = url.href
      link.select()
    }
  }
  leave.onclick = () => {
    if (snapshot?.phase === 'finished') {
      exit()
      return
    }
    showDialog('Leave room?', `
      <p>${snapshot?.watchRole ? 'You will leave the viewing gallery.' :
        offline ? 'Your seat may stay reserved until the host replaces you.' :
        snapshot?.members.length === 1 && snapshot.phase === 'playing' ? 'You are the last player. Leaving ends this game for everyone.' :
        snapshot?.phase === 'lobby' ? 'Your seat will become available.' : 'A bot will take your seat for the rest of the game.'}</p>
      <button class="primary confirm" id="confirm-leave">Leave room</button>`)
    el('confirm-leave').onclick = () => {
      if (offline) exit()
      else if (session) {
        dialog.close()
        send({ action: 'leave' })
      }
    }
  }

  const url = new URL(location.href)
  const invite = url.searchParams.get('room')
  if (invite) {
    url.searchParams.delete('room')
    history.replaceState(null, '', url.href)
  }
  function resume() {
    if (!saved || session) return
    session = saved
    onEnter()
    layout(true)
    el('room-code').textContent = session.code
    el('room-status').textContent = 'Reconnecting…'
    el('copy-invite').hidden = true
    connect()
  }
  if (invite && !saved) open(invite)

  return {
    resume,
    savedCode: () => saved?.code,
    playingNetwork: () => !!snapshot?.settings.network,
    refreshTheme() {
      if (snapshot?.phase === 'lobby' && !snapshot.pending) preview(snapshot, labels)
    },
  }
}
