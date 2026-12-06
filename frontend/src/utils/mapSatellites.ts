import { normCode } from './craftProfit'
import { CHUNK } from './mapCells'
import { mapClusters, type ChunkBounds, type MapCluster } from './mapView'

/**
 * O'yindagi yo'ldosh (sputnik): dunyo chunk to'rida o'z to'rtburchagini egallaydi, to'rtburchaklar
 * bir-birini kesmaydi.
 *
 * Manba — SCInitGameplay (8) ichidagi regionlar ro'yxati (o'yin 5.23.0, 2026-12-06 yozuvi), har biri:
 *   u8+str id | u8+str inglizcha nom | u8 0/1 (1 bo'lsa u8+str ruscha nom) | u8+str id
 *   | i32 x | i32 y | i32 w | i32 h (chunk'larda) | LEB128 uzunlik + w×h bitli shakl
 *   | u8 PvP | f32 jins qazish koeffitsienti | f32 (noma'lum) | i32 gx | i32 gy (global xaritadagi joyi)
 *   | u8 soni + u8+str qo'shnilar | u8 soni + u8 ItemType minerallar | u8 soni + u8 ItemType kamyoblari
 *   | f32 gravitatsiya, m/s² (0 — ko'rsatilmaydi)
 * Tekshirilgan: botlar o'yindagi "Глобальная карта" bilan bir xil yo'ldoshga tushadi. `elara` o'yinda
 * "Поверхность Гималии" deb atalgan — global xaritadagidek "Гималия" deb ko'rsatiladi.
 */
export interface Satellite {
  id: string
  nameEn: string
  nameRu: string
  x: number
  y: number
  w: number
  h: number
  /** PvP yoqilgan — boshqa o'yinchilar hujum qila oladi */
  pvp: boolean
  /** Jins qazish koeffitsienti ("Добыча породы ×2") */
  rockMining: number
  /** O'yin ko'rsatadigan gravitatsiya, m/s²; null — ko'rsatilmaydi */
  gravity: number | null
  /** Ko'p uchraydigan minerallar (o'yin kodlari, o'yindagi tartibda) */
  minerals: readonly string[]
  /** Kam uchraydiganlari */
  rare: readonly string[]
}

const sat = (
  id: string, nameEn: string, nameRu: string, [x, y, w, h]: [number, number, number, number],
  minerals: string[] = [], rare: string[] = [], extra: Partial<Pick<Satellite, 'pvp' | 'rockMining' | 'gravity'>> = {},
): Satellite => ({ id, nameEn, nameRu, x, y, w, h, pvp: false, rockMining: 1, gravity: null, minerals, rare, ...extra })

export const SATELLITES: readonly Satellite[] = [
  sat('corda', 'Korda', 'Корда', [0, 0, 83, 82],
    ['Alumite', 'Quartz', 'Beryl'], ['Zircon'], { pvp: true, rockMining: 2 }),
  sat('valetudo', 'Valetudo', 'Валетудо', [83, 0, 38, 38],
    ['CarbonMass', 'Water', 'MeteoricIron'], ['Platinum', 'Chalcopyrite', 'Iridium']),
  sat('karpo', 'Carpo', 'Карпо', [0, 85, 136, 147],
    ['CarbonMass', 'Graphite', 'Water'], ['MeteoricIron', 'Diamond', 'Platinum']),
  sat('dia', 'Dia', 'Диа', [156, 0, 139, 133],
    ['Water', 'CarbonMass', 'Alumite', 'Platinum'], ['Quartz', 'Salt', 'Graphite', 'Borate']),
  sat('harpalyke', 'Harpalyke', 'Гарпалика', [137, 134, 152, 137],
    ['Water', 'Apatite', 'CarbonDioxide'], ['Ammonia', 'Triphylite', 'Xenotime', 'Monazite', 'Methane', 'NobleGases'],
    { pvp: true }),
  sat('euporie', 'Euporie', 'Эупорие', [0, 233, 78, 71],
    ['Alumite', 'Quartz', 'MeteoricIron'], ['Platinum', 'Beryl', 'Iridium', 'Molybdenite'], { pvp: true }),
  sat('elara', 'Himalia', 'Гималия', [0, 312, 312, 156],
    ['MagneticMass', 'MeteoricIron', 'Chalcopyrite'], ['Coltan', 'Iridium', 'Uraninite', 'Molybdenite', 'Bismuth', 'Wolframite'],
    { pvp: true, rockMining: 2, gravity: 0.06 }),
  sat('callirrhoe', 'Callirrhoe', 'Каллирроя', [0, 468, 310, 310]),
  sat('helike', 'Helike', 'Гелике', [0, 778, 153, 153]),
  sat('thyone', 'Thyone', 'Тиона', [153, 778, 148, 134]),
  sat('nz2', 'Noob zone', 'Учебная зона', [323, 0, 20, 14]),
]

/** Chunk qaysi yo'ldoshda; hech biriga tushmasa null. */
export function satelliteAt(cx: number, cy: number): Satellite | null {
  return SATELLITES.find((s) => cx >= s.x && cx < s.x + s.w && cy >= s.y && cy < s.y + s.h) ?? null
}

/** Dunyo hujayrasi (bot joyi) qaysi yo'ldoshda. */
export function satelliteAtCell(x: number, y: number): Satellite | null {
  return satelliteAt(Math.floor(x / CHUNK), Math.floor(y / CHUNK))
}

/** O'yin faqat inglizcha va ruscha nom beradi: kirillcha tillarda — ruschasi, qolganlarida — inglizchasi. */
export function satelliteName(s: Satellite, lang: string): string {
  return lang === 'ru' || lang === 'uz-cyr' ? s.nameRu : s.nameEn
}

/** Item (o'yin kodi bo'yicha) qazib olinadigan yo'ldoshlar: avval ko'p uchraydigan joylari, keyin kamyob. */
export function miningSites(gameCode: string | null | undefined): { satellite: Satellite; rare: boolean }[] {
  if (!gameCode) return []
  const key = normCode(gameCode)
  const has = (list: readonly string[]) => list.some((m) => normCode(m) === key)
  return [
    ...SATELLITES.filter((s) => has(s.minerals)).map((satellite) => ({ satellite, rare: false })),
    ...SATELLITES.filter((s) => has(s.rare)).map((satellite) => ({ satellite, rare: true })),
  ]
}

/** Yo'ldosh to'rtburchagi chunk chegaralarida (o'rganilmagan yo'ldoshga xaritada o'tish uchun). */
export function satelliteBounds(s: Satellite): ChunkBounds {
  return { x0: s.x, y0: s.y, x1: s.x + s.w - 1, y1: s.y + s.h - 1 }
}

/**
 * Xarita ro'yxati uchun: o'rganilgan hududlar (berilgan tartibda), keyin hali chunk'i yo'q yo'ldoshlar —
 * o'yindagi tartibda, to'rtburchagi bilan. O'quv zonasi faqat o'rganilgan bo'lsa chiqadi.
 */
export function withUnexplored(areas: readonly MapArea[]): MapArea[] {
  const seen = new Set(areas.map((a) => a.satellite?.id))
  const rest = SATELLITES
    .filter((s) => !seen.has(s.id) && s.id !== 'nz2')
    .map((s) => ({ ...satelliteBounds(s), count: 0, satellite: s }))
  return [...areas, ...rest]
}

/** Xaritadagi hudud: yo'ldoshdagi chunk'lar (chegarasi va soni) yoki yo'ldoshga tushmagan klaster. */
export interface MapArea extends MapCluster {
  satellite: Satellite | null
}

/** Chunk'lar yo'ldoshlar bo'yicha; yo'ldoshga tushmaganlari — qo'shni tile'lar klasterlari. Kattasi birinchi. */
export function mapAreas(chunks: readonly (readonly number[])[]): MapArea[] {
  const bySatellite = new Map<Satellite, MapCluster>()
  const rest: (readonly number[])[] = []
  for (const c of chunks) {
    const s = satelliteAt(c[0], c[1])
    if (!s) {
      rest.push(c)
      continue
    }
    const a = bySatellite.get(s)
    if (!a) {
      bySatellite.set(s, { x0: c[0], y0: c[1], x1: c[0], y1: c[1], count: 1 })
    } else {
      a.count++
      a.x0 = Math.min(a.x0, c[0])
      a.y0 = Math.min(a.y0, c[1])
      a.x1 = Math.max(a.x1, c[0])
      a.y1 = Math.max(a.y1, c[1])
    }
  }
  const out: MapArea[] = [...bySatellite].map(([satellite, a]) => ({ ...a, satellite }))
  for (const cl of mapClusters(rest)) out.push({ ...cl, satellite: null })
  return out.sort((a, b) => b.count - a.count)
}
