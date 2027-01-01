// Local desktop launcher. Only built-ins until the locked packages are ready.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { spawnSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { parseEnv } from 'node:util'
import { createServer } from 'node:net'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const windows = process.platform === 'win32'
const read = (path) => readFileSync(path, 'utf8')
const json = (path) => JSON.parse(read(path))
const stamp = 'node_modules/.body-atlas-runtime'
const pkg = json('package.json')
const lock = json('package-lock.json')
const key = createHash('sha256')
  .update(read('package-lock.json'))
  .update(read('package.json'))
  .update([process.platform, process.arch, process.versions.modules].join('/'))
  .digest('hex')
const direct = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
function installed() {
  try {
    if (read(stamp) !== key) return false
    for (const dep of direct) {
      const path = 'node_modules/' + dep
      if (json(path + '/package.json').version !== lock.packages[path].version)
        return false
    }
    // Check platform-specific Rollup/esbuild binaries and server imports too.
    return (
      spawnSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          "import 'express';import 'pg';import 'google-auth-library';import 'cookie';import 'three';import 'vite';import 'lucide';import 'open-anatomy-3d';import {transformSync} from 'esbuild';transformSync('42')",
        ],
        { stdio: 'ignore' },
      ).status === 0
    )
  } catch {
    return false
  }
}
function npm(...args) {
  // These are fixed commands. User input is never passed to cmd.exe.
  const r = windows
    ? spawnSync(
        process.env.ComSpec || 'cmd.exe',
        ['/d', '/c', 'npm.cmd', ...args],
        { stdio: 'inherit' },
      )
    : spawnSync('npm', args, { stdio: 'inherit' })
  return r.status === 0
}
function install() {
  console.log(
    'Устанавливаю зависимости сервера и интерфейса по package-lock.json…',
  )
  if (
    !npm(
      'ci',
      '--include=dev',
      '--include=optional',
      '--no-audit',
      '--no-fund',
      '--prefer-offline',
    )
  )
    throw Error(
      'Установка npm не завершена. Проверьте соединение с registry.npmjs.org и права записи в папку.',
    )
  writeFileSync(stamp, key)
}
function open(url) {
  if (process.env.ATLAS_NO_OPEN === '1') return
  const [cmd, ...args] = windows
    ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
    : process.platform === 'darwin'
      ? ['open', url]
      : ['xdg-open', url]
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore' })
  const help = () => console.log('Откройте адрес вручную — ' + url)
  child.once('error', help)
  child.once('exit', (code) => {
    if (code) help()
  })
  child.unref()
}
async function launch() {
  console.log(
    'Node.js ' +
      process.version +
      ' · ' +
      process.platform +
      ' ' +
      process.arch,
  )
  const env = {
    ...(existsSync('.env') ? parseEnv(read('.env')) : {}),
    ...process.env,
  }
  const port = Number(env.PORT || 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('Укажите PORT от 1 до 65535.')
  const url = new URL(env.APP_URL || 'http://localhost:' + port)
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.protocol !== 'http:' ||
    Number(url.port || 80) !== port ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    env.ATLAS_CONTAINER ||
    env.RAILWAY_ENVIRONMENT_ID ||
    env.RAILWAY_PUBLIC_DOMAIN
  )
    throw Error(
      'Запуск с рабочего стола рассчитан на локальный HTTP. Проверьте APP_URL и PORT в .env. Для хостинга используйте npm start.',
    )
  if (env.IMPORT_SQLITE === '1')
    throw Error(
      'Импорт данных запускается отдельно через npm start. См. README.md.',
    )
  const host = url.hostname === '[::1]' ? '::1' : '127.0.0.1'
  const check = createServer().listen(port, host)
  await once(check, 'listening')
  await new Promise((done) => check.close(done))
  console.log('[2/4] Проверка зависимостей сервера и интерфейса…')
  const cached = installed()
  if (!cached) install()
  else console.log('Зависимости готовы.')
  console.log('[3/4] Проверка 3D-моделей и сборка интерфейса…')
  if (!npm('run', 'build')) {
    if (!cached) throw Error('Сборка не завершена. Проверьте вывод выше.')
    console.log('Повторная проверка после переустановки пакетов…')
    install()
    if (!npm('run', 'build'))
      throw Error('Сборка не завершена. Проверьте вывод выше.')
  }
  console.log('[4/4] Запуск сервера и проверка базы данных…')
  if (existsSync('.env')) process.loadEnvFile('.env')
  const { server } = await import('../server.js')
  if (!server.listening) await once(server, 'listening')
  const probe = new URL('/health', url)
  probe.hostname = host === '::1' ? '[::1]' : host
  const response = await fetch(probe, {
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
  })
  if (!response.ok || !(await response.json()).ok)
    throw Error(
      'Сервер запущен, но база недоступна. Проверьте настройки подключения.',
    )
  console.log(
    'Готово. Оставьте окно открытым. Для остановки нажмите Ctrl+C.\n' +
      url.origin,
  )
  open(url.origin)
}
launch().catch((error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? 'Порт занят. Остановите предыдущий экземпляр или измените PORT и APP_URL в .env. См. README.md.'
      : error.code === 'ERR_INVALID_URL'
        ? 'Проверьте APP_URL в .env.'
        : error.message,
  )
  process.exit(1)
})
