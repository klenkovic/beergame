import type { Server } from 'node:http'
import type { Http2SecureServer } from 'node:http2'
import { WebSocket, WebSocketServer } from 'ws'
import type { RoomEvent, RoomState } from '../game/protocol.ts'
import { listRooms, liveSeat, roomAction, RoomError } from './rooms.ts'

interface Subscriber {
  socket: WebSocket
  code: string
  token: string
  roster: string
}

const channels = new Map<string, Set<Subscriber>>()

const browsers = new Map<WebSocket, string>()
let pendingList = false

function updateDirectory() {
  if (!browsers.size || pendingList) return
  pendingList = true
  setImmediate(() => {
    pendingList = false
    const data = JSON.stringify(listRooms())
    for (const [socket, previous] of browsers) {
      if (socket.readyState !== WebSocket.OPEN || previous === data) continue
      if (socket.bufferedAmount > 512 * 1024) socket.terminate()
      else {
        socket.send(data)
        browsers.set(socket, data)
      }
    }
  })
}

function browse(socket: WebSocket) {
  browsers.set(socket, '')
  updateDirectory()
  let alive = true
  const heartbeat = setInterval(() => {
    if (!alive) return socket.terminate()
    alive = false
    socket.ping()
    updateDirectory()
  }, 30_000)
  socket.on('pong', () => { alive = true })
  socket.on('message', () => socket.close(1008, 'Read-only room list'))
  socket.on('error', () => socket.terminate())
  socket.on('close', () => {
    clearInterval(heartbeat)
    browsers.delete(socket)
  })
}

function send(socket: WebSocket, event: RoomEvent) {
  if (socket.readyState !== WebSocket.OPEN) return
  if (socket.bufferedAmount > 512 * 1024) return socket.terminate()
  socket.send(JSON.stringify(event))
}

function fail(socket: WebSocket, error: unknown) {
  const { status, message } = error instanceof RoomError ? error : new RoomError(500, 'Room service unavailable.')
  send(socket, { type: 'error', status, message })
  if (status === 401 || status === 404 || status === 500) socket.close()
}

function isSnapshot(result: object): result is RoomState {
  return 'members' in result
}

function presence(state: RoomState) {
  return JSON.stringify([state.members, state.watchers])
}

function publish(code: string, sender?: Subscriber, roster?: string) {
  for (const peer of channels.get(code) ?? []) {
    if (peer === sender || (roster && roster === peer.roster)) continue
    try {
      const room = liveSeat(code, peer.token)
      peer.roster = presence(room)
      send(peer.socket, { type: 'update', room })
    } catch (error) {
      fail(peer.socket, error)
    }
  }
}

// HTTP entry and compatibility commands share the same notifications.
export function dispatch(command: Record<string, unknown>, sender?: Subscriber) {
  const result = roomAction(command)
  if (['create', 'join', 'slot', 'move', 'start', 'leave', 'replace'].includes(String(command.action)) ||
      (isSnapshot(result) && result.phase === 'finished')) updateDirectory()
  if (typeof command.code === 'string' && command.action !== 'inspect') {
    const roster = isSnapshot(result) ? presence(result) : undefined
    if (sender && roster) sender.roster = roster
    // A scheduled demand change is private to the director until settlement.
    if (command.action !== 'demand') publish(command.code.trim().toUpperCase(), sender, command.action === 'state' ? roster : undefined)
  }
  return result
}

function connect(socket: WebSocket) {
  let peer: Subscriber | undefined
  let alive = true
  const heartbeat = setInterval(() => {
    if (!alive || !peer) return socket.terminate()
    alive = false
    socket.ping()
  }, 15_000)
  socket.on('error', () => socket.terminate())
  socket.on('close', () => {
    clearInterval(heartbeat)
    if (!peer) return
    const channel = channels.get(peer.code)
    channel?.delete(peer)
    if (!channel?.size) channels.delete(peer.code)
  })
  socket.on('pong', () => {
    if (!peer || alive) return
    alive = true
    try {
      const state = liveSeat(peer.code, peer.token, true)
      publish(peer.code, undefined, presence(state))
    } catch (error) {
      fail(socket, error)
    }
  })
  socket.on('message', (data, binary) => {
    if (socket.readyState !== WebSocket.OPEN) return
    try {
      if (binary) throw new RoomError(400, 'Send JSON text.')
      const command = JSON.parse(data.toString())
      if (!peer) {
        if (command?.action !== 'state' || typeof command.code !== 'string' || typeof command.token !== 'string') {
          throw new RoomError(401, 'Sign in with a room and seat.')
        }
        const code = command.code.trim().toUpperCase()
        const room = dispatch({ action: 'state', code, token: command.token })
        if (!isSnapshot(room)) throw new RoomError(401, 'Seat unavailable.')
        peer = { socket, code, token: command.token, roster: presence(room) }
        const channel = channels.get(code) ?? new Set<Subscriber>()
        channels.set(code, channel.add(peer))
        send(socket, { type: 'reply', room })
        return
      }
      if (!['start', 'order', 'decision', 'leave', 'replace', 'slot', 'move', 'access', 'demand'].includes(command?.action)) {
        throw new RoomError(400, 'Unknown room action.')
      }
      const room = dispatch({ ...command, code: peer.code, token: peer.token }, peer)
      if (isSnapshot(room)) send(socket, { type: 'reply', room })
      else {
        send(socket, { type: 'left' })
        socket.close()
      }
    } catch (error) {
      fail(socket, error instanceof SyntaxError ? new RoomError(400, 'Invalid JSON.') : error)
    }
  })
}

export function attachLive(server: Server | Http2SecureServer, shared = false) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096 })
  server.on('upgrade', (req, stream, head) => {
    if (req.url !== '/api/live' && req.url !== '/api/rooms') {
      if (!shared) stream.destroy()
      return
    }
    const origin = req.headers.origin
    if (origin && origin !== 'http://' + req.headers.host && origin !== 'https://' + req.headers.host) {
      stream.end('HTTP/1.1 403 Forbidden\r\n\r\n')
      return
    }
    sockets.handleUpgrade(req, stream, head, req.url === '/api/rooms' ? browse : connect)
  })
  server.on('close', () => {
    for (const client of sockets.clients) client.terminate()
    sockets.close()
  })
}
