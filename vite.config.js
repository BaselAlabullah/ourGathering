import { Readable } from 'node:stream'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react(), {
    name: 'gathering-local-api',
    async configureServer(server) {
      const { createLocalApp } = await import('./server/local.js')
      const app = await createLocalApp()
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, `http://${req.headers.host}`)
        if (url.pathname !== '/api/app') return next()

        try {
          const options = { method: req.method, headers: req.headers }
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            options.body = Readable.toWeb(req)
            options.duplex = 'half'
          }
          const result = await app(new Request(url, options))
          res.statusCode = result.status
          for (const [name, value] of result.headers) {
            if (name !== 'set-cookie') res.setHeader(name, value)
          }
          const cookies = result.headers.getSetCookie()
          if (cookies.length) res.setHeader('set-cookie', cookies)
          if (result.body) Readable.fromWeb(result.body).pipe(res)
          else res.end()
        } catch (error) {
          next(error)
        }
      })
    },
  }],
})
