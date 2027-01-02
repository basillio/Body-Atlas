import { journal } from './journal'
import { account } from './account'
import { care } from './care'
import { faceItems, faceZone } from './facial'
import { drawLabels } from './plate'
import { meaning } from './meaning.js'
import '@fontsource-variable/manrope'
import './style.css'
import './phone.css'
import './lab.css'
import { lab, lines, linked, route, exercises, sources } from './lab.js'
let line = 0,
  side = '',
  soloChain = false,
  demo = 0,
  playing = false,
  pace = 1
const activeLab = () => study === 'demo' || study === 'chain'

import { movement, refs } from './movement.js'
import {
  Box,
  NotebookPen,
  NotebookTabs,
  PersonStanding,
  BookOpen,
  Search,
  ChevronDown,
  ChevronRight,
  Heart,
  Star,
  Move3d,
  Brain,
  Focus,
  Layers,
  Rotate3d,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Orbit,
  Maximize,
  Minimize,
  Bone,
  Activity,
  UserRound,
  Expand,
  Lightbulb,
  MessageCircleQuestion,
  ArrowUpRight,
  Eye,
  X,
  Info,
  Flower2,
  MousePointer2,
  Dumbbell,
  Network,
  HeartPulse,
} from 'lucide'
import { structuresFor, ATTRIBUTION } from 'open-anatomy-3d'
import { anatomy } from './structures'
import { regions } from './regions'
import { viewer } from './scene'
const $ = (id) => document.getElementById(id)
const icon = (data, size = 18) =>
  '<svg viewBox="0 0 24 24" width="' +
  size +
  '" height="' +
  size +
  '" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  data[2]
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .filter(([k]) => k !== 'key')
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('') +
  '</svg>'
let lang = 0,
  sex = 'male',
  chosen = 'neck_muscles_r',
  open = 1,
  filter = 'regions',
  mode = '3d',
  study = 'avatar',
  idle = !matchMedia('(prefers-reduced-motion: reduce)').matches,
  sectionOpen = true,
  view = 0,
  isolated = false,
  spinning = false,
  tab = 0,
  back = false,
  scene,
  loading = true,
  failed = false,
  ready = false,
  serial = 0
const enabled = new Set(['muscles', 'skeleton'])
const systems = {
  skin: ['Контур', 'Контур', UserRound, '#edbba4'],
  muscles: ['Мышцы', 'М’язи', Dumbbell, '#ff8278'],
  organs: ['Органы', 'Органи', Heart, '#ff637f'],
  skeleton: ['Скелет', 'Скелет', Bone, '#f1d9ba'],
  joints: ['Суставы', 'Суглоби', Orbit, '#46dfff'],
  vessels: ['Сосуды', 'Судини', Activity, '#ea75c8'],
  nerves: ['Нервы', 'Нерви', Network, '#f8cd5c'],
}
let stars = new Set()
try {
  stars = new Set(JSON.parse(localStorage.atlasStars || '[]'))
} catch {}
const t = (ru, uk) => (lang ? uk : ru)
const sys = (id) => systems[id][lang]
const items = (model = sex) =>
  structuresFor(model)
    .map((x) => ({
      ...x,
      ...anatomy[x.key.replace(/_[lr]$/, '')],
    }))
    .concat(faceItems)
const snapshots = new Map()
function recordMap(model = sex) {
  if (!snapshots.has(model))
    snapshots.set(model, new Map(items(model).map((x) => [x.key, x])))
  return snapshots.get(model)
}
const current = () => items().find((x) => x.key === chosen)
const itemIsJoint = () => current()?.system === 'joints'
function name(item) {
  const side = item.key.endsWith('_l')
    ? t('слева', 'ліворуч')
    : item.key.endsWith('_r')
      ? t('справа', 'праворуч')
      : ''
  return item.title[lang] + (side ? ' · ' + side : '')
}
function btn(action, value, body, on = false, title = '', extra = '') {
  return (
    '<button type="button" data-' +
    action +
    '="' +
    value +
    '" class="' +
    (on ? 'on' : '') +
    '" ' +
    (title ? 'title="' + title + '" aria-label="' + title + '"' : '') +
    ' ' +
    extra +
    '>' +
    body +
    '</button>'
  )
}
function art(i, cls = 'thumb') {
  if (i === 16)
    return '<div class="' + cls + ' skinArt">' + icon(UserRound, 34) + '</div>'
  return (
    '<div class="' +
    cls +
    '" style="background-position:' +
    ((i % 4) * 100) / 3 +
    '% ' +
    (Math.floor(i / 4) * 100) / 3 +
    '%"></div>'
  )
}
function header() {
  $('dock').innerHTML =
    '<button id="phoneSelection" type="button" data-jump="selected"></button>' +
    btn('jump', 'model', icon(Box, 20) + t('Модель', 'Модель')) +
    btn('jump', 'search', icon(Search, 20) + t('Поиск', 'Пошук')) +
    btn('jump', 'details', icon(BookOpen, 20) + t('Карточка', 'Картка')) +
    btn('journal', 'add', icon(NotebookPen, 20) + t('Записать', 'Записати'))
  $('dock').setAttribute('aria-label', t('Быстрый переход', 'Швидкий перехід'))
  cabinet.header()
  document.documentElement.lang = lang ? 'uk' : 'ru'
  document.title = $('brand').innerText = t('Атлас тела', 'Атлас тіла')
  $('tagline').textContent = t(
    'Интерактивная психосоматика',
    'Інтерактивна психосоматика',
  )
  $('modes').innerHTML =
    btn(
      'mode',
      '3d',
      icon(Box) + '3D ' + t('модель', 'модель'),
      mode === '3d',
    ) +
    btn(
      'mode',
      '2d',
      icon(PersonStanding) + '2D ' + t('схема', 'схема'),
      mode === '2d',
    ) +
    btn(
      'journal',
      'list',
      icon(NotebookTabs, 17) +
        '<span>' +
        t('Наблюдения', 'Спостереження') +
        '</span><span class="shortTitle">' +
        t('Журнал', 'Журнал') +
        '</span>',
      false,
      t('Наблюдения', 'Спостереження'),
    ) +
    btn(
      'library',
      1,
      icon(BookOpen) + '<span>' + t('Библиотека', 'Бібліотека') + '</span>',
      false,
      t('Библиотека', 'Бібліотека'),
    )
  $('wideObservation').innerHTML =
    icon(NotebookPen, 16) + t('Записать', 'Записати')
  $('wideObservation').title = name(current())
  $('lang').innerHTML =
    btn('lang', 0, 'RU', !lang) + btn('lang', 1, 'UA', !!lang)
  $('sex').innerHTML =
    btn('sex', 'male', t('Мужчина', 'Чоловік'), sex === 'male') +
    btn('sex', 'female', t('Женщина', 'Жінка'), sex === 'female')
  $('glass').innerHTML = icon(Search)
  $('search').placeholder = t('Поиск по телу', 'Пошук по тілу')
  $('search').setAttribute('aria-label', $('search').placeholder)
  $('credits').textContent = ATTRIBUTION
  $('sources').innerHTML = icon(Info, 15) + t('Об источниках', 'Про джерела')
  $('sources').dataset.library = 1
}
function list(reveal = false) {
  $('filters').innerHTML = [
    ['regions', t('Области', 'Ділянки')],
    ['organs', sys('organs')],
    ['muscles', sys('muscles')],
    ['saved', icon(Star, 16)],
  ]
    .map(([k, l]) =>
      btn(
        'filter',
        k,
        l,
        k === filter,
        k === 'saved' ? t('Избранное', 'Обране') : '',
      ),
    )
    .join('')
  const norm = (s) => s.toLowerCase().replaceAll('ё', 'е').replace(/[’'ʼ]/g, '')
  const query = norm($('search').value.trim()),
    all = items()
  const rows = all.filter(
    (x) =>
      (filter === 'regions' ||
        filter === x.system ||
        (filter === 'saved' && stars.has(x.key))) &&
      norm(
        [
          name(x),
          ...x.title,
          x.key,
          x.label,
          sys(x.system),
          ...regions[x.region].slice(0, 2),
        ].join(' '),
      ).includes(query),
  )
  const box = $('list'),
    old = box.scrollTop
  const row = (x) =>
    btn(
      'pick',
      x.key,
      '<i style="background:' +
        systems[x.system][3] +
        '"></i><span>' +
        name(x) +
        '</span>',
      x.key === chosen,
    )
  box.innerHTML =
    filter === 'regions' && !query
      ? regions
          .map((r, i) => {
            const group = rows.filter((x) => x.region === i)
            return (
              '<section>' +
              btn(
                'area',
                i,
                art(i) +
                  '<b>' +
                  r[lang] +
                  '</b>' +
                  icon(i === open ? ChevronDown : ChevronRight, 16),
                i === open,
              ) +
              (i === open
                ? '<div class="sub">' + group.map(row).join('') + '</div>'
                : '') +
              '</section>'
            )
          })
          .join('')
      : rows.map(row).join('')
  if (!rows.length)
    box.textContent =
      filter === 'saved'
        ? t(
            'Нажмите на звезду в карточке, чтобы сохранить структуру.',
            'Натисніть на зірку в картці, щоб зберегти структуру.',
          )
        : t('Совпадений нет', 'Збігів немає')
  box.scrollTop = old
  const target = box.querySelector('[data-pick].on')
  if (
    reveal &&
    target &&
    (target.offsetTop < box.scrollTop ||
      target.offsetTop + target.offsetHeight > box.scrollTop + box.clientHeight)
  )
    box.scrollTop = target.offsetTop - box.clientHeight * 0.32
  $('count').textContent =
    t('Структуры', 'Структури') + '  ·  ' + rows.length + ' / ' + all.length
}
function toolbar() {
  const viewer = $('stage').parentElement
  viewer.dataset.study = mode === '3d' ? (activeLab() ? 'avatar' : study) : '2d'
  viewer.dataset.lab = mode === '3d' && activeLab() ? study : ''
  $('labBar').hidden = !viewer.dataset.lab
  const opts = (arr, n) =>
    arr
      .map(
        (r, i) =>
          '<option value="' +
          i +
          '" ' +
          (i === n ? 'selected' : '') +
          '>' +
          r[lang] +
          '</option>',
      )
      .join('')
  if (study === 'chain') {
    $('labBar').innerHTML =
      '<select id="chainSelect" aria-label="' +
      t('Цепь', 'Ланцюг') +
      '">' +
      opts(lines, line) +
      '</select>' +
      ['', 'l', 'r']
        .map((s, i) =>
          btn(
            'flank',
            s || 'both',
            [t('Обе', 'Обидва'), t('Лев.', 'Лів.'), t('Прав.', 'Прав.')][i],
            s === side,
          ),
        )
        .join('') +
      btn(
        'routeonly',
        'yes',
        soloChain ? t('Всё тело', 'Усе тіло') : t('Только цепь', 'Лише ланцюг'),
        soloChain,
      )
    $('chainSelect').onchange = (e) => goLine(+e.target.value)
  } else if (study === 'demo') {
    $('labBar').innerHTML =
      '<select id="demoSelect" aria-label="' +
      t('Движение', 'Рух') +
      '">' +
      opts(exercises, demo) +
      '</select>' +
      btn(
        'play',
        'yes',
        playing ? t('Пауза', 'Пауза') : t('Пуск', 'Пуск'),
        playing,
      ) +
      btn('pace', 'yes', pace + '×') +
      btn('rewind', 'yes', '↺', false, t('Сначала', 'Спочатку')) +
      '<small>' +
      exercises[demo][3 + lang] +
      ' ' +
      t('При боли остановитесь.', 'При болю зупиніться.') +
      '</small>'
    $('demoSelect').onchange = (e) => goDemo(+e.target.value)
  }
  $('studies').hidden = mode !== '3d'
  $('studies').innerHTML =
    btn(
      'study',
      'avatar',
      icon(UserRound, 15) + t('Персонаж', 'Персонаж'),
      study === 'avatar',
    ) +
    btn(
      'study',
      'layers',
      icon(Layers, 15) + t('Слои', 'Шари'),
      study === 'layers',
    ) +
    btn(
      'study',
      'portrait',
      icon(Brain, 15) + t('Голова · срез', 'Голова · зріз'),
      study === 'portrait',
    ) +
    btn(
      'study',
      'plate',
      icon(PersonStanding, 16) + t('Подписи', 'Підписи'),
      study === 'plate',
    )
  $('studies').innerHTML += btn(
    'study',
    'chain',
    t('Цепи', 'Ланцюги'),
    study === 'chain',
  )
  $('section').hidden = mode !== '3d' || study !== 'portrait'
  $('section').innerHTML = btn(
    'act',
    'cut',
    icon(Layers, 15) +
      (sectionOpen
        ? t('Закрыть срез', 'Закрити зріз')
        : t('Открыть срез', 'Відкрити зріз')),
    false,
  )
  $('callouts').hidden =
    mode !== '3d' || study !== 'plate' || !ready || isolated
  $('layers').hidden = mode !== '3d' || study !== 'layers'
  $('layers').innerHTML =
    '<div class="layerHead"><b>' +
    t('Слои', 'Шари') +
    '</b>' +
    btn(
      'preset',
      'base',
      icon(RotateCcw, 15),
      false,
      t('Вернуть мышцы и скелет', 'Повернути м’язи й скелет'),
    ) +
    '</div>' +
    Object.entries(systems)
      .map(
        ([id, s]) =>
          '<div class="layer"><button data-solo="' +
          id +
          '" title="' +
          t('Показать только этот слой', 'Показати лише цей шар') +
          '"><span style="color:' +
          s[3] +
          '">' +
          icon(s[2], 17) +
          '</span>' +
          s[lang] +
          '</button>' +
          btn(
            'toggle',
            id,
            '<i></i>',
            enabled.has(id) && !isolated,
            t('Переключить слой ', 'Перемкнути шар ') + s[lang],
            'role="switch" aria-checked="' +
              (enabled.has(id) && !isolated) +
              '"',
          ) +
          '</div>',
      )
      .join('')
  $('views').innerHTML = (
    mode === '3d'
      ? [
          [0, t('Спереди', 'Спереду')],
          [180, t('Сзади', 'Ззаду')],
          [90, t('Слева', 'Ліворуч')],
          [-90, t('Справа', 'Праворуч')],
        ]
      : [
          [0, t('Спереди', 'Спереду')],
          [180, t('Сзади', 'Ззаду')],
        ]
  )
    .map(([v, l]) =>
      btn('view', v, l, mode === '3d' ? v === view : back === (v === 180)),
    )
    .join('')
  $('motion').hidden = study !== 'avatar' || mode !== '3d'
  $('motion').innerHTML = btn(
    'act',
    'idle',
    icon(Activity, 15) +
      (idle ? t('В движении', 'У русі') : t('Пауза', 'Пауза')),
    idle,
    t('Движения в покое', 'Рухи у спокої'),
    'aria-pressed="' + idle + '"',
  )
  $('tools').innerHTML =
    mode === '3d'
      ? btn(
          'act',
          'spin',
          icon(Rotate3d, 21),
          spinning,
          t('Автовращение', 'Автообертання'),
        ) +
        btn('act', 'out', icon(ZoomOut), false, t('Отдалить', 'Віддалити')) +
        btn('act', 'reset', icon(Focus), false, t('Всё тело', 'Усе тіло')) +
        btn('act', 'in', icon(ZoomIn), false, t('Приблизить', 'Наблизити')) +
        btn(
          'act',
          'wide',
          icon(document.body.classList.contains('wide') ? Minimize : Maximize),
          false,
          t('Расширить / свернуть', 'Розгорнути / згорнути'),
        )
      : '<small>' +
        t('Общая схема областей тела', 'Загальна схема ділянок тіла') +
        '</small>'
  $('scene').hidden = mode !== '3d'
  $('ring').hidden =
    mode !== '3d' || !['avatar', 'layers'].includes(study) || isolated
  $('map').hidden = mode === '3d'
  $('label').hidden = $('tip').hidden = true
  const status = $('loading')
  status.hidden = mode === '2d' || (!loading && !failed)
  status.innerHTML = failed
    ? t(
        '3D недоступно. Проверьте WebGL 2 и загрузку файлов.',
        '3D недоступне. Перевірте WebGL 2 та завантаження файлів.',
      ) + btn('retry', 1, t('Повторить', 'Повторити'))
    : t('Загрузка 3D…', 'Завантаження 3D…')
  if (mode === '2d') mapView()
}
const headTitles = () => [
  t('Анатомия и функции', 'Анатомія та функції'),
  t('Возможные физические причины', 'Можливі фізичні причини'),
  t('Психоэмоциональные факторы', 'Психоемоційні чинники'),
  t('Вопросы к себе', 'Запитання до себе'),
  t('Метафора для размышления', 'Метафора для роздумів'),
]
function details() {
  const item = current(),
    r = regions[item.region],
    heads = headTitles()
  const values = [
    item.description[lang],
    r[2 + lang],
    r[4 + lang],
    r[6 + lang] +
      ' ' +
      t(
        'Что помогает и что мешает в повседневной жизни?',
        'Що допомагає і що заважає в повсякденному житті?',
      ),
    r[8 + lang] +
      ' ' +
      t(
        'Это авторский вопрос для саморефлексии. Он не указывает на причину заболевания.',
        'Це авторське запитання для саморефлексії. Воно не вказує на причину хвороби.',
      ),
  ]
  const tabNames = [
    t('Обзор', 'Огляд'),
    t('Причины', 'Причини'),
    t('Психосоматика', 'Психосоматика'),
    t('Вопросы', 'Питання'),
    t('Метафора', 'Метафора'),
    t('Восстановление', 'Відновлення'),
    t('Остеопатия', 'Остеопатія'),
    t('Кинезиология', 'Кінезіологія'),
  ]
  const block = (i) =>
    '<article class="b' +
    i +
    '">' +
    icon([BookOpen, Activity, Brain, MessageCircleQuestion, Flower2][i], 19) +
    '<div><b>' +
    heads[i] +
    '</b><p>' +
    values[i] +
    '</p></div></article>'
  const note =
    t('Контекст для области «', 'Контекст для ділянки «') +
    r[lang] +
    t(
      '». По месту боли нельзя установить её причину.',
      '». За місцем болю не можна встановити його причину.',
    )
  const marker =
    item.key === 'reproductive'
      ? t(
          'В мужской модели эта область обозначена условной меткой.',
          'У чоловічій моделі цю ділянку позначено умовною міткою.',
        )
      : item.system === 'joints'
        ? t(
            'Голубые точки на слое суставов обозначают их центры. Выбранный сустав выделен золотым.',
            'Блакитні точки позначають центри суглобів. Вибраний суглоб виділено золотим.',
          )
        : item.system === 'skin'
          ? t(
              'Нажмите на фигуру в спортивной одежде, чтобы открыть карточку области.',
              'Натисніть на фігуру у спортивному одязі, щоб відкрити картку ділянки.',
            )
          : ''
  const caution = t(
    'При внезапной сильной боли, давлении в груди, выраженной одышке, внезапной слабости с одной стороны или нарушении речи вызовите экстренную помощь.',
    'У разі раптового сильного болю, тиску в грудях, вираженої задишки, раптової слабкості з одного боку чи порушення мовлення викличте екстрену допомогу.',
  )
  $('dock')
    .querySelector('[data-jump=details]')
    .setAttribute('aria-label', t('Карточка', 'Картка') + ' · ' + name(item))
  $('phoneSelection').textContent = name(item) + '  ›'
  $('details').innerHTML =
    '<div class="heading"><div><h1 id="title">' +
    name(item) +
    '</h1><small>' +
    sys(item.system) +
    ' · ' +
    r[lang] +
    '</small></div>' +
    btn(
      'act',
      'star',
      icon(Star),
      stars.has(chosen),
      t('В избранное', 'До обраного'),
    ) +
    '</div>' +
    '<div class="actions">' +
    (item.zone
      ? btn(
          'pick',
          item.key,
          icon(Focus, 16) + t('Показать на лице', 'Показати на обличчі'),
        ) +
        btn(
          'study',
          'plate',
          icon(PersonStanding, 16) + t('Всё тело', 'Усе тіло'),
        )
      : btn('act', 'focus', icon(Focus, 16) + t('Приблизить', 'Наблизити')) +
        btn(
          'act',
          'only',
          icon(isolated ? Layers : Eye, 16) +
            (isolated
              ? t('Вернуть слои', 'Повернути шари')
              : t('Изолировать', 'Ізолювати')),
          isolated,
        )) +
    '</div>' +
    btn(
      'journal',
      'add',
      icon(NotebookPen, 17) +
        t('Записать наблюдение', 'Записати спостереження'),
    ) +
    '<div class="scroll reader">' +
    (item.system === 'muscles' && tab !== 7
      ? '<div class="labQuick">' +
        btn(
          'demo',
          /neck/.test(item.key)
            ? 2
            : /chest/.test(item.key)
              ? 5
              : /deltoid|shoulder|rotator/.test(item.key)
                ? 1
                : /arm/.test(item.key)
                  ? 0
                  : 3,
          t('▷ Примеры', '▷ Приклади'),
        ) +
        btn('tab', 7, t('Карта мышцы', 'Карта м’яза')) +
        (linked(item.key).length
          ? btn('line', linked(item.key)[0], t('Цепи · 3D', 'Ланцюги · 3D'))
          : '') +
        '</div>'
      : '') +
    (tab === 5
      ? '<div class="labQuick">' +
        btn('tab', 7, t('Движения и упражнения · 3D', 'Рухи та вправи · 3D')) +
        '</div>'
      : '') +
    (item.region === 16
      ? ''
      : '<div class="banner">' +
        art(item.region, 'picture') +
        '<span>' +
        r[lang] +
        '</span></div>') +
    '<div class="tabs">' +
    tabNames.map((l, i) => btn('tab', i, l, tab === i)).join('') +
    '</div>' +
    (tab === 7
      ? lab(item, lang, t, { study, line, side, demo }, (k) =>
          name(recordMap().get(k)),
        )
      : '') +
    (tab >= 6
      ? movement(item, lang, tab, r[lang])
      : tab === 5
        ? care(item, lang)
        : '') +
    ([0, 2, 4].includes(tab) ? meaning(item, lang) : '') +
    (tab === 2 ? block(2) : '') +
    (item.zone
      ? '<p class="note">' +
        t(
          'Подсветка показывает примерную область мышцы на поверхности 3D-модели.',
          'Підсвічування показує приблизну ділянку м’яза на поверхні 3D-моделі.',
        ) +
        '</p>'
      : '') +
    (marker ? '<p class="note">' + marker + '</p>' : '') +
    (tab === 0 ? block(0) : '') +
    '<p class="note">' +
    note +
    '</p>' +
    (tab === 0
      ? [1, 2, 3, 4].map(block).join('')
      : tab === 2 || tab >= 5
        ? ''
        : block(tab)) +
    '<p class="warn">' +
    caution +
    '</p>' +
    btn(
      'library',
      1,
      icon(BookOpen, 15) + t('Источники и методика', 'Джерела та методика'),
    ) +
    '</div>'
}
function mapView() {
  const box = $('map')
  box.classList.toggle('reverse', back)
  box.dataset.sex = sex
  const f = sex === 'female'
  const cx = back ? (f ? 243 : 251) : f ? 272 : 263
  const marks = [
    [cx, f ? 147 : 121, 'skull'],
    [cx, f ? 248 : 235, 'neck_muscles_r'],
    [cx, back ? 367 : 393, back ? 'trapezius_r' : 'chest_muscles_r'],
    [cx, 537, back ? 'spine_lumbar' : 'abdominal_muscles'],
    [cx, 687, 'pelvis'],
  ]
  for (const side of [-1, 1]) {
    const suffix = side * (back ? -1 : 1) > 0 ? '_l' : '_r'
    for (const [offset, y, id] of [
      [f ? 136 : 155, 350, 'deltoid'],
      [f ? 147 : 169, 441, 'upper_arm_muscles'],
      [f ? 164 : 184, 521, 'elbow'],
      [f ? 180 : 198, 592, 'forearm_muscles'],
      [f ? 205 : 216, 704, 'wrist'],
      [f ? 205 : 217, 777, 'hand'],
      [f ? 80 : 82, 843, back ? 'hamstrings' : 'quadriceps'],
      [88, 990, 'knee'],
      [107, 1130, back ? 'calf' : 'shin_muscles'],
      [115, 1296, 'ankle'],
      [121, 1392, 'foot'],
    ])
      marks.push([cx + offset * side, y, id + suffix])
  }
  box.innerHTML = marks
    .map(([x, y, id]) =>
      btn(
        'mark',
        id,
        '',
        chosen === id,
        name(items().find((a) => a.key === id)),
        'style="left:' + x / 5.12 + '%;top:' + y / 15.36 + '%"',
      ),
    )
    .join('')
}
function render(reveal = false) {
  header()
  list(reveal)
  toolbar()
  details()
  if (ready)
    scene.show(enabled, chosen, isolated, mode === '3d', study, sectionOpen, {
      keys: study === 'chain' ? route(line, side) : null,
      soloChain,
      demo,
      playing,
      pace,
    })
}
function stop() {
  spinning = false
  scene?.spin(false)
}
function enable(k) {
  if (k === 'skin') enabled.clear()
  else enabled.delete('skin')
  enabled.add(k)
}
function labFrame(angle) {
  stop()
  mode = '3d'
  isolated = false
  tab = 7
  open = current().region
  enabled.clear()
  enable('muscles')
  enable('skeleton')
  render(true)
  if (ready) {
    scene.fit(null)
    scene.rotate(angle)
  }
  if (matchMedia('(max-width:1020px)').matches)
    document.querySelector('.viewer').scrollIntoView({ block: 'center' })
}
function goLine(i) {
  if (study !== 'chain') {
    side = ''
    soloChain = false
  }
  study = 'chain'
  line = i
  const keys = route(i, side)
  if (!keys.has(chosen)) chosen = [...keys][Math.floor(keys.size / 2)]
  labFrame(lines[i][2] * (side === 'r' ? -1 : 1))
}
function goDemo(i) {
  study = 'demo'
  demo = i
  playing = false
  scene?.rewind()
  labFrame(exercises[demo][2])
}
function studyView(next) {
  if (next === 'chain') return goLine(linked(chosen)[0] ?? line)

  study = next
  sectionOpen = true
  mode = '3d'
  isolated = false
  stop()
  enabled.clear()
  enable('muscles')
  enable('skeleton')
  chosen = study === 'portrait' ? 'brain' : 'neck_muscles_r'
  open = current().region
  tab = 0
  filter = 'regions'
  $('search').value = ''
  render(true)
  if (ready) frameStudy()
}
function frameStudy() {
  scene.fit(study === 'portrait' ? 'portrait' : null)
  if (activeLab())
    return scene.rotate(
      study === 'chain'
        ? lines[line][2] * (side === 'r' ? -1 : 1)
        : exercises[demo][2],
    )
  const zone = faceZone(chosen)
  const turn =
    zone === 0
      ? sex === 'female'
        ? 75
        : 69
      : Math.abs(zone) === 4
        ? Math.sign(zone) * 66
        : Math.abs(zone) === 3
          ? Math.sign(zone) * 30
          : 0
  scene.rotate(study === 'portrait' ? turn : study === 'layers' ? 12 : 0)
}
function pick(key, fromMap = false) {
  stop()
  if (study === 'chain' && mode === '3d' && linked(key).length) {
    if (!route(line, side).has(key)) {
      side = ''
      line = linked(key)[0]
    }
    chosen = key
    open = current().region
    tab = 7
    render(true)
    return
  }
  if (study === 'demo' && fromMap) return

  if (mode === '3d' && study === 'avatar' && fromMap) {
    chosen = key
    tab = 0
    open = current().region
    filter = 'regions'
    $('search').value = ''
    return render(true)
  }
  const zone = faceZone(key)
  if (zone) {
    const keep = fromMap && study === 'portrait'
    chosen = key
    isolated = false
    mode = '3d'
    study = 'portrait'
    if (!keep) sectionOpen = false
    enabled.clear()
    enable('muscles')
    enable('skeleton')
    filter = 'regions'
    $('search').value = ''
    open = 0
    tab = 0
    render(true)
    if (ready && !keep) frameStudy()
    return
  }
  const was = study
  if (mode === '3d' && !isolated) {
    if (
      study === 'plate' &&
      fromMap &&
      /^(skull|eye_[lr]|mandible)$/.test(key)
    ) {
      studyView('portrait')
      if (key !== 'skull') {
        pick(key, true)
        scene?.rotate(0)
      }
      return
    }
    if (
      study === 'portrait' &&
      fromMap &&
      /^(skull|mandible|eye_[lr]|brain|brainstem|cerebellum|neck_muscles_[lr]|arteries_head|carotid_[lr]|veins_thorax)$/.test(
        key,
      )
    ) {
      chosen = key
      open = current().region
      filter = 'regions'
      $('search').value = ''
      tab = 0
      return render(true)
    }
    if (!fromMap || study === 'portrait') study = 'layers'
  }
  const changed = key !== chosen
  chosen = key
  const item = current()
  open = item.region
  if (changed) tab = 0
  if (fromMap) {
    filter = 'regions'
    $('search').value = ''
  }
  if (!enabled.has(item.system)) {
    if (enabled.has('skin') && ['muscles', 'skeleton'].includes(item.system)) {
      enable('muscles')
      enable('skeleton')
    }
    enable(item.system)
  }
  if (!fromMap && mode === '2d') {
    mode = '3d'
    study = 'layers'
  }
  if (
    fromMap &&
    mode === '2d' &&
    ![...$('map').querySelectorAll('[data-mark]')].some(
      (b) => b.dataset.mark === key,
    )
  ) {
    mode = '3d'
    study = 'layers'
  }
  render(true)
  if (ready && (!fromMap || isolated || was !== study))
    scene.fit(isolated ? key : null, was === 'portrait' && study !== 'portrait')
}
function library() {
  const link = (url, text, desc) =>
    '<a target="_blank" rel="noopener noreferrer" href="' +
    url +
    '">' +
    text +
    icon(ArrowUpRight, 15) +
    '</a><p>' +
    desc +
    '</p>'
  $('modal').innerHTML =
    '<div class="heading"><h2>' +
    t('Библиотека', 'Бібліотека') +
    '</h2>' +
    btn('close', 1, icon(X), false, t('Закрыть', 'Закрити')) +
    '</div><p>' +
    t(
      'Атлас помогает изучать тело. Стресс и сон могут влиять на боль, но по отдельному симптому нельзя определить эмоцию, диагноз или лечение. Повторяющуюся или необъяснимую боль обсудите с врачом.',
      'Атлас допомагає вивчати тіло. Стрес і сон можуть впливати на біль, але за окремим симптомом не можна визначити емоцію, діагноз чи лікування. Повторюваний або незрозумілий біль обговоріть із лікарем.',
    ) +
    '</p>' +
    '<h3>' +
    t('Остеопатия и кинезиология', 'Остеопатія та кінезіологія') +
    '</h3>' +
    sources.map(([name, url]) => link(url, name, '')).join('') +
    refs
      .map(([name, url], i) =>
        link(
          url,
          name,
          [
            t('Методы и ограничения', 'Методи й обмеження'),
            t('Боль в пояснице', 'Біль у попереку'),
            t('Наука о движении', 'Наука про рух'),
            t('Обзор мышечного тестирования', 'Огляд м’язового тестування'),
          ][i],
        ),
      )
      .join('') +
    '<h3>' +
    t('Анатомия и боль', 'Анатомія й біль') +
    '</h3>' +
    link(
      'https://openstax.org/books/anatomy-and-physiology-2e/pages/preface',
      'OpenStax · Anatomy and Physiology 2e',
      t('Строение тела и функции систем.', 'Будова тіла й функції систем.'),
    ) +
    link(
      'https://openstax.org/books/anatomy-and-physiology-2e/pages/11-3-axial-muscles-of-the-head-neck-and-back',
      'OpenStax · 11.3',
      t('Мышцы лица и шеи.', 'М’язи обличчя й шиї.'),
    ) +
    link(
      'https://www.iasp-pain.org/resources/terminology/',
      'IASP · Pain',
      t(
        'Биологические, психологические и социальные факторы боли.',
        'Біологічні, психологічні й соціальні чинники болю.',
      ),
    ) +
    link(
      'https://www.noigroup.com/explain-pain-scientific-evidence-base/',
      'D. Butler, L. Moseley · Explain Pain',
      t(
        'Восприятие боли, внимание и ожидание угрозы.',
        'Сприйняття болю, увага й очікування загрози.',
      ),
    ) +
    link(
      'https://books.google.com/books?id=ByH7KAAACAAJ',
      'R. Sapolsky · Why Zebras Don’t Get Ulcers',
      t('Физиология реакции на стресс.', 'Фізіологія реакції на стрес.'),
    ) +
    link(
      'https://www.niddk.nih.gov/health-information/digestive-diseases/irritable-bowel-syndrome/definition-facts',
      'NIDDK · IBS',
      t('Взаимодействие кишечника и мозга.', 'Взаємодія кишківника й мозку.'),
    ) +
    link(
      'https://www.nhs.uk/symptoms/',
      'NHS · Symptoms',
      t(
        'Симптомы и основания для обращения за помощью.',
        'Симптоми та підстави для звернення по допомогу.',
      ),
    ) +
    '<h3>' +
    t('Метафора', 'Метафора') +
    '</h3><p>' +
    t(
      'В карточке колена приведены пересказы взглядов Хей и Бурбо. Примеры для всех областей составлены специально для атласа. Вопросы в карточках написаны для атласа, без приписывания конкретных эмоций органам.',
      'У картці коліна наведено перекази поглядів Хей і Бурбо. Приклади для всіх ділянок створено спеціально для атласу. Запитання в картках написані для атласу, без приписування конкретних емоцій органам.',
    ) +
    '</p>' +
    link(
      'https://shop.hayhouse.com/products/you-can-heal-your-life',
      'Louise Hay · You Can Heal Your Life',
      t(
        'Размышления об убеждениях и самоотношении.',
        'Роздуми про переконання й ставлення до себе.',
      ),
    ) +
    link(
      'https://leseditionsetc.com/en/books/your-bodys-telling-you-love-yourself-lise-bourbeau/',
      'Lise Bourbeau · Your Body’s Telling You: Love Yourself!',
      t(
        'Метафизический подход к самонаблюдению.',
        'Метафізичний підхід до самоспостереження.',
      ),
    ) +
    link(
      'https://creativecommons.org/licenses/by/4.0/',
      'CC BY 4.0',
      t(
        'В женской модели скорректированы внешний контур мышц бедра и положение левой молочной железы.',
        'У жіночій моделі скориговано зовнішній контур м’язів стегна та положення лівої молочної залози.',
      ),
    ) +
    link(
      'https://github.com/MervinR07/open-anatomy-3d',
      'Open Anatomy 3D · CC BY 4.0',
      ATTRIBUTION,
    ) +
    '<p>' +
    t(
      'В разделе «Голова · срез» видны оба полушария через боковые окна. Рельеф лица и поверхностные сосуды схематичны. Названия на выносных линиях соответствуют группам модели. Суставы обозначены точками. Цвета, волокна и поверхность головы стилизованы. На мужской модели репродуктивная область заменена меткой. Спортивные персонажи служат для выбора области. Иллюстрации и текстуры персонажей созданы с помощью ИИ. Гостевые закладки сохраняются в браузере, а избранное профиля — на сервере.',
      'У розділі «Голова · зріз» видно обидві півкулі крізь бічні вікна. Рельєф обличчя та поверхневі судини схематичні. Назви на виносних лініях відповідають групам моделі. Суглоби позначені точками. Кольори, волокна й поверхня голови стилізовані. На чоловічій моделі репродуктивну ділянку замінено міткою. Спортивні персонажі слугують для вибору ділянки. Ілюстрації й текстури персонажів створено за допомогою ШІ. Гостьові закладки зберігаються в браузері, а обране профілю — на сервері.',
    ) +
    '</p>'
  $('dialog').showModal()
}
async function load() {
  const gen = ++serial
  stop()
  loading = true
  ready = false
  failed = false
  if (!current()) {
    chosen = 'neck_muscles_r'
    enable('muscles')
  }
  isolated = false
  open = current().region
  render()
  try {
    scene ??= viewer(
      $('scene'),
      (key) => pick(key, true),
      (key, e) => {
        const tip = $('tip'),
          item = key && items().find((x) => x.key === key)
        tip.hidden = !item || mode !== '3d'
        $('scene').style.cursor = item ? 'pointer' : 'grab'
        if (!item) return
        const b = $('stage').getBoundingClientRect()
        tip.textContent = name(item)
        tip.style.left =
          Math.max(
            0,
            Math.min(e.clientX - b.left + 12, b.width - tip.offsetWidth),
          ) + 'px'
        tip.style.top = Math.max(4, e.clientY - b.top - 42) + 'px'
      },
      (deg, xy, marks) => {
        if (study === 'plate' && mode === '3d' && ready)
          drawLabels($('callouts'), marks, recordMap(), lang, chosen)
        view = deg
        document
          .querySelectorAll('[data-view]')
          .forEach((b) =>
            b.classList.toggle(
              'on',
              Math.abs(deg - +b.dataset.view) % 360 < 3 ||
                (+b.dataset.view === 180 && deg < -177),
            ),
          )
        const label = $('label')
        label.hidden =
          study !== 'layers' ||
          !xy ||
          mode !== '3d' ||
          isolated ||
          xy[0] < 0 ||
          xy[0] > 100 ||
          xy[1] < 0 ||
          xy[1] > 100
        if (label.hidden) return
        label.textContent = current().title[lang]
        label.style.top = Math.max(3, Math.min(94, xy[1])) + '%'
        label.style.left = xy[0] + '%'
        label.classList.toggle('flip', xy[0] > 52)
        if (itemIsJoint() || chosen === 'skin') label.hidden = true
      },
    )
    if (!(await scene.load(sex)) || gen !== serial) return
    scene.idle(idle)
    ready = true
    frameStudy()
  } catch (e) {
    if (gen !== serial) return
    failed = true
    console.error(e)
  }
  loading = false
  render()
}
$('search').oninput = () => {
  filter = 'regions'
  list()
  $('list').scrollTop = 0
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!b) return
  const d = b.dataset
  if (d.jump) {
    if (d.jump === 'model') window.scrollTo(0, 0)
    else if (d.jump === 'search') {
      document.querySelector('.explorer').scrollIntoView()
      $('search').focus({ preventScroll: true })
    } else $('details').scrollIntoView()
    return
  }
  if (d.journal) return observations.open(d.journal)
  if (d.library) return library()
  if (d.close) return $('dialog').close()
  if (d.retry) return load()
  if (d.sex) {
    if (d.sex === sex) return
    sex = d.sex
    return load()
  }
  if (d.lang) {
    lang = +d.lang
    return render(true)
  }
  if (d.filter) {
    filter = d.filter
    $('search').value = ''
    list()
    $('list').scrollTop = 0
    return
  }
  if (d.line !== undefined) return goLine(+d.line)
  if (d.node) return pick(d.node, true)
  if (d.flank) {
    side = d.flank === 'both' ? '' : d.flank
    return goLine(line)
  }
  if (d.routeonly) {
    soloChain = !soloChain
    return render()
  }
  if (d.demo !== undefined) return goDemo(+d.demo)
  if (d.play || d.pace || d.rewind) {
    if (d.play) playing = !playing
    if (d.pace) pace = pace === 1 ? 0.5 : 1
    if (d.rewind) {
      playing = false
      scene?.rewind()
    }
    return render()
  }
  if (d.study) return studyView(d.study)
  if (d.annotation) return pick(d.annotation, true)
  if (d.area) {
    const i = +d.area
    if (open === i) {
      open = -1
      list()
      return
    }
    const defaults = [
      'skull',
      'neck_muscles_r',
      'deltoid_r',
      'ribs_r',
      'heart',
      'lung_r',
      'stomach',
      'spine_lumbar',
      'elbow_r',
      'hand_r',
      'pelvis',
      'quadriceps_r',
      'knee_r',
      'calf_r',
      'kidney_r',
      'aorta',
      'skin',
    ]
    if (mode === '2d') return pick(defaults[i], true)
    if (i === 0) return studyView('portrait')
    return pick(defaults[i])
  }
  if (d.pick) {
    pick(d.pick)
    if (
      matchMedia('(max-width:740px), (max-width:1020px) and (max-height:540px)')
        .matches
    )
      $('details').scrollIntoView()
    return
  }
  if (d.mark) return pick(d.mark, true)
  if (d.tab) {
    tab = +d.tab
    details()
    if (
      matchMedia('(max-width:740px), (max-width:1020px) and (max-height:540px)')
        .matches
    )
      document.querySelector('.tabs').scrollIntoView({ block: 'start' })
    if (tab)
      $('details').querySelector('.reader').scrollTop =
        $('details').querySelector('.banner')?.offsetHeight || 0
    return
  }
  if (d.mode) {
    if (study === 'portrait') {
      chosen = 'neck_muscles_r'
      open = 1
      tab = 0
    }
    if (study !== 'avatar') study = 'layers'
    mode = d.mode
    stop()
    isolated = false
    render()
    if (mode === '3d') scene?.fit(null)
    return
  }
  if (d.solo || d.toggle || d.preset) {
    study = 'layers'
    stop()
    isolated = false
    const k = d.solo || d.toggle
    if (d.preset) {
      enabled.clear()
      enable('muscles')
      enable('skeleton')
      chosen = 'neck_muscles_r'
    } else if (d.solo) {
      enabled.clear()
      enable(k)
    } else if (enabled.has(k)) {
      if (enabled.size === 1) {
        enabled.clear()
        enable(k === 'skin' ? 'muscles' : 'skin')
      } else enabled.delete(k)
    } else enable(k)
    if (
      !enabled.has(current().system) ||
      (d.toggle &&
        enabled.has(k) &&
        ['organs', 'vessels', 'nerves', 'joints'].includes(k))
    ) {
      const preferred = {
        muscles: 'neck_muscles_r',
        skin: 'skin',
        organs: 'heart',
        joints: 'elbow_r',
        vessels: 'aorta',
        skeleton: 'skull',
        nerves: 'spinal_cord',
      }
      chosen = preferred[enabled.has(k) ? k : [...enabled].at(-1)]
    }
    open = current().region
    tab = 0
    filter = 'regions'
    $('search').value = ''
    render(true)
    scene?.fit(null, !!d.preset)
    return
  }
  if (d.view) {
    stop()
    back = d.view === '180'
    if (mode === '3d') scene?.rotate(+d.view)
    toolbar()
    return
  }
  switch (d.act) {
    case 'cut':
      sectionOpen = !sectionOpen
      chosen = sectionOpen
        ? 'brain'
        : Math.abs(view) < 30 || Math.abs(view) > 132
          ? 'frontalis'
          : view < 0
            ? 'masseter_r'
            : 'masseter_l'
      open = 0
      tab = 0
      stop()
      render(true)
      return
    case 'star':
      return cabinet.saveFavorite(chosen, !stars.has(chosen))
    case 'only':
    case 'focus':
      if (
        d.act === 'focus' &&
        mode === '3d' &&
        study === 'avatar' &&
        /^(skull|mandible|hand_[lr])$/.test(chosen)
      ) {
        stop()
        scene?.fit(chosen)
        return
      }
      mode = '3d'
      stop()
      if (d.act === 'only' || study !== 'layers') {
        study = 'layers'
        if (!enabled.has(current().system)) enable(current().system)
      }
      if (d.act === 'only') isolated = !isolated
      render()
      scene?.fit(d.act === 'focus' || isolated ? chosen : null)
      return
    case 'wide':
      document.body.classList.toggle('wide')
      toolbar()
      scene?.size()
      return
    case 'idle':
      idle = !idle
      scene?.idle(idle)
      toolbar()
      return
    case 'spin':
      spinning = !spinning
      scene?.spin(spinning)
      toolbar()
      return
    case 'reset':
      if (activeLab()) {
        scene?.fit(null, true)
        return
      }

      if (study === 'avatar') return studyView('avatar')
      if (study !== 'layers') return studyView('plate')
      stop()
      isolated = false
      render()
      scene?.fit(null, true)
      return
    case 'out':
    case 'in':
      scene?.zoomBy(d.act === 'in' ? 1.3 : 1 / 1.3)
      return
  }
})
document.addEventListener('keydown', (e) => {
  if (
    e.key === 'Escape' &&
    !$('dialog').open &&
    !$('accountDialog').open &&
    !$('journal').open
  ) {
    document.body.classList.remove('wide')
    if (study === 'avatar') return studyView('avatar')
    if (study !== 'layers') return studyView('plate')
    stop()
    isolated = false
    render()
    scene?.fit(null, true)
  }
})

async function showOnMap(key, model) {
  if (!model)
    model = recordMap().has(key) ? sex : sex === 'male' ? 'female' : 'male'
  if (!recordMap(model).has(key)) return
  if (model !== sex) {
    sex = model
    await load()
  }
  filter = 'regions'
  $('search').value = ''
  isolated = false
  pick(key)
  if (!faceZone(key) && ready) scene.fit(key)
  if (matchMedia('(max-width:1020px)').matches)
    document.querySelector('.viewer').scrollIntoView({ block: 'center' })
}
const cabinet = account({
  openJournal: (action) => observations.open(action),
  t,
  avatar: icon(UserRound, 17),
  settings: () => ({ lang, model: sex }),
  favorites: (set) => {
    stars = set
    if ($('title')) {
      list()
      details()
    }
  },
  apply: (user) => {
    lang = user.lang
    const reload = user.model !== sex
    sex = user.model
    if ($('title')) {
      if (reload) load()
      else render(true)
    }
  },
  label: (key) => {
    const item =
      recordMap().get(key) ||
      [...structuresFor('male'), ...structuresFor('female')].find(
        (i) => i.key === key,
      )
    if (!item) return key
    return name(
      item.title instanceof Array
        ? item
        : { ...item, ...anatomy[key.replace(/_[lr]$/, '')] },
    )
  },
  openStructure: showOnMap,
})
const observations = journal({
  t,
  icon,
  cabinet,
  art,
  recordMap,
  name,
  showOnMap,
  settings: () => ({ model: sex, key: chosen, lang }),
})
cabinet.init().then(async (intent) => {
  if (
    intent &&
    ['male', 'female'].includes(intent.model) &&
    recordMap(intent.model).has(intent.key)
  ) {
    chosen = intent.key
    sex = intent.model
  }
  await load()
  if (intent) observations.open(intent.action === 'add' ? 'add' : 'list')
})
