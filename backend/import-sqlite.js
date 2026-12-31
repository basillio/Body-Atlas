import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'

// Only persistent user records are copied. Existing login sessions must be renewed.
const tables = {
  users: 'id,provider,subject,display_name,password_hash,lang,model,created',
  favorites: 'user_id,structure,added',
  observations:
    'id,user_id,device_hash,structure,model,side,occurred,kind,intensity,note,revision',
}
function abort(code) {
  throw Object.assign(new Error(code), { code })
}

// Must run inside the same transaction and advisory lock as PostgreSQL setup.
export async function migrateSQLite(client, source) {
  const done = await client.query(
    "SELECT 1 FROM body_atlas.migrations WHERE name='sqlite-v1'",
  )
  if (done.rowCount) return 'already completed'
  if (!existsSync(source)) abort('SQLITE_SOURCE_MISSING')
  const sqlite = new DatabaseSync(source, { readOnly: true })
  try {
    sqlite.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN')
    const version = sqlite.prepare('PRAGMA user_version').get().user_version
    if (![1, 2].includes(version)) abort('SQLITE_SOURCE_VERSION')
    if (sqlite.prepare('PRAGMA quick_check').get().quick_check !== 'ok')
      abort('SQLITE_SOURCE_CHECK')
    await client.query(
      'LOCK TABLE body_atlas.users,body_atlas.favorites,body_atlas.observations IN ACCESS EXCLUSIVE MODE',
    )
    const counts = []
    for (const [table, columns] of Object.entries(tables)) {
      if (
        (await client.query('SELECT 1 FROM body_atlas.' + table + ' LIMIT 1'))
          .rowCount
      )
        abort('POSTGRES_NOT_EMPTY')
      if (version === 1 && table === 'observations') continue
      const fields = columns.split(',')
      const rows = sqlite.prepare('SELECT ' + columns + ' FROM ' + table)
      let buffer = [],
        count = 0
      async function flush() {
        if (!buffer.length) return
        const values = []
        const params = buffer.map(
          (row) =>
            '(' +
            fields.map((key) => '$' + values.push(row[key])).join(',') +
            ')',
        )
        const inserted = await client.query(
          'INSERT INTO body_atlas.' +
            table +
            ' (' +
            columns +
            ') VALUES ' +
            params.join(','),
          values,
        )
        if (inserted.rowCount !== buffer.length) abort('IMPORT_COUNT_MISMATCH')
        count += inserted.rowCount
        buffer = []
      }
      for (const row of rows.iterate()) {
        buffer.push(row)
        if (buffer.length === 100) await flush()
      }
      await flush()
      const actual = (
        await client.query('SELECT count(*)::int AS n FROM body_atlas.' + table)
      ).rows[0].n
      if (
        count !== actual ||
        count !== sqlite.prepare('SELECT count(*) AS n FROM ' + table).get().n
      )
        abort('IMPORT_COUNT_MISMATCH')
      counts.push(table + '=' + count)
    }
    for (const table of ['users', 'observations']) {
      const next = (
        await client.query(
          'SELECT COALESCE(MAX(id),0)+1 AS n FROM body_atlas.' + table,
        )
      ).rows[0].n
      if (!Number.isSafeInteger(next) || next < 1) abort('IMPORT_ID_RANGE')
      await client.query(
        'ALTER TABLE body_atlas.' +
          table +
          ' ALTER COLUMN id RESTART WITH ' +
          next,
      )
    }
    await client.query(
      "INSERT INTO body_atlas.migrations(name) VALUES('sqlite-v1')",
    )
    return counts.join(', ')
  } finally {
    sqlite.close()
  }
}
