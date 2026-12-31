import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

// The official node:24-bookworm-slim image provides the node user at 1000:1000.
const uid = 1000,
  gid = 1000

function directory(path, mode) {
  const info = fs.lstatSync(path, { throwIfNoEntry: false })
  if (info && !info.isDirectory())
    throw Error('Expected a real directory at ' + path)
  if (!info) fs.mkdirSync(path, { mode })
  return info || fs.lstatSync(path)
}

// Grant search permission on the mount itself. Access to a subdirectory
// still requires crossing its parent after the container drops privileges.
export function allowTraversal(path, info, io = fs) {
  const mode = info.mode & 0o7777
  if (info.uid === uid) {
    if (!(mode & 0o100)) io.chmodSync(path, mode | 0o100)
    return
  }
  if (info.gid === gid) {
    if (!(mode & 0o010)) io.chmodSync(path, mode | 0o010)
    return
  }
  if (mode & 0o001) return
  // Do not grant the node group the previous group's read/write permissions.
  io.chmodSync(path, (mode & 0o7707) | 0o010)
  io.chownSync(path, info.uid, gid)
}

function own(path, info, mode) {
  if (info.uid !== uid || info.gid !== gid) fs.chownSync(path, uid, gid)
  if ((info.mode & 0o7777) !== mode) fs.chmodSync(path, mode)
}

export function prepareVolume(mount) {
  const parent = directory(mount, 0o700)
  allowTraversal(mount, parent)
  const data = join(mount, 'atlas')
  own(data, directory(data, 0o700), 0o700)
  // Older deployments may have created the SQLite files under a different UID.
  // Leave other volume contents and the database bytes alone.
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const path = join(data, 'atlas.sqlite' + suffix)
    const info = fs.lstatSync(path, { throwIfNoEntry: false })
    if (!info) continue
    if (!info.isFile() || info.nlink !== 1)
      throw Error('Expected a regular SQLite file at ' + path)
    own(path, info, 0o600)
  }
}

export function checkStorage(path) {
  // Exercise the actual service UID before the HTTP server starts.
  const probe = join(path, '.atlas-check-' + randomUUID())
  const fd = fs.openSync(probe, 'wx', 0o600)
  try {
    fs.closeSync(fd)
  } finally {
    fs.unlinkSync(probe)
  }
  const db = join(path, 'atlas.sqlite')
  const info = fs.lstatSync(db, { throwIfNoEntry: false })
  if (info) {
    if (!info.isFile() || info.nlink !== 1)
      throw Error('Expected a regular SQLite file at ' + db)
    fs.accessSync(db, fs.constants.R_OK | fs.constants.W_OK)
  }
}
