// The mounted volume can be owned by root. Prepare just the database subdirectory,
// then drop privileges before opening SQLite or listening for HTTP.
import { mkdirSync, chownSync } from 'node:fs'
if (process.getuid() === 0) {
  if (process.env.DATA_DIR !== '/data/atlas')
    throw Error('Mount the volume at /data and leave DATA_DIR=/data/atlas')
  mkdirSync('/data/atlas', { recursive: true, mode: 0o700 })
  chownSync('/data/atlas', 1000, 1000)
  process.setgroups([])
  process.setgid(1000)
  process.setuid(1000)
}
await import('../server.js')
