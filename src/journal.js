import { unpack, pack, moveForm, movementText, comparison } from './moveLog.js'
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MapPin,
  NotebookPen,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide'
import { escape as esc } from './account'
import { regions } from './regions'
import { offlineJournal } from './offline-journal'
import { entry, kinds, pageSize } from '../backend/observations.js'
import './journal.css'

const $ = (id) => document.getElementById(id)
const clock = () => {
  const now = new Date()
  return new Date(now.valueOf() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
}
const pair = (key) => /_([lr])$/.exec(key)?.[1] || ''
const options = (map, selected) =>
  Object.entries(map)
    .map(
      ([value, text]) =>
        '<option value="' +
        esc(value) +
        '"' +
        (value === selected ? ' selected' : '') +
        '>' +
        esc(text) +
        '</option>',
    )
    .join('')

export function journal({
  t,
  icon,
  cabinet,
  art,
  recordMap,
  name,
  settings,
  showOnMap,
}) {
  const box = $('journal')
  const loc = () => t('ru-UA', 'uk-UA')
  const kindNames = () =>
    Object.fromEntries(
      kinds.map((k, i) => [
        k,
        [
          t('Боль', 'Біль'),
          t('Ноющая боль', 'Ниючий біль'),
          t('Резкая боль', 'Різкий біль'),
          t('Тянущая боль', 'Тягнучий біль'),
          t('Пульсация', 'Пульсація'),
          t('Жжение', 'Печіння'),
          t('Покалывание', 'Поколювання'),
          t('Онемение', 'Оніміння'),
          t('Скованность', 'Скутість'),
          t('Другое', 'Інше'),
        ][i],
      ]),
    )
  const sides = () => ({
    '': t('Не указана', 'Не вказано'),
    l: t('Слева', 'Ліворуч'),
    r: t('Справа', 'Праворуч'),
    center: t('По центру', 'По центру'),
    both: t('С обеих сторон', 'З обох боків'),
  })
  const contains = (model, key) => recordMap(model).has(key)
  const action = (op, text, glyph, cls = '', id = '') =>
    '<button type="button" data-j="' +
    op +
    '" data-row="' +
    id +
    '" class="' +
    cls +
    '">' +
    (glyph ? icon(glyph, 16) : '') +
    text +
    '</button>'
  const mini = (op, text, glyph, id = '') =>
    '<button type="button" class="mini" title="' +
    esc(text) +
    '" aria-label="' +
    esc(text) +
    '" data-j="' +
    op +
    '" data-row="' +
    id +
    '">' +
    icon(glyph, 17) +
    '</button>'
  let mode,
    current,
    records = [],
    filter,
    busy = false,
    version = 0
  const request = (op, data) =>
    mode === 'file'
      ? offlineJournal(op, data)
      : cabinet.journalRequest(op, data)
  const privacy = () =>
    mode === 'file'
      ? t(
          'Без регистрации. Записи хранятся в браузере для этого файла. При очистке данных или переносе файла доступ можно потерять.',
          'Без реєстрації. Записи зберігаються у браузері для цього файлу. Після очищення даних або перенесення файлу доступ можна втратити.',
        )
      : mode === 'device'
        ? t(
            'Без регистрации. Журнал доступен всем, кто пользуется этим профилем браузера. Очистка cookie лишит вас доступа к записям.',
            'Без реєстрації. Журнал доступний усім, хто користується цим профілем браузера. Після очищення cookie ви втратите доступ до записів.',
          )
        : t(
            'Наблюдение и заметка сохранятся в вашем профиле на сервере. Не указывайте лишние личные данные.',
            'Спостереження та нотатка збережуться у вашому профілі на сервері. Не вказуйте зайві особисті дані.',
          )
  function shell(title, subtitle, content) {
    version++
    box.innerHTML =
      '<div class="jHeader"><div><h2 id="journalTitle">' +
      title +
      '</h2><small>' +
      subtitle +
      '</small></div>' +
      mini('close', t('Закрыть', 'Закрити'), X) +
      '</div><p role="alert" id="jError" hidden></p>' +
      content
    if (!box.open) box.showModal()
    box.scrollTop = 0
    $('journalTitle').setAttribute('tabindex', '-1')
    $('journalTitle').focus({ preventScroll: true })
  }
  function error(err) {
    const msg = $('jError')
    if (!msg) return
    msg.hidden = false
    msg.textContent =
      {
        expired: t(
          'Сеанс завершён. Обновите страницу и войдите снова.',
          'Сеанс завершено. Оновіть сторінку й увійдіть знову.',
        ),
        changed: t(
          'Профиль изменился. Обновите страницу.',
          'Профіль змінився. Оновіть сторінку.',
        ),
        deviceChanged: t(
          'Браузер не передал cookie журнала. Разрешите cookie для этого адреса и обновите страницу.',
          'Браузер не передав cookie журналу. Дозвольте cookie для цієї адреси та оновіть сторінку.',
        ),
        invalidEntry: t(
          'Проверьте область, дату, время и длину заметки.',
          'Перевірте ділянку, дату, час і довжину нотатки.',
        ),
        outdated: t(
          'Эта запись уже изменена или удалена. Откройте журнал заново.',
          'Цей запис уже змінено або видалено. Відкрийте журнал знову.',
        ),
      }[err.message] ||
      (mode === 'file'
        ? t(
            'Хранилище браузера недоступно или заполнено. Проверьте разрешения для локального файла.',
            'Сховище браузера недоступне або заповнене. Перевірте дозволи для локального файлу.',
          )
        : t(
            'Не удалось связаться с журналом. Повторите попытку.',
            'Не вдалося зв’язатися з журналом. Повторіть спробу.',
          ))
    box.scrollTop = 0
  }
  function choices(model, selected) {
    const all = model
      ? recordMap(model)
      : new Map([...recordMap('male'), ...recordMap('female')])
    const groups = regions.map(() => [])
    for (const item of all.values()) groups[item.region].push(item)
    return groups
      .map(
        (items, i) =>
          '<optgroup label="' +
          esc(regions[i][settings().lang]) +
          '">' +
          options(
            Object.fromEntries(
              items
                .sort((a, b) => name(a).localeCompare(name(b), loc()))
                .map((item) => [item.key, name(item)]),
            ),
            selected,
          ) +
          '</optgroup>',
      )
      .join('')
  }
  function updateLocation(side = '') {
    const key = $('jKey').value,
      item = recordMap(current.model).get(key)
    $('jPicture').innerHTML = art(item.region)
    $('jLocation').textContent = name(item)
    $('jSideBox').hidden = !!pair(key)
    $('jSide').value = pair(key) || side
  }
  const modelName = (model) =>
    model === 'male' ? t('Мужчина', 'Чоловік') : t('Женщина', 'Жінка')
  function form(row = null) {
    const { model, key } = settings()
    current = row || {
      model,
      key,
      occurred: clock(),
      kind: 'pain',
      note: '',
      intensity: null,
      side: pair(key),
    }
    const [day, time] = current.occurred.split('T')
    shell(
      row
        ? t('Изменить наблюдение', 'Змінити спостереження')
        : t('Новое наблюдение', 'Нове спостереження'),
      modelName(current.model) +
        ' · ' +
        t('Место можно изменить', 'Місце можна змінити'),
      '<form id="observationForm" autocomplete="off">' +
        '<label class="jPlace"><span id="jPicture"></span><span><small>' +
        t('Где болело', 'Де боліло') +
        '</small><strong id="jLocation"></strong></span>' +
        icon(ChevronDown, 18) +
        '<select id="jKey" aria-label="' +
        t('Где болело', 'Де боліло') +
        '">' +
        choices(current.model, current.key) +
        '</select></label>' +
        '<div class="jPair"><label>' +
        t('Дата', 'Дата') +
        '<input id="jDay" type="date" required value="' +
        day +
        '"></label><label>' +
        t('Время', 'Час') +
        '<input id="jTime" type="time" required value="' +
        time +
        '"></label></div>' +
        '<div class="jPair"><label>' +
        t('Ощущение', 'Відчуття') +
        '<select id="jKind">' +
        options(kindNames(), current.kind) +
        '</select></label>' +
        '<label id="jSideBox">' +
        t('Сторона', 'Сторона') +
        '<select id="jSide">' +
        options(sides(), current.side) +
        '</select></label></div>' +
        '<div role="group" aria-labelledby="jIntensity"><div class="jSplit"><b id="jIntensity">' +
        t('Сила ощущения', 'Сила відчуття') +
        '</b><output id="jValue"></output></div>' +
        '<div class="jScale">' +
        Array.from(
          { length: 11 },
          (_, i) =>
            '<button type="button" data-j="score" data-score="' +
            i +
            '" aria-pressed="false">' +
            i +
            '</button>',
        ).join('') +
        '</div>' +
        '<div class="jSplit jLimits"><span>' +
        t('Нет боли', 'Немає болю') +
        '</span><span>' +
        t('Максимальная', 'Максимальна') +
        '</span></div></div>' +
        moveForm(unpack(current.note), t) +
        '<label><span class="jSplit">' +
        t('Заметка · по желанию', 'Нотатка · за бажанням') +
        '<small id="jCount"></small></span>' +
        '<textarea id="jNote" rows="3" maxlength="1000" placeholder="' +
        t(
          'Когда началось, что усилило или облегчило боль…',
          'Коли почалося, що посилило чи полегшило біль…',
        ) +
        '">' +
        esc(unpack(current.note).text) +
        '</textarea></label>' +
        '<p class="jPrivacy">' +
        privacy() +
        '</p>' +
        '<div class="jButtons">' +
        action('list', t('В журнал', 'До журналу'), ChevronLeft) +
        '<button type="submit" class="jPrimary">' +
        icon(Check, 17) +
        t('Сохранить', 'Зберегти') +
        '</button></div></form>',
    )
    updateLocation(current.side)
    setScore(current.intensity)
    const count = () =>
      ($('jCount').textContent = $('jNote').value.length + ' / 1000')
    $('jNote').oninput = count
    $('jKey').onchange = () => updateLocation()
    count()
  }
  function setScore(value) {
    $('jValue').value =
      value === null ? t('Не указана', 'Не вказано') : value + ' / 10'
    box
      .querySelectorAll('[data-score]')
      .forEach((b) =>
        b.setAttribute('aria-pressed', String(+b.dataset.score === value)),
      )
  }
  function locationName(row) {
    const item = recordMap(row.model).get(row.key)
    return (
      name(item) +
      (!pair(row.key) && row.side
        ? ' · ' + sides()[row.side].toLocaleLowerCase(loc())
        : '')
    )
  }
  function line(row) {
    const date = new Date(row.occurred + ':00Z').toLocaleDateString(loc(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    })
    return (
      '<div class="jRecord"><div class="jSplit"><time>' +
      esc(date) +
      ' · ' +
      row.occurred.slice(11) +
      '</time>' +
      '<small>' +
      modelName(row.model) +
      '</small></div>' +
      '<div class="jSplit"><strong>' +
      esc(locationName(row)) +
      '</strong>' +
      (row.intensity == null
        ? ''
        : '<b class="jBadge">' + row.intensity + ' / 10</b>') +
      '</div><span class="jKindText">' +
      kindNames()[row.kind] +
      '</span>' +
      movementText(unpack(row.note), t) +
      (unpack(row.note).text
        ? '<p class="jNoteText">' + esc(unpack(row.note).text) + '</p>'
        : '') +
      '<div class="jRowTools">' +
      action('map', t('На карте', 'На мапі'), MapPin, '', row.id) +
      mini('edit', t('Изменить', 'Змінити'), Pencil, row.id) +
      mini('remove', t('Удалить', 'Видалити'), Trash2, row.id) +
      '</div></div>'
    )
  }
  function filterUI() {
    return (
      '<div class="jPair jFilters"><label>' +
      t('Место', 'Місце') +
      '<select id="jFilter"><option value="">' +
      t('Все области', 'Усі ділянки') +
      '</option>' +
      choices(null, filter.key) +
      '</select></label>' +
      '<label>' +
      t('Дата', 'Дата') +
      '<input type="date" id="jFilterDay" value="' +
      filter.day +
      '"></label></div>' +
      '<div class="jSplit jQuick">' +
      action('here', t('Выбранная область', 'Вибрана ділянка'), MapPin) +
      action('today', t('Сегодня', 'Сьогодні'), CalendarDays) +
      action('reset', t('Сбросить', 'Скинути'), null) +
      '</div>'
    )
  }
  async function list(message = '') {
    const seq = ++version
    const container = $('jRecords')
    container.setAttribute('aria-busy', 'true')
    $('jError').hidden = true
    try {
      const result = await request('list', filter)
      if (seq !== version || !box.open) return
      if (!result.rows.length && filter.offset > 0) {
        filter.offset = Math.max(0, filter.offset - pageSize)
        return list(message)
      }
      records = result.rows
      $('jTotal').textContent = t('Записей', 'Записів') + ' · ' + result.total
      const active = filter.day || filter.key
      const empty = active
        ? t('По этим фильтрам записей нет.', 'За цими фільтрами записів немає.')
        : t(
            'Пока нет наблюдений. Выберите область на карте и нажмите «Записать наблюдение».',
            'Спостережень ще немає. Виберіть ділянку на мапі та натисніть «Записати спостереження».',
          )
      container.innerHTML =
        (message
          ? '<p role="status" class="jNotice">' +
            icon(Check, 16) +
            message +
            '</p>'
          : '') +
        comparison(
          records,
          t,
          (a) =>
            esc(name(recordMap(a.model).get(a.key)).split(' · ')[0]) +
            ' · ' +
            modelName(a.model),
        ) +
        (records.length
          ? records.map(line).join('')
          : '<div class="jEmpty">' +
            icon(NotebookPen, 29) +
            '<p>' +
            empty +
            '</p></div>') +
        (result.total > pageSize
          ? '<div class="jButtons">' +
            (filter.offset
              ? mini('prev', t('Назад', 'Назад'), ChevronLeft)
              : '') +
            '<small>' +
            (filter.offset + 1) +
            '–' +
            (filter.offset + records.length) +
            ' / ' +
            result.total +
            '</small>' +
            (filter.offset + records.length < result.total
              ? mini('next', t('Далее', 'Далі'), ChevronRight)
              : '') +
            '</div>'
          : '')
    } catch (err) {
      if (seq === version) {
        container.replaceChildren()
        error(err)
      }
    } finally {
      if (seq === version) container.removeAttribute('aria-busy')
    }
  }
  function history(message = '') {
    shell(
      t('Наблюдения', 'Спостереження'),
      mode === 'profile'
        ? t('Личный журнал', 'Особистий журнал')
        : t(
            'Локальный журнал · без регистрации',
            'Локальний журнал · без реєстрації',
          ),
      '<div class="jBar"><b id="jTotal"></b>' +
        action('new', t('Добавить', 'Додати'), Plus, 'jPrimary') +
        '</div>' +
        filterUI() +
        '<div id="jRecords" aria-live="polite"></div>',
    )
    $('jFilter').onchange = () => filterBy($('jFilter').value, filter.day)
    $('jFilterDay').onchange = () => filterBy(filter.key, $('jFilterDay').value)
    return list(message)
  }
  function filterBy(key = '', day = '') {
    filter = { key, day, offset: 0 }
    $('jFilter').value = key
    $('jFilterDay').value = day
    list()
  }
  async function change(op, data) {
    if (busy) return
    busy = true
    const seq = version
    box.setAttribute('aria-busy', 'true')
    try {
      await request(op, data)
      if (!box.open || version !== seq) return
      if (op !== 'remove') filter = { key: '', day: '', offset: 0 }
      history(
        op === 'remove'
          ? t('Запись удалена', 'Запис видалено')
          : t('Наблюдение сохранено', 'Спостереження збережено'),
      )
    } catch (err) {
      if (seq === version) error(err)
    } finally {
      busy = false
      box.removeAttribute('aria-busy')
    }
  }
  box.onsubmit = (e) => {
    e.preventDefault()
    const key = $('jKey').value
    if (
      +$('moveTask').value === 0 &&
      (+$('moveL').value || +$('moveR').value)
    ) {
      $('moveTask').closest('details').open = true
      $('moveTask').focus()
      $('jError').hidden = false
      $('jError').textContent = t(
        'Выберите действие для сравнения.',
        'Виберіть дію для порівняння.',
      )
      return
    }
    if (+$('moveTask').value && $('jNote').value.trim().length > 985) {
      $('jError').hidden = false
      $('jError').textContent = t(
        'Для записи движения сократите заметку до 985 символов.',
        'Для запису руху скоротіть нотатку до 985 символів.',
      )
      return
    }
    const score = box.querySelector('[data-score][aria-pressed=true]')
    const item = entry(
      {
        key,
        model: current.model,
        occurred: $('jDay').value + 'T' + $('jTime').value,
        kind: $('jKind').value,
        intensity: score ? +score.dataset.score : null,
        side: pair(key) || $('jSide').value,
        note: pack(
          $('jNote').value,
          +$('moveTask').value,
          +$('moveL').value,
          +$('moveR').value,
        ),
      },
      contains,
    )
    if (!item) return error(new Error('invalidEntry'))
    if (current.id)
      return change('edit', {
        ...item,
        id: current.id,
        revision: current.revision,
      })
    return change('create', item)
  }
  box.onclick = (e) => {
    const button = e.target.closest('[data-j]')
    if (!button || busy) return
    const { j, row, score } = button.dataset
    if (j === 'close') return box.close()
    if (j === 'score')
      return setScore(
        button.getAttribute('aria-pressed') === 'true' ? null : +score,
      )
    if (j === 'list') return history()
    if (j === 'new') return form()
    if (j === 'today') return filterBy(filter.key, clock().slice(0, 10))
    if (j === 'reset') return filterBy()
    if (j === 'here') return filterBy(settings().key, filter.day)
    if (j === 'next' || j === 'prev') {
      filter.offset += j === 'next' ? pageSize : -pageSize
      box.scrollTop = 0
      return list()
    }
    const target = records.find((item) => item.id === +row)
    if (!target) return
    if (j === 'map') {
      box.close()
      return showOnMap(target.key, target.model)
    }
    if (j === 'edit') return form(target)
    if (j === 'remove')
      return shell(
        t('Удалить наблюдение?', 'Видалити спостереження?'),
        esc(locationName(target)),
        '<p>' +
          target.occurred.replace('T', ' · ') +
          '</p><p>' +
          t(
            'Запись и заметка будут удалены. Восстановить их из журнала нельзя.',
            'Запис і нотатку буде видалено. Відновити їх із журналу неможливо.',
          ) +
          '</p><div class="jButtons">' +
          action('list', t('Отмена', 'Скасувати'), null) +
          action(
            'confirm',
            t('Удалить', 'Видалити'),
            Trash2,
            'jDelete',
            target.id,
          ) +
          '</div>',
      )
    if (j === 'confirm')
      return change('remove', { id: target.id, revision: target.revision })
  }
  box.onclose = () => {
    if (box.open) return
    version++
    records = []
    current = null
    box.replaceChildren()
  }
  return {
    open(action) {
      mode = cabinet.journalMode()
      if (mode === 'register' || mode === 'unavailable') {
        const { key, model } = settings()
        return cabinet.open({ action, key, model })
      }
      filter = { key: '', day: '', offset: 0 }
      return action === 'add' ? form() : history()
    },
  }
}
