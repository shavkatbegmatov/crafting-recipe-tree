import { describe, expect, it } from 'vitest'
import { protofluidForecast } from './protofluid'

/** `size` × `size` maydon, `at` — hujayra kodi; tashqarisi — yuklanmagan. */
const world = (size: number, at: (x: number, y: number) => number) =>
  (x: number, y: number) => (x < 0 || y < 0 || x >= size || y >= size ? null : at(x, y))

describe('protofluidForecast', () => {
  it("atrofda turgan jinslar, ko'pidan; oz uchraydigani aytilmaydi", () => {
    // 60..63 — ko'lmak; chapda углистая, o'ngda реголит (kamroq), bitta qator силикат
    const at = world(128, (x, y) => {
      if (x >= 60 && x < 64 && y >= 60 && y < 64) return 45
      if (y === 50) return 25
      return x < 60 ? 28 : x > 80 ? 17 : 1
    })
    expect(protofluidForecast(at, 61, 62)).toEqual(['carbonaceousRock', 'regolith'])
  })

  it("uzoqdagi jins hisobga olinmaydi, ko'lmak qanchalik cho'zilgan bo'lsa atrofi ham shuncha", () => {
    const at = world(200, (x, y) => {
      if (y === 100 && x >= 20 && x < 120) return 45
      if (x >= 130 && x < 140) return 25
      return x >= 170 ? 28 : 1
    })
    expect(protofluidForecast(at, 20, 100)).toEqual(['silicateRock'])
  })

  it("protofluid emas yoki atrof bo'm-bo'sh — taxmin yo'q", () => {
    expect(protofluidForecast(world(64, () => 28), 10, 10)).toBeNull()
    expect(protofluidForecast(world(64, (x) => (x === 10 ? 45 : 1)), 10, 10)).toBeNull()
    // 10 xil jins teng aralash — hech biri 15% ga yetmaydi
    expect(protofluidForecast(world(64, (x, y) => (x === 10 && y === 10 ? 45 : 17 + ((x + y) % 10))), 10, 10)).toBeNull()
    // эгидоскала va импактит qayta o'smaydi
    expect(protofluidForecast(world(64, (x) => (x === 10 ? 45 : x < 10 ? 15 : 16)), 10, 10)).toBeNull()
  })
})
