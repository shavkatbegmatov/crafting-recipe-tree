import { CHUNK } from './mapCells'
import { mapClusters, type MapCluster } from './mapView'

/**
 * O'yindagi yo'ldosh (sputnik): dunyo chunk to'rida o'z to'rtburchagini egallaydi, to'rtburchaklar
 * bir-birini kesmaydi.
 *
 * Manba — SCInitGameplay (8) ichidagi regionlar ro'yxati (o'yin 5.23.0, 2026-12-06 yozuvi), har biri:
 *   u8+str id | u8+str inglizcha nom | u8 0/1 (1 bo'lsa u8+str ruscha nom) | u8+str id
 *   | i32 x | i32 y | i32 w | i32 h (chunk'larda) | LEB128 uzunlik + w×h bitli shakl | qo'shnilar, minerallar ...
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
}

export const SATELLITES: readonly Satellite[] = [
  { id: 'corda', nameEn: 'Korda', nameRu: 'Корда', x: 0, y: 0, w: 83, h: 82 },
  { id: 'valetudo', nameEn: 'Valetudo', nameRu: 'Валетудо', x: 83, y: 0, w: 38, h: 38 },
  { id: 'karpo', nameEn: 'Carpo', nameRu: 'Карпо', x: 0, y: 85, w: 136, h: 147 },
  { id: 'dia', nameEn: 'Dia', nameRu: 'Диа', x: 156, y: 0, w: 139, h: 133 },
  { id: 'harpalyke', nameEn: 'Harpalyke', nameRu: 'Гарпалика', x: 137, y: 134, w: 152, h: 137 },
  { id: 'euporie', nameEn: 'Euporie', nameRu: 'Эупорие', x: 0, y: 233, w: 78, h: 71 },
  { id: 'elara', nameEn: 'Himalia', nameRu: 'Гималия', x: 0, y: 312, w: 312, h: 156 },
  { id: 'callirrhoe', nameEn: 'Callirrhoe', nameRu: 'Каллирроя', x: 0, y: 468, w: 310, h: 310 },
  { id: 'helike', nameEn: 'Helike', nameRu: 'Гелике', x: 0, y: 778, w: 153, h: 153 },
  { id: 'thyone', nameEn: 'Thyone', nameRu: 'Тиона', x: 153, y: 778, w: 148, h: 134 },
  { id: 'nz2', nameEn: 'Noob zone', nameRu: 'Учебная зона', x: 323, y: 0, w: 20, h: 14 },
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
