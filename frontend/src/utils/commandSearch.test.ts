import { describe, it, expect, beforeEach } from 'vitest'
import {
  readRecentCommandIds,
  recordRecentCommandId,
  scoreCommand,
  searchCommands,
  searchNorm,
  type CommandEntry,
} from './commandSearch'

const entries: CommandEntry[] = [
  {
    id: 'page:market',
    group: 'pages',
    title: 'Маркет',
    to: '/market',
    keywords: ['цены', 'bozor', 'market'],
    quick: true,
  },
  {
    id: 'page:trade',
    group: 'pages',
    title: 'Торговля',
    to: '/trade',
    keywords: ['маршруты', 'рейс', 'savdo'],
    quick: true,
  },
  {
    id: 'page:craftable',
    group: 'pages',
    title: 'Что скрафтить?',
    to: '/craftable',
    keywords: ['craftable'],
    quick: false,
  },
  {
    id: 'item:1',
    group: 'items',
    title: 'Лёд',
    subtitle: 'Базовый ресурс',
    to: '/items/1',
    secondaryTo: '/market?item=Water',
    keywords: ['Water', 'Muz', 'Ice'],
  },
  {
    id: 'item:2',
    group: 'items',
    title: 'Тормозная секция',
    subtitle: 'Механика',
    to: '/items/2',
    secondaryTo: '/market?item=BrakeSection',
    keywords: ['BrakeSection', 'Tormoz seksiyasi'],
  },
  {
    id: 'item:3',
    group: 'items',
    title: 'Циркон',
    subtitle: 'Редкий ресурс',
    to: '/items/3',
    keywords: ['Zircon', 'Цинкон'],
  },
  {
    id: 'hub:dia',
    group: 'hubs',
    title: 'Хаб «Диа»',
    subtitle: '5 мин назад',
    to: '/market?base=dia',
    keywords: ['dia', 'диа'],
  },
  {
    id: 'contract:10',
    group: 'contracts',
    title: 'Тормозная секция ×20',
    subtitle: 'MAREX · C-42',
    to: '/contracts',
    keywords: ['MAREX', 'C-42'],
  },
  {
    id: 'sat:corda',
    group: 'satellites',
    title: 'Корда',
    subtitle: 'Alumite, Quartz, Beryl, Zircon',
    badge: 'PvP',
    to: '/map?sat=corda',
    keywords: ['Korda', 'Alumite', 'Quartz', 'Beryl', 'Zircon'],
  },
  {
    id: 'bot:1',
    group: 'bots',
    title: 'Bot 1',
    subtitle: 'Корда · 120 : -45',
    to: '/map?x=120&y=-45&z=6',
    keywords: ['Корда', 'Korda'],
  },
]

beforeEach(() => {
  localStorage.clear()
})

describe('commandSearch', () => {
  it('normallashtirish ё/е va tinish belgilarini birxillashtiradi', () => {
    expect(searchNorm('Лёд — (Вода)!')).toBe('лед вода')
    expect(searchNorm('  Zircon_Ore  ')).toBe('zircon ore')
  })

  it('aniq nom va prefiks mosligini ichki matndan yuqori baholaydi', () => {
    const ice = entries.find((e) => e.id === 'item:1')!
    const exact = scoreCommand(ice, 'лед')
    const prefix = scoreCommand(ice, 'ле')
    const keyword = scoreCommand(ice, 'water')
    expect(exact).toBeGreaterThan(prefix)
    expect(prefix).toBeGreaterThan(keyword)
  })

  it('ko\'p so\'zli qisman qidiruvni ("торм секц") ishlatadi', () => {
    const groups = searchCommands(entries, 'торм секц', [])
    const itemGroup = groups.find((g) => g.group === 'items')
    const contractGroup = groups.find((g) => g.group === 'contracts')
    expect(itemGroup?.items[0].id).toBe('item:2')
    expect(contractGroup?.items[0].id).toBe('contract:10')
  })

  it('yo\'ldoshni mineral kodi ("Zircon") bo\'yicha ham topadi', () => {
    const groups = searchCommands(entries, 'Zircon', [])
    const satGroup = groups.find((g) => g.group === 'satellites')
    expect(satGroup?.items.map((x) => x.id)).toContain('sat:corda')
  })

  it('bo\'sh so\'rovda oxirgi ochilganlarni va tez sahifalarni qaytaradi, eskirgan ID larni tashlaydi', () => {
    const groups = searchCommands(entries, '   ', ['missing:99', 'item:2', 'hub:dia', 'item:2'])
    expect(groups[0].group).toBe('recent')
    expect(groups[0].items.map((x) => x.id)).toEqual(['item:2', 'hub:dia'])
    expect(groups[1].group).toBe('pages')
    expect(groups[1].items.map((x) => x.id)).toEqual(['page:market', 'page:trade'])
  })

  it('guruh va umumiy limitlarga amal qiladi', () => {
    const manyItems: CommandEntry[] = Array.from({ length: 12 }, (_, i) => ({
      id: `item:bulk-${i}`,
      group: 'items',
      title: `Руда ${i}`,
      to: `/items/${100 + i}`,
      keywords: [],
    }))
    const groups = searchCommands(manyItems, 'Руда', [], { maxPerGroup: 4, maxTotal: 3 })
    expect(groups).toHaveLength(1)
    expect(groups[0].items).toHaveLength(3)
  })

  it('oxirgi buyruqlarni saqlaydi, dublikatni ko\'taradi va 8 tadan oshirmaydi', () => {
    for (let i = 1; i <= 10; i++) recordRecentCommandId(`id:${i}`)
    recordRecentCommandId('id:5')
    const stored = readRecentCommandIds()
    expect(stored).toHaveLength(8)
    expect(stored[0]).toBe('id:5')
    expect(stored.filter((x) => x === 'id:5')).toHaveLength(1)
  })
})
