const names = [
  ['Действие', 'Дія'],
  ['Поворот головы', 'Поворот голови'],
  ['Подъём руки', 'Підйом руки'],
  ['Сгибание локтя', 'Згинання ліктя'],
  ['Захват', 'Захват'],
  ['Наклон', 'Нахил'],
  ['Вставание', 'Вставання'],
  ['Ходьба', 'Ходьба'],
  ['Лестница вверх', 'Сходами вгору'],
  ['Лестница вниз', 'Сходами вниз'],
  ['Другое', 'Інше'],
]
const levels = [
  ['Не оценено', 'Без оцінки'],
  ['Свободно', 'Вільно'],
  ['Немного труднее', 'Трохи важче'],
  ['Сильно ограничено', 'Значно обмежено'],
  ['Не удаётся', 'Не вдається'],
]
export function unpack(note) {
  const m = /\n?⟦M1:(10|[1-9]),([0-4]),([0-4])⟧$/.exec(note)
  return m
    ? { text: note.slice(0, m.index), task: +m[1], left: +m[2], right: +m[3] }
    : { text: note, task: 0, left: 0, right: 0 }
}
export function pack(text, task, left, right) {
  return task
    ? text.trim() + '\n⟦M1:' + task + ',' + left + ',' + right + '⟧'
    : text
}
export function moveForm(rec, t) {
  const select = (id, label, arr, v) =>
    '<label>' +
    label +
    '<select id="' +
    id +
    '">' +
    arr
      .map(
        ([a, b], i) =>
          '<option value="' +
          i +
          '" ' +
          (i === v ? 'selected' : '') +
          '>' +
          t(a, b) +
          '</option>',
      )
      .join('') +
    '</select></label>'
  return (
    '<details class="moveTrack" ' +
    (rec.task ? 'open' : '') +
    '><summary>' +
    t('Движение и стороны', 'Рух і боки') +
    '</summary><p>' +
    t(
      'Вспомните привычное действие. Не вызывайте боль ради проверки. Оцените затруднение каждой стороны по отдельности.',
      'Згадайте звичну дію. Не викликайте біль заради перевірки. Оцініть труднощі кожного боку окремо.',
    ) +
    '</p>' +
    select('moveTask', t('Что делали', 'Що робили'), names, rec.task) +
    '<div class="jPair">' +
    select('moveL', t('Слева', 'Ліворуч'), levels, rec.left) +
    select('moveR', t('Справа', 'Праворуч'), levels, rec.right) +
    '</div></details>'
  )
}
export function comparison(records, t, label) {
  const group = new Map()
  for (const row of records) {
    const m = unpack(row.note)
    if (!m.task) continue
    const id = row.model + ':' + row.key.replace(/_[lr]$/, '') + ':' + m.task
    if (!group.has(id)) group.set(id, [])
    group
      .get(id)
      .push({ ...m, date: row.occurred, key: row.key, model: row.model })
  }
  if (!group.size) return ''
  return (
    '<details class="moveTrack"><summary>' +
    t('Сравнить движения · эта страница', 'Порівняти рухи · ця сторінка') +
    '</summary>' +
    [...group.values()]
      .map((arr) => {
        let a = arr[0]
        return (
          '<h4>' +
          t(...names[a.task]) +
          ' · ' +
          label(a) +
          '</h4>' +
          arr
            .map(
              (m) =>
                '<p>' +
                m.date.replace('T', ' ') +
                '</p><div class="compareRow"><span>' +
                t('Л', 'Л') +
                ' · ' +
                t(...levels[m.left]) +
                '</span><span>' +
                t('П', 'П') +
                ' · ' +
                t(...levels[m.right]) +
                '</span></div>',
            )
            .join('')
        )
      })
      .join('') +
    '</details>'
  )
}
export function movementText(m, t) {
  return m.task
    ? '<p class="jKindText">' +
        t(...names[m.task]) +
        ' · ' +
        t('слева', 'ліворуч') +
        ' — ' +
        t(...levels[m.left]) +
        ' · ' +
        t('справа', 'праворуч') +
        ' — ' +
        t(...levels[m.right]) +
        '</p>'
    : ''
}
