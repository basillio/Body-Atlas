import { Client } from 'pg'
import { randomUUID } from 'node:crypto'

// This uses only an explicit test instance. Never read the application's DATABASE_URL.
export async function freshDatabase() {
  const base = process.env.TEST_DATABASE_URL
  if (!base)
    throw Error(
      'Set TEST_DATABASE_URL to a dedicated test instance with CREATEDB permission.',
    )
  const name = 'atlas_test_' + randomUUID().replaceAll('-', '')
  const admin = new Client({ connectionString: base })
  await admin.connect()
  try {
    await admin.query('CREATE DATABASE ' + name)
  } catch (e) {
    await admin.end()
    throw e
  }
  const url = new URL(base)
  url.pathname = '/' + name
  return {
    url: url.href,
    async countProfileNotes() {
      const db = new Client({ connectionString: url.href })
      await db.connect()
      try {
        return (
          await db.query(
            'SELECT count(*)::int AS n FROM body_atlas.observations WHERE user_id IS NOT NULL',
          )
        ).rows[0].n
      } finally {
        await db.end()
      }
    },
    async close() {
      try {
        await admin.query('DROP DATABASE ' + name)
      } finally {
        await admin.end()
      }
    },
  }
}
