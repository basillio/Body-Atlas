import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { prepareVolume, checkStorage } from './volume.js'

process.umask(0o077)
const data = '/data/atlas'
const env = process.env
if (
  (env.RAILWAY_ENVIRONMENT_ID || env.RAILWAY_PUBLIC_DOMAIN) &&
  env.DATABASE_URL !== undefined &&
  !env.DATABASE_URL.trim()
)
  throw Error('DATABASE_URL is empty. Check the Railway reference.')
const usingFile = !env.DATABASE_URL?.trim() || env.IMPORT_SQLITE === '1'
if (usingFile && resolve(env.DATA_DIR || data) !== data)
  throw Error(
    'Use DATA_DIR=/data/atlas in this container. The standard volume mount is /data.',
  )
env.DATA_DIR = data
const mount = env.RAILWAY_VOLUME_MOUNT_PATH
if (usingFile && mount && !['/data', data].includes(resolve(mount)))
  throw Error(
    'The Railway volume is mounted outside the configured database location. Check the existing volume before changing its mount path. Expected /data.',
  )
if (usingFile && env.RAILWAY_ENVIRONMENT_ID && !mount)
  console.warn(
    '[storage] No Railway volume detected. Mount persistent storage at /data before storing user data.',
  )

const startingUid = process.getuid()
try {
  if (startingUid === 0) {
    if (usingFile) prepareVolume('/data')
    process.setgroups([])
    process.setgid(1000)
    process.setuid(1000)
  } else if (usingFile) {
    mkdirSync(data, { recursive: true, mode: 0o700 })
  }
  if (usingFile) {
    checkStorage(data)
    console.log(
      '[storage] Ready at ' +
        data +
        ' (uid=' +
        process.getuid() +
        ', gid=' +
        process.getgid() +
        ')',
    )
  }
} catch (error) {
  console.error(
    '[storage] Startup failed. Initial uid=' +
      startingUid +
      ', current uid=' +
      process.getuid() +
      ', path=' +
      (error.path || data) +
      ', code=' +
      (error.code || 'unknown'),
  )
  if (startingUid !== 0 && ['EACCES', 'EPERM'].includes(error.code))
    console.error(
      '[storage] Set RAILWAY_RUN_UID=0 for the initialization step and use the Dockerfile start command. The server drops to uid 1000.',
    )
  if (error.code === 'EROFS')
    console.error('[storage] The database volume is mounted read-only.')
  throw error
}
await import('../server.js')
