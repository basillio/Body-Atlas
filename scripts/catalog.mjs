// Build the per-model allowlist for the server without a runtime 3D dependency.
import { writeFileSync } from 'node:fs'
import { structuresFor } from 'open-anatomy-3d'
import { faceItems } from '../src/facial.js'
const keys = (model) =>
  structuresFor(model)
    .concat(faceItems)
    .map((item) => item.key)
writeFileSync(
  'dist/structures.json',
  JSON.stringify({ male: keys('male'), female: keys('female') }),
)
