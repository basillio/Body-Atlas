const $ = (id) => document.getElementById(id)
export const escape = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  )
const android = location.hostname === 'appassets.androidplatform.net'
const offline = android || location.protocol === 'file:'
const messages = {
  server: [
    'Нет связи с сервером. Повторите позже.',
    'Немає зв’язку із сервером. Спробуйте пізніше.',
  ],
  invalidLogin: ['Проверьте логин и пароль.', 'Перевірте логін та пароль.'],
  invalid: [
    'Проверьте длину пароля и символы в логине.',
    'Перевірте довжину пароля й символи в логіні.',
  ],
  profile: ['Укажите имя для профиля.', 'Вкажіть ім’я для профілю.'],
  taken: ['Этот логин уже занят.', 'Цей логін уже зайнято.'],
  later: [
    'Много запросов. Повторите через минуту.',
    'Забагато запитів. Спробуйте за хвилину.',
  ],
  expired: [
    'Время входа истекло. Войдите снова.',
    'Час входу минув. Увійдіть знову.',
  ],
  cancel: ['Вход через Google отменён.', 'Вхід через Google скасовано.'],
  failed: [
    'Вход через Google не завершён. Проверьте настройки OAuth.',
    'Вхід через Google не завершено. Перевірте налаштування OAuth.',
  ],
  origin: [
    'Откройте адрес, указанный при запуске сервера.',
    'Відкрийте адресу, вказану під час запуску сервера.',
  ],
  changed: [
    'Сеанс изменился. Обновите страницу.',
    'Сеанс змінився. Оновіть сторінку.',
  ],
  saved: ['Настройки сохранены.', 'Налаштування збережено.'],
  localStorage: [
    'Браузер не разрешил сохранить закладку.',
    'Браузер не дозволив зберегти закладку.',
  ],
}
function guestStars() {
  try {
    const a = JSON.parse(localStorage.atlasStars || '[]')
    return Array.isArray(a) ? a : []
  } catch {
    return []
  }
}
export function account({
  t,
  settings,
  apply,
  favorites,
  openStructure,
  label,
  avatar,
  openJournal,
}) {
  const box = $('accountDialog'),
    body = $('accountBody')
  let user = null,
    local = false,
    google = false,
    offlineServer = offline,
    busy = false,
    view = 'login',
    guard = '',
    localJournal = false,
    journalView = '',
    pendingJournal = null
  let timer
  const message = (code) => t(...(messages[code] || messages.server))
  function tell(code) {
    const status = $('accountStatus')
    if (box.open && status) {
      status.textContent = message(code)
      status.className = code === 'saved' ? 'success' : 'error'
    } else {
      $('feedback').textContent = message(code)
      $('feedback').hidden = false
      clearTimeout(timer)
      timer = setTimeout(() => {
        $('feedback').hidden = true
      }, 4500)
    }
  }
  async function request(endpoint, payload) {
    const response = await fetch(
      '/api/' + endpoint,
      payload === undefined
        ? { cache: 'no-store' }
        : {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Atlas': '1',
              'X-Atlas-View': guard,
            },
            body: JSON.stringify(payload),
          },
    )
    const result = await response.json()
    if (!response.ok) throw new Error(result.error)
    return result
  }
  function header() {
    const text = user ? user.name : t('Войти', 'Увійти')
    const el = $('profileButton')
    el.title = user
      ? t('Личный кабинет', 'Особистий кабінет')
      : t('Вход и регистрация', 'Вхід і реєстрація')
    el.setAttribute('aria-label', el.title)
    el.classList.toggle('signed', !!user)
    el.innerHTML = avatar + '<span>' + escape(text) + '</span>'
  }
  function update(data, changeSettings = false) {
    user = data
    favorites(new Set(user ? user.favorites : guestStars()))
    if (user && changeSettings) apply(user)
    header()
  }
  async function refresh(changeSettings = false) {
    if (offline) return
    const state = await request('me')
    google = state.google
    local = state.local
    localJournal = state.localJournal
    journalView = state.journalView
    guard = state.guard || ''
    offlineServer = false
    update(state.user, changeSettings)
  }
  async function run(fn) {
    if (busy) return
    busy = true
    body.setAttribute('aria-busy', 'true')
    try {
      await fn()
    } catch (err) {
      if (['expired', 'changed'].includes(err.message)) {
        update(null)
        if (box.open) paint('login')
      }
      tell(err.message)
    } finally {
      busy = false
      body.removeAttribute('aria-busy')
    }
  }
  const button = (op, title, kind = '') =>
    '<button type="button" class="' +
    kind +
    '" data-op="' +
    op +
    '">' +
    title +
    '</button>'
  function signIn() {
    const registering = view === 'register'
    const hint =
      '<p class="minor">' +
      t(
        'Для первого входа через Google профиль создаётся автоматически.',
        'Під час першого входу через Google профіль створюється автоматично.',
      ) +
      '</p>'
    return (
      (pendingJournal
        ? '<p class="registrationNote">' +
          t(
            'Чтобы вести личные наблюдения на сайте, войдите или зарегистрируйтесь через Google. После входа журнал откроется автоматически.',
            'Щоб вести особисті спостереження на сайті, увійдіть або зареєструйтеся через Google. Після входу журнал відкриється автоматично.',
          ) +
          '</p>'
        : '') +
      (google
        ? button(
            'google',
            '<span class="gmark">G</span>' +
              t('Войти через Google', 'Увійти через Google'),
            'google',
          ) + hint
        : '<div class="disabledGoogle"><b>Google</b><p>' +
          t(
            'Вход через Google пока не настроен на этом сервере.',
            'Вхід через Google ще не налаштовано на цьому сервері.',
          ) +
          '</p></div>') +
      (localJournal
        ? '<p class="minor">' +
          t(
            'Журнал на этом компьютере доступен без регистрации. После входа откроется отдельный журнал профиля.',
            'Журнал на цьому комп’ютері доступний без реєстрації. Після входу відкриється окремий журнал профілю.',
          ) +
          '</p>'
        : '') +
      (local
        ? '<section class="localAccount"><h3>' +
          t('На этом компьютере', 'На цьому комп’ютері') +
          '</h3><div class="seg">' +
          button('login', t('Вход', 'Вхід'), !registering ? 'on' : '') +
          button(
            'register',
            t('Регистрация', 'Реєстрація'),
            registering ? 'on' : '',
          ) +
          '</div><form id="localForm"><label>' +
          t('Логин', 'Логін') +
          '<input name="login" required autocomplete="username" minlength="3" maxlength="32" autocapitalize="none" spellcheck="false" placeholder="' +
          t('Ваш логин', 'Ваш логін') +
          '"></label>' +
          '<label>' +
          t('Пароль', 'Пароль') +
          '<input name="password" required type="password" autocomplete="' +
          (registering ? 'new' : 'current') +
          '-password" minlength="12" maxlength="128" placeholder="' +
          t('Минимум 12 символов', 'Щонайменше 12 символів') +
          '"></label>' +
          (registering
            ? '<p class="minor">' +
              t(
                'Логин от 3 до 32 символов. Подойдут буквы, цифры, точка, дефис и подчёркивание. Сохраните пароль в менеджере паролей.',
                'Логін від 3 до 32 символів. Підійдуть літери, цифри, крапка, дефіс та підкреслення. Збережіть пароль у менеджері паролів.',
              ) +
              '</p>'
            : '') +
          '<button class="primary">' +
          (registering
            ? t('Создать профиль', 'Створити профіль')
            : t('Войти', 'Увійти')) +
          '</button></form></section>'
        : '') +
      '<p class="minor">' +
      t(
        'Закладки гостя остаются в браузере. Избранное и наблюдения профиля хранятся на сервере и могут содержать сведения о здоровье.',
        'Гостьові закладки залишаються в браузері. Обране та спостереження профілю зберігаються на сервері й можуть містити відомості про здоров’я.',
      ) +
      '</p>'
    )
  }
  function profile() {
    const selected = (value, test) => (value === test ? ' selected' : '')
    const saved = user.favorites
      .map((k) => {
        const txt = label(k)
        return (
          '<div class="bookmark"><button data-open-key="' +
          escape(k) +
          '">' +
          escape(txt) +
          '</button><button data-remove-key="' +
          escape(k) +
          '" aria-label="' +
          t('Удалить из избранного', 'Видалити з обраного') +
          ' · ' +
          escape(txt) +
          '">×</button></div>'
        )
      })
      .join('')
    return (
      '<div class="who"><div class="portraitIcon">' +
      escape(Array.from(user.name)[0].toUpperCase()) +
      '</div><div><strong>' +
      escape(user.name) +
      '</strong><small>' +
      (user.provider === 'google'
        ? 'Google'
        : t('Локальный профиль', 'Локальний профіль')) +
      ' · ' +
      new Date(user.created).toLocaleDateString(t('ru-UA', 'uk-UA')) +
      '</small></div>' +
      button('logout', t('Выйти', 'Вийти')) +
      '</div>' +
      button(
        'journal',
        t('Мои наблюдения', 'Мої спостереження'),
        'profileJournal',
      ) +
      '<form id="preferences"><label>' +
      t('Отображаемое имя', 'Ім’я у профілі') +
      '<input name="name" maxlength="48" required value="' +
      escape(user.name) +
      '"></label>' +
      '<div class="prefgrid"><label>' +
      t('Язык при входе', 'Мова під час входу') +
      '<select name="lang"><option value="0"' +
      selected(user.lang, 0) +
      '>Русский</option><option value="1"' +
      selected(user.lang, 1) +
      '>Українська</option></select></label>' +
      '<label>' +
      t('Модель при входе', 'Модель під час входу') +
      '<select name="model"><option value="male"' +
      selected(user.model, 'male') +
      '>' +
      t('Мужчина', 'Чоловік') +
      '</option><option value="female"' +
      selected(user.model, 'female') +
      '>' +
      t('Женщина', 'Жінка') +
      '</option></select></label></div>' +
      '<button class="primary">' +
      t('Сохранить настройки', 'Зберегти налаштування') +
      '</button></form>' +
      '<section class="saved"><h3>' +
      t('Избранное', 'Обране') +
      ' · ' +
      user.favorites.length +
      '</h3>' +
      (saved ||
        '<p>' +
          t(
            'Нажмите звезду рядом с названием структуры, чтобы добавить её сюда.',
            'Натисніть зірочку біля назви структури, щоб додати її сюди.',
          ) +
          '</p>') +
      '</section>' +
      button('confirm', t('Удалить профиль', 'Видалити профіль'), 'danger')
    )
  }
  function paint(next = 'login') {
    view = next
    const fileMessage = android
      ? t(
          'Наблюдения и избранное хранятся только в этом приложении. При удалении приложения данные будут удалены. Синхронизация с сайтом отключена.',
          'Спостереження та обране зберігаються лише в цьому застосунку. Після видалення застосунку дані буде видалено. Синхронізацію із сайтом вимкнено.',
        )
      : t(
          'В отдельном HTML доступны атлас, наблюдения и закладки браузера без регистрации. Для кабинета распакуйте ZIP и запустите start.cmd в Windows или bash start.sh в Ubuntu. Откройте http://localhost:3000.',
          'В окремому HTML доступні атлас, спостереження та закладки браузера без реєстрації. Для кабінету розпакуйте ZIP і запустіть start.cmd у Windows або bash start.sh в Ubuntu. Відкрийте http://localhost:3000.',
        )
    $('accountTitle').textContent = user
      ? t('Личный кабинет', 'Особистий кабінет')
      : t('Вход и регистрация', 'Вхід і реєстрація')
    body.innerHTML =
      '<div id="accountStatus" role="status"></div>' +
      (offlineServer
        ? '<p>' +
          (offline ? fileMessage : message('server')) +
          '</p>' +
          (!offline ? button('retry', t('Повторить', 'Повторити')) : '')
        : !user
          ? signIn()
          : view === 'confirm'
            ? '<p>' +
              t(
                'Удалить профиль, все его наблюдения, заметки и закладки с сервера? Это действие нельзя отменить. Сам аккаунт Google сохранится.',
                'Видалити профіль, усі його спостереження, нотатки й закладки із сервера? Цю дію не можна скасувати. Сам обліковий запис Google залишиться.',
              ) +
              '</p><div class="actions">' +
              button('cancel', t('Отмена', 'Скасувати')) +
              button(
                'delete',
                t('Удалить навсегда', 'Видалити назавжди'),
                'danger',
              ) +
              '</div>'
            : profile())
    $('accountClose').setAttribute('aria-label', t('Закрыть', 'Закрити'))
  }
  function open(intent = null) {
    pendingJournal = intent
    paint()
    box.showModal()
  }
  $('profileButton').onclick = () => open()
  $('accountClose').onclick = () => box.close()
  box.onclose = () => body.replaceChildren()
  function saveFavorite(key, add) {
    if (!user) {
      const stars = new Set(guestStars())
      if (add) stars.add(key)
      else stars.delete(key)
      try {
        localStorage.atlasStars = JSON.stringify([...stars])
      } catch {
        tell('localStorage')
      }
      favorites(stars)
      return
    }
    return run(async () => {
      update(await request('favorites', { key, add }))
      if (box.open) paint()
    })
  }
  body.addEventListener('submit', (e) => {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    const localForm = e.target.id === 'localForm'
    run(async () => {
      if (localForm) {
        await request('local/' + view, { ...settings(), ...data })
        await refresh(true)
        paint()
      } else {
        data.lang = +data.lang
        update(await request('profile', data), true)
        paint()
        tell('saved')
      }
      box.scrollTop = 0
    })
  })
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b || busy) return
    const { op, openKey, removeKey } = b.dataset
    if (openKey) {
      box.close()
      openStructure(openKey)
      return
    }
    if (removeKey) return saveFavorite(removeKey, false)
    if (!op) return
    if (op === 'journal') {
      box.close()
      return openJournal('list')
    }
    if (op === 'google')
      return run(async () => {
        const { url } = await request('google', settings())
        try {
          if (pendingJournal)
            sessionStorage.setItem(
              'atlasJournalReturn',
              JSON.stringify({ ...pendingJournal, until: Date.now() + 600000 }),
            )
          else sessionStorage.removeItem('atlasJournalReturn')
        } catch {}
        location.assign(url)
      })
    if (op === 'retry')
      return run(async () => {
        await refresh(true)
        paint()
      })
    if (op === 'logout' || op === 'delete')
      return run(async () => {
        await request(op, op === 'delete' ? { confirm: true } : {})
        guard = ''
        update(null)
        box.close()
        await refresh()
      })
    paint(op)
  })
  async function init() {
    header()
    if (offline) return
    try {
      await refresh(true)
    } catch {
      offlineServer = true
    }
    const status = new URLSearchParams(location.search).get('auth')
    if (status) {
      history.replaceState(null, '', location.pathname + location.hash)
      let intent
      try {
        intent = JSON.parse(sessionStorage.getItem('atlasJournalReturn'))
        sessionStorage.removeItem('atlasJournalReturn')
      } catch {}
      if (status === 'ok' && user && intent?.until > Date.now()) return intent
      open()
      if (status !== 'ok') tell(status)
    }
  }
  function journalMode() {
    if (offline) return 'file'
    if (offlineServer) return 'unavailable'
    return user ? 'profile' : localJournal ? 'device' : 'register'
  }
  function journalRequest(action, data) {
    return request('observations/' + action, { ...data, journalView })
  }
  return { header, init, saveFavorite, journalMode, journalRequest, open }
}
