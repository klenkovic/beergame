import { defineConfig, type ViteDevServer, type PreviewServer } from 'vite'
import { attachLive } from './server/live.ts'
import { handleApi } from './server/api.ts'

function rooms({ middlewares, httpServer }: ViteDevServer | PreviewServer) {
  if (httpServer) attachLive(httpServer, true)
  middlewares.use('/api/room', handleApi)
}

export default defineConfig({
  root: 'game',
  plugins: [{ name: 'beergame-rooms', configureServer: rooms, configurePreviewServer: rooms }],
})
