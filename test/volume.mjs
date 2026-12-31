import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { database } from '../backend/database.js'
import {
  allowTraversal,
  prepareVolume,
  checkStorage,
} from '../backend/volume.js'

test('An inaccessible root-owned mount gives the node group traversal only', () => {
  const path = '/data'
  const calls = []
  const io = {
    chownSync: (...args) => calls.push(['own', ...args]),
    chmodSync: (...args) => calls.push(['mode', ...args]),
  }
  allowTraversal(path, { uid: 0, gid: 0, mode: 0o40700 }, io)
  assert.deepEqual(calls, [
    ['mode', path, 0o710],
    ['own', path, 0, 1000],
  ])
  calls.length = 0
  allowTraversal(path, { uid: 0, gid: 1000, mode: 0o40710 }, io)
  allowTraversal(path, { uid: 0, gid: 0, mode: 0o40755 }, io)
  assert.deepEqual(calls, [])
})

test(
  'Locked parent reproduces the 4.1 error, upgrade and second boot preserve the same SQLite file',
  {
    skip:
      process.platform !== 'linux' || ![0, 1000].includes(process.getuid?.()),
  },
  (t) => {
    const mount = fs.mkdtempSync(join(tmpdir(), 'atlas-volume-'))
    const data = join(mount, 'atlas')
    const root = process.getuid() === 0
    t.after(() => {
      fs.chmodSync(mount, 0o700)
      fs.rmSync(mount, { recursive: true, force: true })
    })
    const initial = database(data)
    const id = initial.register('google', 'fixture', 'Example', null, {
      lang: 1,
      model: 'female',
    })
    initial.setFavorite(id, 'knee_l', true)
    initial.close()
    const dbPath = join(data, 'atlas.sqlite')
    const inode = fs.statSync(dbPath).ino
    const other = join(mount, 'other')
    fs.writeFileSync(other, 'untouched')
    if (root) fs.chownSync(data, 1000, 1000)
    fs.chmodSync(mount, root ? 0o700 : 0o600)
    const opts = root ? { uid: 1000, gid: 1000 } : {}
    const run = (code) =>
      spawnSync(process.execPath, ['--input-type=module', '-e', code, data], {
        ...opts,
        encoding: 'utf8',
      })
    const blocked = run(
      "import fs from 'node:fs';fs.mkdirSync(process.argv[1],{recursive:true})",
    )
    assert.notEqual(blocked.status, 0)
    assert.match(blocked.stderr, /EACCES.*mkdir/)
    for (let iteration = 0; iteration < 2; iteration++) {
      prepareVolume(mount)
      const check = run(`
      import fs from 'node:fs'
      import {DatabaseSync} from 'node:sqlite'
      import assert from 'node:assert/strict'
      const dir=process.argv[1]
      fs.mkdirSync(dir,{recursive:true})
      const db=new DatabaseSync(dir+'/atlas.sqlite')
      db.exec('PRAGMA journal_mode=WAL')
      assert.equal(db.prepare('SELECT structure FROM favorites').get().structure,'knee_l')
      db.prepare("UPDATE users SET display_name=?").run("Sample")
      db.close()
    `)
      assert.equal(check.status, 0, check.stderr)
      checkStorage(data)
      assert.equal(fs.statSync(dbPath).ino, inode)
      assert.equal(fs.statSync(data).mode & 0o777, 0o700)
      assert.equal(fs.statSync(dbPath).mode & 0o777, 0o600)
      assert.equal(fs.readFileSync(other, 'utf8'), 'untouched')
      assert.deepEqual(fs.readdirSync(data), ['atlas.sqlite'])
    }
  },
)
