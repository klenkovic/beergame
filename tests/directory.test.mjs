import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once, on } from 'node:events'
import { attachLive, dispatch } from '../server/live.ts'
import { listRooms } from '../server/rooms.ts'

test('room browser pushes joinable public rooms and redacted private entries', { timeout: 5000 }, async t => {
  const server = createServer()
  attachLive(server)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const socket = new WebSocket('ws://127.0.0.1:' + server.address().port + '/api/rooms')
  t.after(() => {
    socket.close()
    server.close()
  })
  const updates = on(socket, 'message', { signal: t.signal })
  const read = async () => JSON.parse((await updates.next()).value[0].data)
  assert.deepEqual(await read(), [])
  const create = visibility => dispatch({ action: 'create', name: visibility ?? 'Secret host', role: 'shop',
    settings: { map: 'river', rounds: 16, policy: 'Echo', visibility } })
  assert.throws(() => create('unknown'), { status: 400 })
  const privateRoom = create()
  const locked = { map: 'river', rounds: 16, players: 1, open: 3, playing: false }
  assert.deepEqual(await read(), [locked])
  const { code, token } = create('public')
  const listing = await read()
  assert.deepEqual(listing, [{ ...locked, invite: { code, host: 'public' } }, locked])
  dispatch({ action: 'join', code: listing[0].invite.code, role: 'depot', name: 'Guest' })
  assert.equal((await read())[0].open, 2)
  dispatch({ action: 'slot', revision: 1, code, token, role: 'brewery', mode: 'Planner' })
  assert.equal((await read())[0].open, 1)
  dispatch({ action: 'start', code, token })
  const [live] = await read()
  assert.equal(live.playing, true)
  assert.equal(live.open, 0)
  dispatch({ action: 'start', code: privateRoom.code, token: privateRoom.token })
  for (let round = 1; round < 16; round++) {
    dispatch({ action: 'order', code: privateRoom.code, token: privateRoom.token, round, quantity: 0 })
  }
  assert.deepEqual(await read(), [live])
  assert.deepEqual(listRooms(Date.now() + 3 * 3600000), [])
})
