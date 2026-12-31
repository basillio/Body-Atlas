import { createApp } from './backend/app.js'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

process.umask(0o077)
const env = process.env
const port = Number(env.PORT || 3000)
const railway = !!(env.RAILWAY_ENVIRONMENT_ID || env.RAILWAY_PUBLIC_DOMAIN)
const publicBase = env.RAILWAY_PUBLIC_DOMAIN
  ? 'https://' + env.RAILWAY_PUBLIC_DOMAIN
  : null
if (railway && !publicBase && !env.APP_URL)
  throw Error('Set APP_URL to the public HTTPS address on Railway')
const url = new URL(env.APP_URL || publicBase || 'http://localhost:' + port)
if (
  url.pathname !== '/' ||
  url.search ||
  url.hash ||
  url.username ||
  url.password
)
  throw Error('APP_URL must be an origin without a path')
const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
if (railway && local)
  throw Error('Set APP_URL to your public HTTPS address, not localhost')
const host =
  local && !env.ATLAS_CONTAINER
    ? url.hostname === '[::1]'
      ? '::1'
      : '127.0.0.1'
    : '0.0.0.0'
const dir = resolve(env.DATA_DIR || './data')
const dist = fileURLToPath(new URL('./dist', import.meta.url))
if (dir === dist || dir.startsWith(dist + sep))
  throw Error('DATA_DIR must be outside dist')
const { app, close } = createApp({
  origin: url.origin,
  dist,
  dir,
  clientId: env.GOOGLE_CLIENT_ID,
  clientSecret: env.GOOGLE_CLIENT_SECRET,
  allowLocal: local && !railway && env.LOCAL_LOGIN !== '0',
})
const server = app.listen(port, host, () => {
  console.log('Body Atlas · ' + url.origin)
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET)
    console.log('Google login disabled. See README.md for configuration.')
})
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () =>
    server.close(() => {
      close()
      process.exit(0)
    }),
  )
