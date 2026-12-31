import { freshDatabase } from './pg-fixture.mjs'
import { postgres } from '../backend/postgres.js'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { createApp } from '../backend/app.js'
import { googleProvider } from '../backend/google.js'
import { faceItems } from '../src/facial.js'
import { structuresFor } from 'open-anatomy-3d'
import { anatomy } from '../src/structures.js'
import { care } from '../src/care.js'

test('All structures have bilingual self-care references', () => {
  for (const sex of ['male', 'female']) {
    const list = structuresFor(sex)
      .map((row) => ({ ...row, ...anatomy[row.key.replace(/_[lr]$/, '')] }))
      .concat(faceItems)
    for (const item of list)
      for (const lang of [0, 1]) {
        const text = care(item, lang)
        assert.match(text, /https:\/\/www.nhs.uk/i)
        assert.doesNotMatch(text, /undefined/)
      }
  }
})

async function environment(t, provider = null, hosted = false) {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-check-'))
  const pg =
    process.env.ATLAS_TEST_ENGINE === 'postgres' ? await freshDatabase() : null
  let server, app, origin
  const launch = async () => {
    // Get an ephemeral local port. All test traffic stays on loopback.
    server = (await import('node:http')).createServer()
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    origin = 'http://127.0.0.1:' + server.address().port
    app = createApp({
      storage: pg ? await postgres(pg.url) : undefined,
      dir,
      origin: hosted ? 'https://atlas.example.test' : origin,
      dist: dir,
      allowLocal: !hosted,
      google: provider,
      keys: {
        male: ['heart', 'knee_l'],
        female: ['heart', 'knee_l', 'uterus'],
      },
    })
    server.on('request', (req, res) => {
      // Simulate the platform's HTTPS endpoint in this local test only.
      if (hosted) req.headers.host = 'atlas.example.test'
      app.app(req, res)
    })
  }
  const close = async () => {
    await new Promise((done) => server.close(done))
    await app?.close()
  }
  t.after(async () => {
    await close()
    if (pg) await pg.close()
    rmSync(dir, { recursive: true, force: true })
  })
  await launch()
  const makeClient = () => {
    const cookies = new Map()
    let guard = ''
    return async (path, data, expected) => {
      const r = await fetch(origin + path, {
        method: data ? 'POST' : 'GET',
        redirect: 'manual',
        headers: {
          'content-type': 'application/json',
          origin: hosted ? 'https://atlas.example.test' : origin,
          'x-atlas': '1',
          'x-atlas-view': guard,
          cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '),
        },
        body: data ? JSON.stringify(data) : undefined,
      })
      for (const c of r.headers.getSetCookie()) {
        const [k, v] = c.split(';')[0].split('=')
        if (v) cookies.set(k, v)
        else cookies.delete(k)
      }
      if (r.status === 303) return r.headers.get('location')
      const result = await r.json()
      if (expected) assert.equal(r.status, expected)
      else assert.ok(r.ok, result.error)
      if (path === '/api/me') guard = result.guard
      return result
    }
  }
  return {
    makeClient,
    dir,
    pg,
    restart: async () => {
      await close()
      await launch()
    },
  }
}

test('Local profile, persistent preferences and separate favorites', async (t) => {
  const env = await environment(t),
    a = env.makeClient(),
    b = env.makeClient()
  const fields = { login: 'Профіль_A', password: randomUUID() }
  await a('/api/local/register', fields)
  assert.equal((await a('/api/me')).user.provider, 'local')
  await a('/api/profile', { name: 'Анна', model: 'female', lang: 1 })
  await a('/api/favorites', { key: 'uterus', add: true })
  await b('/api/local/register', { login: 'Другий', password: randomUUID() })
  assert.deepEqual((await b('/api/me')).user.favorites, [])
  await a('/api/logout', {})
  assert.equal((await a('/api/me')).user, null)
  await env.restart()
  await a('/api/local/login', fields)
  const { user } = await a('/api/me')
  assert.equal(user.name, 'Анна')
  assert.equal(user.lang, 1)
  assert.equal(user.model, 'female')
  assert.deepEqual(user.favorites, ['uterus'])
  assert.deepEqual(
    (await a('/api/favorites', { key: 'uterus', add: false })).favorites,
    [],
  )
  await a('/api/delete', { confirm: true })
  assert.equal((await a('/api/me')).user, null)
})
test('Google redirect generation and first/returning sign-in with a local provider fixture', async (t) => {
  const real = googleProvider({
    origin: 'http://localhost:3000',
    clientId: 'fixture',
    clientSecret: 'unused',
  })
  const flow = await real.start(),
    link = new URL(flow.url)
  assert.equal(
    link.searchParams.get('redirect_uri'),
    'http://localhost:3000/auth/google/callback',
  )
  assert.equal(link.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(link.searchParams.get('nonce'), flow.nonce)
  const fixture = {
    start: () => real.start(),
    finish: async () => ({ subject: 'synthetic-subject', name: 'Example' }),
  }
  const env = await environment(t, fixture, true),
    call = env.makeClient()
  async function signIn() {
    const { url } = await call('/api/google', { model: 'male', lang: 0 })
    const state = new URL(url).searchParams.get('state')
    const result = await call(
      '/auth/google/callback?state=' + state + '&code=fixture',
    )
    assert.equal(result, '/?auth=ok')
    return (await call('/api/me')).user
  }
  const guest = await call('/api/me')
  assert.equal(guest.localJournal, false)
  assert.equal(guest.journalView, '')
  assert.equal((await call('/api/observations/list', all, 401)).error, 'signIn')
  assert.equal(
    (await call('/api/observations/create', sample, 401)).error,
    'signIn',
  )
  assert.equal((await signIn()).provider, 'google')
  await call('/api/observations/create', sample)
  await call('/api/favorites', { key: 'heart', add: true })
  await call('/api/logout', {})
  await call('/api/me')
  assert.deepEqual((await signIn()).favorites, ['heart'])
  const entries = await call('/api/observations/list', all)
  assert.equal(entries.rows[0].note, sample.note)
})

const all = { key: '', day: '', offset: 0 }
const sample = {
  key: 'knee_l',
  model: 'female',
  side: 'l',
  occurred: '2026-01-07T21:00',
  kind: 'ache',
  intensity: 4,
  note: 'Первая запись',
}

test('Local guest journals survive restarts and stay separate from each other and from profiles', async (t) => {
  const env = await environment(t)
  const a = env.makeClient(),
    b = env.makeClient()
  const journal = async (c) => {
    const { journalView, localJournal } = await c('/api/me')
    assert.equal(localJournal, true)
    return (op, value, expected) =>
      c('/api/observations/' + op, { journalView, ...value }, expected)
  }
  const first = await journal(a),
    other = await journal(b)
  const created = await first('create', sample)
  assert.equal((await other('list', all)).total, 0)
  const noNote = { key: 'heart', model: 'male', occurred: '2026-01-08T10:17' }
  await first('create', noNote)
  await env.restart()
  const history = await first('list', all)
  assert.equal(history.total, 2)
  assert.equal(history.rows[0].note, '')
  assert.equal(history.rows[0].intensity, null)
  assert.equal(history.rows[1].side, 'l')
  assert.equal((await first('list', { ...all, key: 'heart' })).total, 1)
  assert.equal(
    (await first('list', { ...all, day: '2026-01-07' })).rows[0].key,
    'knee_l',
  )
  const next = await first('edit', {
    ...sample,
    ...created,
    note: 'Нове',
    intensity: 0,
  })
  assert.equal(next.revision, 2)
  assert.equal(
    (await first('edit', { ...sample, ...created }, 409)).error,
    'outdated',
  )
  assert.equal(
    (await first('list', { ...all, key: 'knee_l' })).rows[0].intensity,
    0,
  )
  await first('remove', next)
  assert.equal((await first('list', all)).total, 1)
  await a('/api/local/register', { login: 'atlas_one', password: randomUUID() })
  await a('/api/me')
  assert.equal((await a('/api/observations/list', all)).total, 0)
  await a('/api/observations/create', sample)
  await b('/api/local/register', { login: 'atlas_two', password: randomUUID() })
  await b('/api/me')
  assert.equal((await b('/api/observations/list', all)).total, 0)
  await a('/api/delete', { confirm: true })
  await a('/api/me')
  assert.equal((await first('list', all)).total, 1)
  if (env.pg) {
    assert.equal(await env.pg.countProfileNotes(), 0)
    return
  }
  const db = new DatabaseSync(join(env.dir, 'atlas.sqlite'), { readOnly: true })
  assert.equal(
    db
      .prepare('SELECT count(*) n FROM observations WHERE user_id IS NOT NULL')
      .get().n,
    0,
  )
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2)
  db.close()
})
test('Journal input validation and pagination', async (t) => {
  const env = await environment(t)
  const call = env.makeClient(),
    { journalView } = await call('/api/me')
  for (const invalid of [
    { occurred: '2026-02-29T10:20' },
    { intensity: 11 },
    { intensity: 2.4 },
    { note: 'x'.repeat(1001) },
    { side: 'r' },
    { model: 'male', key: 'uterus' },
    { kind: 'other2' },
  ]) {
    assert.equal(
      (
        await call(
          '/api/observations/create',
          { ...sample, ...invalid, journalView },
          400,
        )
      ).error,
      'invalidEntry',
    )
  }
  for (let i = 0; i < 33; i++)
    await call('/api/observations/create', {
      ...sample,
      journalView,
      note: String(i),
    })
  const list = await call('/api/observations/list', { ...all, journalView })
  assert.equal(list.total, 33)
  assert.equal(list.rows[0].note, '32')
  const last = await call('/api/observations/list', {
    ...all,
    journalView,
    offset: 30,
  })
  assert.deepEqual(
    last.rows.map((r) => r.note),
    ['2', '1', '0'],
  )
})
