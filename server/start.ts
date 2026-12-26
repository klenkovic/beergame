import { attachLive } from './live.ts'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { handleApi } from './api.ts'

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
}
const server = createServer(async (req, res) => {
  const path = req.url?.split('?')[0] ?? ''
  if (path === '/api/room') return handleApi(req, res)
  const file = path === '/' ? '/index.html' : path
  const type = contentTypes[extname(file)]
  // Only serve the built web app. Engine and server sources stay private.
  if (!type || !/^\/(index\.html|THIRD-PARTY-NOTICES\.txt|LICENSE\.md|assets\/[\w.-]+)$/.test(file)) {
    res.writeHead(404).end()
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  try {
    const data = await readFile(new URL('../game/dist' + file, import.meta.url))
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': file.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    res.end(data)
  } catch {
    res.writeHead(404).end()
  }
})
attachLive(server)
const port = Number(process.env.PORT ?? 8080)
const host = process.env.HOST ?? '127.0.0.1'
server.listen(port, host, () => console.log(`Beergame listening at http://${host}:${port}`))
