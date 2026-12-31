import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { freshDatabase } from './pg-fixture.mjs'
import { postgres } from '../backend/postgres.js'
import { database } from '../backend/database.js'

process.env.ATLAS_TEST_ENGINE = 'postgres'
await import('./accounts.mjs')

const sample = {
  key: 'knee_r',
  model: 'female',
  side: 'r',
  occurred: '2026-04-11T09:30',
  kind: 'ache',
  intensity: 4,
  note: 'Праве коліно',
}
const filter = { key: '', day: '', offset: 0 }

test('SQLite import is transactional and idempotent, identity columns are advanced, old sessions stay in SQLite', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-import-'))
  const source = join(dir, 'atlas.sqlite')
  const dest = await freshDatabase()
  t.after(async () => {
    rmSync(dir, { recursive: true, force: true })
    await dest.close()
  })
  const old = database(dir)
  const id = old.register('google', 'one', 'Тест', null, {
    lang: 1,
    model: 'female',
  })
  const session = old.login(id)
  const prefs = old.profile(id)
  old.setFavorite(id, 'knee_r', true)
  for (let i = 1; i <= 102; i++)
    old.journal(
      id,
      null,
      'create',
      {},
      { ...sample, note: sample.note + ' ' + i },
    )
  old.journal(null, 'local-device', 'create', {}, sample)
  old.close()
  await assert.rejects(postgres(dest.url, source + '.missing'), {
    code: 'SQLITE_SOURCE_MISSING',
  })
  for (let i = 0; i < 2; i++) {
    const db = await postgres(dest.url, source)
    try {
      assert.equal(await db.identify(session), undefined)
      assert.deepEqual(await db.profile(id), {
        ...prefs,
        favorites: ['knee_r'],
      })
      const rows = await db.journal(id, null, 'list', filter)
      assert.equal(rows.total, 102)
      assert.equal(rows.rows[0].note, 'Праве коліно 102')
      assert.equal(
        (await db.journal(null, 'local-device', 'list', filter)).total,
        1,
      )
    } finally {
      await db.close()
    }
  }
  const db = await postgres(dest.url)
  try {
    const second = await db.register('google', 'two', 'New', null, {
      lang: 0,
      model: 'male',
    })
    assert.ok(second > id)
    assert.ok((await db.journal(second, null, 'create', {}, sample)).id > 103)
  } finally {
    await db.close()
  }
  const before = database(dir)
  assert.equal(before.identify(session), id)
  assert.equal(before.journal(id, null, 'list', filter).total, 102)
  before.close()
})
test('Import cannot overwrite existing PostgreSQL records', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-used-'))
  const pg = await freshDatabase()
  t.after(async () => {
    rmSync(dir, { recursive: true, force: true })
    await pg.close()
  })
  database(dir).close()
  const db = await postgres(pg.url)
  const id = await db.register('google', 'existing', 'Original', null, {
    lang: 0,
    model: 'male',
  })
  await db.close()
  await assert.rejects(postgres(pg.url, join(dir, 'atlas.sqlite')), {
    code: 'POSTGRES_NOT_EMPTY',
  })
  const verify = await postgres(pg.url)
  try {
    assert.equal((await verify.profile(id)).name, 'Original')
  } finally {
    await verify.close()
  }
})
