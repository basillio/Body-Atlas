import { pageSize } from '../backend/observations.js'

// Local HTML edition. No fallback to an in-memory "success" if persistence is blocked.
let pending
function connect() {
  return (pending ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('body-atlas-journal', 1)
    request.onupgradeneeded = () =>
      request.result.createObjectStore('entries', {
        keyPath: 'id',
        autoIncrement: true,
      })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }))
}
export async function offlineJournal(action, data) {
  const db = await connect()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      'entries',
      action === 'list' ? 'readonly' : 'readwrite',
    )
    const store = transaction.objectStore('entries')
    let result
    transaction.onabort = () =>
      reject(transaction.error || new Error('storage'))
    transaction.oncomplete = () => resolve(result)
    if (action === 'list') {
      const req = store.getAll()
      req.onsuccess = () => {
        const records = req.result.filter(
          (row) =>
            (!data.day || row.occurred.startsWith(data.day)) &&
            (!data.key || row.key === data.key),
        )
        records.sort(
          (a, b) => b.occurred.localeCompare(a.occurred) || b.id - a.id,
        )
        result = {
          rows: records.slice(data.offset, data.offset + pageSize),
          total: records.length,
        }
      }
    } else if (action === 'create') {
      const req = store.add({ ...data, revision: 1 })
      req.onsuccess = () => {
        result = { id: req.result, revision: 1 }
      }
    } else {
      const read = store.get(data.id)
      read.onsuccess = () => {
        if (!read.result || data.revision !== read.result.revision) {
          reject(new Error('outdated'))
          return
        }
        if (action === 'remove') store.delete(data.id)
        else store.put({ ...data, revision: data.revision + 1 })
        result = { ok: true }
      }
    }
  })
}
