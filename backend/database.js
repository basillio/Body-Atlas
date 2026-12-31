import { pageSize } from './observations.js'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
export const random = () => randomBytes(32).toString('base64url')
export const digest = (value) =>
  createHash('sha256').update(value).digest('base64url')
export const lifetime = 7 * 24 * 3600
const algorithm = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }

export async function encodePassword(password) {
  const salt = random()
  const bytes = await derive(password, salt, 64, algorithm)
  return 's1.' + salt + '.' + bytes.toString('base64url')
}
export async function matches(password, record) {
  const [version, salt, value] = (
    record || 's1.' + random() + '.' + random()
  ).split('.')
  const bytes = await derive(password, salt, 64, algorithm)
  const expected = Buffer.from(value, 'base64url')
  return (
    !!record &&
    version === 's1' &&
    expected.length === bytes.length &&
    timingSafeEqual(bytes, expected)
  )
}

export function database(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(directory, 'atlas.sqlite'))
  if (db.prepare('PRAGMA user_version').get().user_version > 2) {
    db.close()
    throw new Error('This database needs a newer version of Body Atlas')
  }
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS users(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider TEXT NOT NULL CHECK(provider IN ('google','local')),
      subject TEXT NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT,
      lang INTEGER NOT NULL DEFAULT 0 CHECK(lang IN (0,1)),
      model TEXT NOT NULL DEFAULT 'male' CHECK(model IN ('male','female')),
      created INTEGER NOT NULL,
      UNIQUE(provider,subject)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions(
      token_digest TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
    CREATE TABLE IF NOT EXISTS favorites(
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      structure TEXT NOT NULL,
      added INTEGER NOT NULL,
      PRIMARY KEY (user_id,structure)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pending_google(
      state_digest TEXT PRIMARY KEY, browser_digest TEXT NOT NULL,
      verifier TEXT NOT NULL, nonce TEXT NOT NULL, expires INTEGER NOT NULL,
      lang INTEGER NOT NULL, model TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS observations(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      device_hash TEXT,
      structure TEXT NOT NULL,
      model TEXT NOT NULL CHECK(model IN ('male','female')),
      side TEXT NOT NULL CHECK(side IN ('','l','r','center','both')),
      occurred TEXT NOT NULL,
      kind TEXT NOT NULL,
      intensity INTEGER CHECK(intensity BETWEEN 0 AND 10),
      note TEXT NOT NULL CHECK(length(note)<=1000),
      revision INTEGER NOT NULL DEFAULT 1,
      CHECK ((user_id IS NULL) <> (device_hash IS NULL))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS observations_user ON observations(user_id,occurred DESC,id DESC);
    CREATE INDEX IF NOT EXISTS observations_device ON observations(device_hash,occurred DESC,id DESC);
    PRAGMA user_version=2;
    COMMIT;
  `)
  const query = (sql) => db.prepare(sql)
  function cleanup() {
    query('DELETE FROM sessions WHERE expires<=?').run(Date.now())
    query('DELETE FROM pending_google WHERE expires<=?').run(Date.now())
  }
  cleanup()
  const timer = setInterval(cleanup, 900000).unref()
  return {
    close() {
      clearInterval(timer)
      db.close()
    },
    health() {
      return query('SELECT 1 as ok').get().ok === 1
    },
    register(provider, sub, name, hash, prefs) {
      return query(`INSERT INTO users(provider,subject,display_name,password_hash,lang,model,created)
        VALUES(?,?,?,?,?,?,?) ON CONFLICT(provider,subject) DO NOTHING RETURNING id`).get(
        provider,
        sub,
        name,
        hash,
        prefs.lang,
        prefs.model,
        Date.now(),
      )?.id
    },
    find(provider, sub) {
      return query(
        'SELECT id,password_hash FROM users WHERE provider=? AND subject=?',
      ).get(provider, sub)
    },
    login(id, previous) {
      const token = random()
      if (previous) this.logout(previous)
      query('INSERT INTO sessions VALUES (?,?,?)').run(
        digest(token),
        id,
        Date.now() + lifetime * 1000,
      )
      return token
    },
    logout(token) {
      if (token)
        query('DELETE FROM sessions WHERE token_digest=?').run(digest(token))
    },
    identify(token) {
      return token
        ? query(
            'SELECT user_id FROM sessions WHERE token_digest=? AND expires>?',
          ).get(digest(token), Date.now())?.user_id
        : null
    },
    profile(id) {
      if (!id) return null
      const user = query(
        `SELECT provider,display_name AS name,lang,model,created FROM users WHERE id=?`,
      ).get(id)
      if (!user) return null
      user.favorites = query(
        'SELECT structure FROM favorites WHERE user_id=? ORDER BY added DESC',
      )
        .all(id)
        .map((x) => x.structure)
      return user
    },
    update(id, { name, lang, model }) {
      query('UPDATE users SET display_name=?, lang=?, model=? WHERE id=?').run(
        name,
        lang,
        model,
        id,
      )
    },
    setFavorite(id, structure, add) {
      if (add)
        query('INSERT OR IGNORE INTO favorites VALUES(?,?,?)').run(
          id,
          structure,
          Date.now(),
        )
      else
        query('DELETE FROM favorites WHERE user_id=? AND structure=?').run(
          id,
          structure,
        )
    },
    // Each operation is scoped by the server. A device has no link to a signed-in account.
    journal(uid, device, action, data, item) {
      if (!uid && !device) throw Error('Journal owner required')
      const owner = uid || digest('device:' + device)
      const scope = uid ? 'user_id=?' : 'device_hash=?'
      if (action === 'list') {
        let where = scope
        const args = [owner]
        if (data.key) {
          where += ' AND structure=?'
          args.push(data.key)
        }
        if (data.day) {
          where += ' AND occurred>=? AND occurred<?'
          args.push(data.day + 'T00:00', data.day + 'T24:00')
        }
        const total = query(
          'SELECT count(*) AS n FROM observations WHERE ' + where,
        ).get(...args).n
        const rows = query(
          'SELECT id,revision,structure AS key,model,side,occurred,kind,intensity,note FROM observations WHERE ' +
            where +
            ' ORDER BY occurred DESC,id DESC LIMIT ? OFFSET ?',
        ).all(...args, pageSize, data.offset)
        return { rows, total }
      }
      if (action === 'remove') {
        const result = query(
          'DELETE FROM observations WHERE ' +
            scope +
            ' AND id=? AND revision=?',
        ).run(owner, data.id, data.revision)
        return result.changes === 1 ? { ok: true } : null
      }
      const values = [
        item.key,
        item.model,
        item.side,
        item.occurred,
        item.kind,
        item.intensity,
        item.note,
      ]
      if (action === 'create') {
        return query(
          'INSERT INTO observations(user_id,device_hash,structure,model,side,occurred,kind,intensity,note) VALUES(?,?,?,?,?,?,?,?,?) RETURNING id,revision',
        ).get(uid || null, uid ? null : owner, ...values)
      }
      if (action === 'edit') {
        return query(
          'UPDATE observations SET structure=?,model=?,side=?,occurred=?,kind=?,intensity=?,note=?,revision=revision+1 WHERE ' +
            scope +
            ' AND id=? AND revision=? RETURNING id,revision',
        ).get(...values, owner, data.id, data.revision)
      }
    },
    remove(id) {
      query('DELETE FROM users WHERE id=?').run(id)
    },
    begin(state, browser, verifier, nonce, prefs) {
      query('INSERT INTO pending_google VALUES (?,?,?,?,?,?,?)').run(
        digest(state),
        digest(browser),
        verifier,
        nonce,
        Date.now() + 600000,
        prefs.lang,
        prefs.model,
      )
    },
    consume(state, browser) {
      return query(
        'DELETE FROM pending_google WHERE state_digest=? AND browser_digest=? AND expires>? RETURNING verifier,nonce,lang,model',
      ).get(digest(state), digest(browser), Date.now())
    },
  }
}
