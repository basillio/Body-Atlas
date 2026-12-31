import { createHash } from 'node:crypto'
import express from 'express'
import { parseCookie } from 'cookie'
import {
  database,
  random,
  lifetime,
  encodePassword,
  matches,
} from './database.js'
import { entry, validFilter, validId } from './observations.js'
import { googleProvider } from './google.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const fail = (res, status, error) => res.status(status).json({ error })
const asyncRoute = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next)
const prefs = ({ lang, model }) => ({
  lang: lang === 1 ? 1 : 0,
  model: model === 'female' ? 'female' : 'male',
})
function name(text) {
  if (typeof text !== 'string') return ''
  return Array.from(
    text
      .normalize('NFC')
      .replace(/[\p{Cc}\p{Cf}]/gu, '')
      .trim(),
  )
    .slice(0, 48)
    .join('')
}
export function createApp({
  origin,
  dir,
  dist,
  clientId,
  clientSecret,
  google = googleProvider({ origin, clientId, clientSecret }),
  allowLocal,
  keys,
  storage,
}) {
  const parsed = new URL(origin)
  const secure = parsed.protocol === 'https:'
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
  if (parsed.origin !== origin || (!local && !secure) || (!local && allowLocal))
    throw Error('Invalid APP_URL or local mode')
  const groups =
    keys || JSON.parse(readFileSync(join(dist, 'structures.json'), 'utf8'))
  const catalog = new Set(
    Array.isArray(groups) ? groups : Object.values(groups).flat(),
  )
  const contains = (model, key) =>
    Array.isArray(groups) ? catalog.has(key) : groups[model].includes(key)
  const store = storage ?? database(dir)
  const app = express()
  app.disable('x-powered-by')
  app.set('query parser', 'simple')
  const sid = secure ? '__Host-atlas' : 'atlas'
  const browser = sid + '-login'
  const cookie = { httpOnly: true, secure, sameSite: 'lax', path: '/' }
  async function signIn(req, res, id) {
    const token = await store.login(id, req.cookies[sid])
    res.cookie(sid, token, { ...cookie, maxAge: lifetime * 1000 })
  }
  app.use((req, res, next) => {
    res.set(
      'Referrer-Policy',
      req.path.startsWith('/auth/') ? 'no-referrer' : 'same-origin',
    )
    res.set('X-Content-Type-Options', 'nosniff')
    res.set('X-Frame-Options', 'DENY')
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
    )
    next()
  })
  app.get(
    '/health',
    asyncRoute(async (_, res) => {
      try {
        if (await store.health()) return res.json({ ok: true })
      } catch {}
      res.status(503).json({ ok: false })
    }),
  )
  app.use(
    ['/api', '/auth'],
    asyncRoute(async (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      if (req.get('host')?.toLowerCase() !== parsed.host)
        return fail(res, 403, 'origin')
      if (
        req.method !== 'GET' &&
        (req.get('origin') !== origin ||
          !req.is('application/json') ||
          req.get('x-atlas') !== '1')
      )
        return fail(res, 403, 'origin')
      req.cookies = parseCookie(req.get('cookie') || '')
      req.uid = await store.identify(req.cookies[sid])
      // Prevent stale tabs from changing a new account after a login in another tab.
      req.guard = req.uid
        ? createHash('sha256')
            .update('view:' + req.cookies[sid])
            .digest('base64url')
        : ''
      if (
        req.method === 'POST' &&
        (req.get('x-atlas-view') || '') !== req.guard
      )
        return fail(res, 409, req.uid ? 'changed' : 'expired')
      next()
    }),
    express.json({ limit: '8kb' }),
  )
  const deviceCookie = sid + '-journal'
  const deviceView = (token) =>
    createHash('sha256')
      .update('journal-view:' + token)
      .digest('base64url')
  app.get(
    '/api/me',
    asyncRoute(async (req, res) => {
      let journalView = ''
      if (local && !req.uid) {
        let token = req.cookies[deviceCookie]
        if (!/^[A-Za-z0-9_-]{43}$/.test(token || '')) token = random()
        res.cookie(deviceCookie, token, {
          ...cookie,
          sameSite: 'strict',
          maxAge: 365 * 86400000,
        })
        journalView = deviceView(token)
      }
      res.json({
        user: await store.profile(req.uid),
        guard: req.guard,
        google: !!google,
        local: allowLocal,
        journalView,
        localJournal: local,
      })
    }),
  )
  // No symptoms, body areas or notes go into request URLs or application logs.
  app.post(
    '/api/observations/:action',
    asyncRoute(async (req, res) => {
      const { action } = req.params
      const body = req.body
      if (!body || typeof body !== 'object')
        return fail(res, 400, 'invalidEntry')
      const device = local && !req.uid ? req.cookies[deviceCookie] : null
      if (!req.uid) {
        if (!local) return fail(res, 401, 'signIn')
        if (!device || deviceView(device) !== body.journalView)
          return fail(res, 409, 'deviceChanged')
      }
      if (!['list', 'create', 'edit', 'remove'].includes(action))
        return fail(res, 404, 'unknown')
      if (action === 'list' && !validFilter(body, catalog))
        return fail(res, 400, 'invalidEntry')
      if (
        (action === 'edit' || action === 'remove') &&
        (!validId(body.id) || !validId(body.revision))
      )
        return fail(res, 400, 'invalidEntry')
      let item
      if (action === 'create' || action === 'edit') {
        item = entry(body, contains)
        if (!item) return fail(res, 400, 'invalidEntry')
      }
      const result = await store.journal(req.uid, device, action, body, item)
      return result ? res.json(result) : fail(res, 409, 'outdated')
    }),
  )
  // Passwords are only supported on a loopback installation.
  const attempts = []
  let running = 0
  function limited() {
    while (attempts.length && attempts[0] < Date.now() - 60000) attempts.shift()
    if (attempts.length >= 20 || running >= 3) return true
    attempts.push(Date.now())
    return false
  }
  app.post(
    '/api/local/:action',
    asyncRoute(async (req, res) => {
      const action = req.params.action
      if (!allowLocal || !['login', 'register'].includes(action))
        return fail(res, 403, 'disabled')
      if (limited()) return fail(res, 429, 'later')
      const { login, password } = req.body
      if (
        typeof login !== 'string' ||
        !/^[\p{L}\p{N}_.-]{3,32}$/u.test(login) ||
        typeof password !== 'string' ||
        password.length < 12 ||
        password.length > 128
      )
        return fail(res, 400, 'invalid')
      const sub = login.normalize('NFC').toLowerCase()
      running++
      try {
        let id
        if (action === 'register') {
          const hash = await encodePassword(password)
          id = await store.register('local', sub, login, hash, prefs(req.body))
          if (!id) return fail(res, 409, 'taken')
        } else {
          const user = await store.find('local', sub)
          if (!(await matches(password, user?.password_hash)))
            return fail(res, 401, 'invalidLogin')
          id = user.id
        }
        await signIn(req, res, id)
        res.json(await store.profile(id))
      } finally {
        running--
      }
    }),
  )
  app.post(
    '/api/google',
    asyncRoute(async (req, res) => {
      if (!google) return fail(res, 503, 'disabled')
      if (limited()) return fail(res, 429, 'later')
      const { url, state, nonce, verifier } = await google.start()
      const check = random()
      await store.begin(state, check, verifier, nonce, prefs(req.body))
      res.cookie(browser, check, { ...cookie, maxAge: 600000 })
      res.json({ url })
    }),
  )
  app.get(
    '/auth/google/callback',
    asyncRoute(async (req, res) => {
      const { code, state, error } = req.query
      const check = req.cookies[browser]
      const pending =
        google &&
        typeof state === 'string' &&
        check &&
        (await store.consume(state, check))
      if (!pending) return res.redirect(303, '/?auth=expired')
      res.clearCookie(browser, cookie)
      if (error === 'access_denied') return res.redirect(303, '/?auth=cancel')
      if (typeof code !== 'string' || !code)
        return res.redirect(303, '/?auth=failed')
      try {
        const identity = await google.finish(code, pending)
        const id =
          (await store.register(
            'google',
            identity.subject,
            name(identity.name) || 'Atlas',
            null,
            pending,
          )) || (await store.find('google', identity.subject)).id
        await signIn(req, res, id)
        res.redirect(303, '/?auth=ok')
      } catch {
        // Never log codes, provider responses or profile data.
        res.redirect(303, '/?auth=failed')
      }
    }),
  )
  app.post(
    '/api/logout',
    asyncRoute(async (req, res) => {
      await store.logout(req.cookies[sid])
      res.clearCookie(sid, cookie)
      res.clearCookie(browser, cookie)
      res.json({ ok: true })
    }),
  )
  app.use('/api', (req, res, next) =>
    req.uid ? next() : fail(res, 401, 'expired'),
  )
  app.post(
    '/api/profile',
    asyncRoute(async (req, res) => {
      const display = name(req.body.name)
      if (
        !display ||
        ![0, 1].includes(req.body.lang) ||
        !['male', 'female'].includes(req.body.model)
      )
        return fail(res, 400, 'profile')
      await store.update(req.uid, { name: display, ...prefs(req.body) })
      res.json(await store.profile(req.uid))
    }),
  )
  app.post(
    '/api/favorites',
    asyncRoute(async (req, res) => {
      const { key, add } = req.body
      if (!catalog.has(key) || typeof add !== 'boolean')
        return fail(res, 400, 'structure')
      await store.setFavorite(req.uid, key, add)
      res.json(await store.profile(req.uid))
    }),
  )
  app.post(
    '/api/delete',
    asyncRoute(async (req, res) => {
      if (req.body.confirm !== true) return fail(res, 400, 'confirm')
      await store.remove(req.uid)
      res.clearCookie(sid, cookie)
      res.json({ ok: true })
    }),
  )
  app.use('/api', (_, res) => fail(res, 404, 'unknown'))
  app.use(express.static(dist, { maxAge: 0 }))
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    const bad = [400, 413, 415].includes(err.status)
    fail(res, bad ? err.status : 500, bad ? 'invalid' : 'server')
  })
  return { app, close: () => store.close() }
}
