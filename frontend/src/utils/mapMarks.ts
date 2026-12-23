/** Xaritaga foydalanuvchi qo'ygan belgi: dunyo koordinatasi (blok markazi, kasr bo'lishi mumkin). */
export interface MapMark {
  x: number
  y: number
}

/** Hujayralardagi to'rtburchak: yuqori-chap hujayra va o'lchami. */
export interface CellRect {
  x: number
  y: number
  w: number
  h: number
}

const KEY = 'map.marks'
/** Shundan ko'p belgi saqlanmaydi — eng eskisi tushib qoladi. */
export const MAX_MARKS = 200

export function loadMarks(): MapMark[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    if (!Array.isArray(raw)) return []
    return raw
      .filter((m): m is MapMark => Number.isFinite(m?.x) && Number.isFinite(m?.y))
      .map(({ x, y }) => ({ x, y }))
  } catch {
    return []
  }
}

export function saveMarks(marks: readonly MapMark[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(marks))
  } catch {
    // Xususiy rejimda saqlanmasa ham ishlayveradi
  }
}

function inside(m: MapMark, r: CellRect): boolean {
  return m.x >= r.x && m.x < r.x + r.w && m.y >= r.y && m.y < r.y + r.h
}

export function hasMark(marks: readonly MapMark[], r: CellRect): boolean {
  return marks.some((m) => inside(m, r))
}

/** Blokda belgi bo'lsa — olib tashlaydi, bo'lmasa — markaziga qo'yadi. Yangi ro'yxat qaytaradi. */
export function toggleMark(marks: readonly MapMark[], r: CellRect): MapMark[] {
  if (hasMark(marks, r)) return marks.filter((m) => !inside(m, r))
  return [...marks, { x: r.x + r.w / 2, y: r.y + r.h / 2 }].slice(-MAX_MARKS)
}
