import { Pool } from 'pg'
import { readFileSync } from 'node:fs'
import { digest, random, lifetime } from './database.js'
import { pageSize } from './observations.js'
import { migrateSQLite } from './import-sqlite.js'

const schema = readFileSync(new URL('./postgres.sql', import.meta.url), 'utf8')
async function transaction(pool, fn) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    try {
      await client.query('ROLLBACK')
    } catch {}
    throw err
  } finally {
    client.release()
  }
}

export async function postgres(connectionString, importSource = null) {
  const url = new URL(connectionString)
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    !url.pathname.slice(1)
  )
    throw Object.assign(new Error('Invalid database address'), {
      code: 'INVALID_DATABASE_URL',
    })
  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 6000,
    idleTimeoutMillis: 30000,
    statement_timeout: 30000,
    application_name: 'body-atlas',
  })
  pool.on('error', () =>
    console.warn('[storage] PostgreSQL idle client disconnected'),
  )
  const query = (sql, values) => pool.query(sql, values)
  const one = async (sql, values) => (await query(sql, values)).rows[0]
  async function clean() {
    const now = Date.now()
    await query('DELETE FROM body_atlas.sessions WHERE expires<=$1', [now])
    await query('DELETE FROM body_atlas.pending_google WHERE expires<=$1', [
      now,
    ])
  }
  try {
    const imported = await transaction(pool, async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(648291, 42)')
      await client.query(schema)
      if (importSource) return migrateSQLite(client, importSource)
    })
    if (imported) console.log('[storage] SQLite import: ' + imported)
    await clean()
  } catch (e) {
    await pool.end()
    throw e
  }
  const timer = setInterval(
    () => clean().catch(() => console.warn('[storage] Cleanup unavailable')),
    900000,
  ).unref()
  return {
    async close() {
      clearInterval(timer)
      await pool.end()
    },
    async health() {
      return (await one('SELECT 1 AS ok')).ok === 1
    },
    async register(provider, sub, name, hash, prefs) {
      const row = await one(
        `INSERT INTO body_atlas.users(provider,subject,display_name,password_hash,lang,model,created)
        VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(provider,subject) DO NOTHING RETURNING id`,
        [provider, sub, name, hash, prefs.lang, prefs.model, Date.now()],
      )
      return row?.id
    },
    find(provider, sub) {
      return one(
        'SELECT id,password_hash FROM body_atlas.users WHERE provider=$1 AND subject=$2',
        [provider, sub],
      )
    },
    async login(id, previous) {
      const token = random()
      await transaction(pool, async (client) => {
        if (previous)
          await client.query(
            'DELETE FROM body_atlas.sessions WHERE token_digest=$1',
            [digest(previous)],
          )
        await client.query(
          'INSERT INTO body_atlas.sessions(token_digest,user_id,expires) VALUES($1,$2,$3)',
          [digest(token), id, Date.now() + lifetime * 1000],
        )
      })
      return token
    },
    async logout(token) {
      if (token)
        await query('DELETE FROM body_atlas.sessions WHERE token_digest=$1', [
          digest(token),
        ])
    },
    async identify(token) {
      if (!token) return null
      return (
        await one(
          'SELECT user_id FROM body_atlas.sessions WHERE token_digest=$1 AND expires>$2',
          [digest(token), Date.now()],
        )
      )?.user_id
    },
    async profile(id) {
      if (!id) return null
      return (
        (await one(
          `SELECT provider,display_name AS name,lang,model,created::float8 AS created,
        ARRAY(SELECT structure FROM body_atlas.favorites WHERE user_id=u.id ORDER BY added DESC,structure) AS favorites
        FROM body_atlas.users u WHERE id=$1`,
          [id],
        )) || null
      )
    },
    async update(id, { name, lang, model }) {
      await query(
        'UPDATE body_atlas.users SET display_name=$1,lang=$2,model=$3 WHERE id=$4',
        [name, lang, model, id],
      )
    },
    async setFavorite(id, structure, add) {
      if (add)
        await query(
          'INSERT INTO body_atlas.favorites(user_id,structure,added) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
          [id, structure, Date.now()],
        )
      else
        await query(
          'DELETE FROM body_atlas.favorites WHERE user_id=$1 AND structure=$2',
          [id, structure],
        )
    },
    async journal(uid, device, action, data, item) {
      if (!uid && !device) throw Error('Journal owner required')
      const owner = uid || digest('device:' + device)
      const scope = uid ? 'user_id=$1' : 'device_hash=$1'
      if (action === 'list') {
        let where = scope
        const args = [owner]
        if (data.key) where += ' AND structure=$' + args.push(data.key)
        if (data.day) {
          where += ' AND occurred>=$' + args.push(data.day + 'T00:00')
          where += ' AND occurred<$' + args.push(data.day + 'T24:00')
        }
        const limit = '$' + args.push(pageSize),
          offset = '$' + args.push(data.offset)
        return one(
          `WITH filtered AS (SELECT id,revision,structure AS key,model,side,occurred,kind,intensity,note
          FROM body_atlas.observations WHERE ` +
            where +
            `),
          page AS (SELECT * FROM filtered ORDER BY occurred DESC,id DESC LIMIT ` +
            limit +
            ' OFFSET ' +
            offset +
            `)
          SELECT (SELECT count(*)::int FROM filtered) AS total,
          COALESCE((SELECT json_agg(page ORDER BY occurred DESC,id DESC) FROM page),'[]'::json) AS rows`,
          args,
        )
      }
      if (action === 'remove') {
        const result = await query(
          'DELETE FROM body_atlas.observations WHERE ' +
            scope +
            ' AND id=$2 AND revision=$3',
          [owner, data.id, data.revision],
        )
        return result.rowCount === 1 ? { ok: true } : null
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
      if (action === 'create')
        return one(
          `INSERT INTO body_atlas.observations(user_id,device_hash,structure,model,side,occurred,kind,intensity,note)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,revision`,
          [uid || null, uid ? null : owner, ...values],
        )
      if (action === 'edit')
        return one(
          `UPDATE body_atlas.observations SET structure=$2,model=$3,side=$4,occurred=$5,kind=$6,
          intensity=$7,note=$8,revision=revision+1 WHERE ` +
            scope +
            ' AND id=$9 AND revision=$10 RETURNING id,revision',
          [owner, ...values, data.id, data.revision],
        )
    },
    async remove(id) {
      await query('DELETE FROM body_atlas.users WHERE id=$1', [id])
    },
    async begin(state, browser, verifier, nonce, prefs) {
      await query(
        `INSERT INTO body_atlas.pending_google(state_digest,browser_digest,verifier,nonce,expires,lang,model)
        VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [
          digest(state),
          digest(browser),
          verifier,
          nonce,
          Date.now() + 600000,
          prefs.lang,
          prefs.model,
        ],
      )
    },
    consume(state, browser) {
      return one(
        `DELETE FROM body_atlas.pending_google WHERE state_digest=$1 AND browser_digest=$2 AND expires>$3
        RETURNING verifier,nonce,lang,model`,
        [digest(state), digest(browser), Date.now()],
      )
    },
  }
}
