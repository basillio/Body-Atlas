import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const port = process.env.PORT || 3000
const dist = path.join(__dirname, 'dist')

app.use(express.static(dist, { maxAge: 0 }))
app.get('/health', (_req, res) => res.json({ ok: true }))
app.listen(port, '0.0.0.0', () =>
  console.log(`Body Atlas listening on ${port}`),
)
