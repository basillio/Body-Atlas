// The standalone browser and the Node server use the same value rules.
export const kinds = [
  'pain',
  'ache',
  'sharp',
  'pull',
  'throb',
  'burn',
  'tingle',
  'numb',
  'stiff',
  'other',
]
export const pageSize = 30

export function validMinute(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(text))
    return false
  // Validate the wall-clock value independently of the server's time zone.
  const d = new Date(text + ':00Z')
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 16) === text
}
export const validId = (id) => Number.isSafeInteger(id) && id > 0
export function entry(data, contains) {
  if (!data || typeof data !== 'object') return null
  const {
    key,
    model,
    occurred,
    kind = 'pain',
    intensity = null,
    note = '',
    side = '',
  } = data
  if (
    !['male', 'female'].includes(model) ||
    !contains(model, key) ||
    !validMinute(occurred) ||
    !kinds.includes(kind) ||
    !(
      intensity === null ||
      (Number.isInteger(intensity) && intensity >= 0 && intensity <= 10)
    ) ||
    typeof note !== 'string' ||
    note.length > 1000 ||
    !['', 'l', 'r', 'center', 'both'].includes(side)
  )
    return null
  const pair = /_([lr])$/.exec(key)
  if (pair && side !== pair[1]) return null
  return { key, model, occurred, kind, intensity, note: note.trim(), side }
}
export function validFilter({ key, day, offset }, catalog) {
  return (
    (key === '' || catalog.has(key)) &&
    typeof day === 'string' &&
    (day === '' || validMinute(day + 'T00:00')) &&
    Number.isSafeInteger(offset) &&
    offset >= 0
  )
}
