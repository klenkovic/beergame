import type { IncomingMessage, ServerResponse } from 'node:http'
import { dispatch } from './live.ts'
import { RoomError } from './rooms.ts'

const bodyLimit = 4096
const mapLimit = 64 * 1024

async function readCommand(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (req.method !== 'POST') throw new RoomError(405, 'Room actions require POST.')
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RoomError(415, 'Send room actions as JSON.')
  }
  const bytes: Buffer[] = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > mapLimit) throw new RoomError(413, 'Room action is too large.')
    bytes.push(chunk)
  }
  let body: unknown
  try {
    body = JSON.parse(Buffer.concat(bytes).toString('utf8'))
  } catch {
    throw new RoomError(400, 'Invalid JSON.')
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RoomError(400, 'Expected a room action.')
  }
  if (size > bodyLimit && !('action' in body && body.action === 'create' &&
      'settings' in body && (body.settings as { map?: string })?.map === 'network')) {
    throw new RoomError(413, 'Room action is too large.')
  }
  return body as Record<string, unknown>
}

export async function handleApi(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  try {
    const command = await readCommand(req)
    res.end(JSON.stringify(dispatch(command)))
  } catch (error) {
    if (res.destroyed) return
    const known = error instanceof RoomError
    res.statusCode = known ? error.status : 500
    if (res.statusCode === 405) res.setHeader('Allow', 'POST')
    if (!req.complete) {
      res.setHeader('Connection', 'close')
      req.resume()
    }
    res.end(JSON.stringify({ error: known ? error.message : 'Unable to process this action.' }))
  }
}
