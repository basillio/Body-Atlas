// Surface selections on the 3D head. Functional reference:
// https://openstax.org/books/anatomy-and-physiology-2e/pages/11-3-axial-muscles-of-the-head-neck-and-back
const rows = [
  [
    'frontalis',
    'Frontal belly of occipitofrontalis',
    'Лобное брюшко затылочно-лобной мышцы',
    'Лобове черевце потилично-лобового м’яза',
    'Приподнимает брови и образует поперечные складки на лбу.',
    'Піднімає брови й утворює поперечні складки на лобі.',
    false,
  ],
  [
    'orbicularis_oculi',
    'Orbicularis oculi',
    'Круговая мышца глаза',
    'Коловий м’яз ока',
    'Окружает глазную щель. Закрывает веки при моргании и зажмуривании.',
    'Оточує очну щілину. Закриває повіки під час кліпання та примружування.',
    true,
  ],
  [
    'zygomaticus',
    'Zygomatic muscles',
    'Скуловые мышцы',
    'Виличні м’язи',
    'Идут от скуловой кости к области рта. Помогают поднимать верхнюю губу и угол рта при улыбке.',
    'Ідуть від виличної кістки до ділянки рота. Допомагають піднімати верхню губу та кут рота під час усмішки.',
    true,
  ],
  [
    'masseter',
    'Masseter',
    'Жевательная мышца',
    'Жувальний м’яз',
    'Соединяет скуловую дугу с нижней челюстью. Поднимает челюсть при смыкании зубов и жевании.',
    'З’єднує виличну дугу з нижньою щелепою. Піднімає щелепу під час змикання зубів і жування.',
    true,
  ],
  [
    'orbicularis_oris',
    'Orbicularis oris',
    'Круговая мышца рта',
    'Коловий м’яз рота',
    'Смыкает губы и вытягивает их вперёд. Участвует в произношении звуков и движениях губ во время еды.',
    'Змикає губи та витягує їх уперед. Бере участь у вимові звуків і рухах губ під час їжі.',
    false,
  ],
]
export const faceItems = rows.flatMap(([id, label, ru, ua, r, u, pair], i) =>
  (pair ? ['_r', '_l'] : ['']).map((side) => ({
    key: id + side,
    region: 0,
    label,
    system: 'muscles',
    title: [ru, ua],
    description: [r, u],
    zone: (i + 1) * (side === '_r' ? -1 : 1),
  })),
)
export const faceZone = (key) => faceItems.find((x) => x.key === key)?.zone || 0

export function landmark(p, female) {
  const x = Math.abs(p.x) * 1000,
    z = p.z * 1000,
    y = (female ? 1637 : 1719) - p.y * 1000
  const side = p.x < 0 ? '_r' : '_l'
  if (z > 27 && Math.hypot((x - 31) * 0.78, y - 122 + 0.079 * (x - 31)) < 22)
    return 'orbicularis_oculi' + side
  if (z > 33 && y < 108 && y > 37 && x < 54) return 'frontalis'
  if (z > 41 && Math.hypot(0.58 * x, y - 184 + 0.055 * x) < 18)
    return 'orbicularis_oris'
  if (z > 29 && y >= 133 && y <= 182 && x > 17) return 'zygomaticus' + side
  if (x > 36 && z > -7 && z < 37 && y > 138 && y < 196) return 'masseter' + side
  if (y > 202 && z < 20) return 'neck_muscles' + side
  if (y > 175 && z > 0) return 'mandible'
  return 'skull'
}
