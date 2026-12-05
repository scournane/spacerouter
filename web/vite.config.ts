import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Connect, type Plugin } from 'vite'

// Two pages, routed like server/server.js: the landing at / and the app at /demo.
const PAGES: Record<string, string> = { '/': '/landing.html', '/demo': '/index.html', '/demo/': '/index.html' }
const route: Connect.NextHandleFunction = (req, _res, next) => {
  const [pathname, query] = (req.url ?? '/').split('?')
  const page = PAGES[pathname]
  if (page) req.url = query ? `${page}?${query}` : page
  next()
}
const pages = (): Plugin => ({
  name: 'pages',
  configureServer: server => void server.middlewares.use(route),
  configurePreviewServer: server => void server.middlewares.use(route),
})

export default defineConfig({
  plugins: [react(), tailwindcss(), pages()],
  // The voice worker (Kokoro) splits into chunks, which only ES module workers allow.
  worker: { format: 'es' },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  server: { proxy: { '/api': process.env.API_URL ?? 'http://localhost:3000' } },
  build: {
    rolldownOptions: {
      input: {
        main: path.resolve(import.meta.dirname, 'index.html'),
        landing: path.resolve(import.meta.dirname, 'landing.html'),
      },
    },
  },
})
