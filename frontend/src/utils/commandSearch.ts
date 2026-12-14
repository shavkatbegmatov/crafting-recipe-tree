export type CommandGroup = 'recent' | 'pages' | 'items' | 'hubs' | 'contracts' | 'satellites' | 'bots'

export interface CommandEntry {
  id: string
  group: Exclude<CommandGroup, 'recent'>
  title: string
  subtitle?: string
  badge?: string
  to: string
  state?: unknown
  secondaryTo?: string
  secondaryLabel?: string
  keywords: string[]
  quick?: boolean
  icon?: string
  imageUrl?: string | null
  color?: string
}

export interface GroupedCommands {
  group: CommandGroup
  items: CommandEntry[]
}

export interface SearchCommandsOptions {
  maxPerGroup?: number
  maxTotal?: number
  maxRecent?: number
}

const GROUP_ORDER: Record<Exclude<CommandGroup, 'recent'>, number> = {
  pages: 0,
  items: 1,
  hubs: 2,
  contracts: 3,
  satellites: 4,
  bots: 5,
}

const RECENT_STORAGE_KEY = 'cmd.recent'
const MAX_RECENT_STORED = 8

/** Matnni qidiruv uchun normallashtiradi: kichik harf, ё → е, tinish belgilarisiz. */
export function searchNorm(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{Nd}]+/gu, ' ').trim()
}

function tokenMatchScore(field: string, compactField: string, token: string): number {
  if (!field) return 0
  if (field === token) return 100
  if (field.startsWith(token)) return 75
  const words = field.split(' ')
  if (words.some((w) => w.startsWith(token))) return 55
  if (field.includes(token) || (token.length >= 2 && compactField.includes(token))) return 35
  return 0
}

/** Bitta yozuvning qidiruv so'roviga moslik bali; mos kelmasa 0. */
export function scoreCommand(entry: CommandEntry, rawQuery: string): number {
  const normQuery = searchNorm(rawQuery)
  if (!normQuery) return 0
  const tokens = normQuery.split(' ').filter(Boolean)
  if (tokens.length === 0) return 0

  const rawFields = [entry.title, entry.subtitle ?? '', ...entry.keywords]
  const fields: { norm: string; compact: string; isTitle: boolean }[] = []
  for (let i = 0; i < rawFields.length; i++) {
    const norm = searchNorm(rawFields[i])
    if (!norm) continue
    fields.push({ norm, compact: norm.replace(/ /g, ''), isTitle: i === 0 })
  }
  if (fields.length === 0) return 0

  let total = 0
  for (const token of tokens) {
    let best = 0
    for (const f of fields) {
      const base = tokenMatchScore(f.norm, f.compact, token)
      if (base === 0) continue
      const score = base + (f.isTitle ? 28 : 0)
      if (score > best) best = score
    }
    if (best === 0) return 0
    total += best
  }

  const titleNorm = searchNorm(entry.title)
  if (titleNorm === normQuery) total += 18
  else if (titleNorm.startsWith(normQuery)) total += 6

  return total
}

/** Yozuvlarni qidiruv so'rovi yoki bo'sh so'rovda yaqinda ochilganlar bo'yicha guruhlab qaytaradi. */
export function searchCommands(
  entries: readonly CommandEntry[],
  query: string,
  recentIds: readonly string[],
  opts?: SearchCommandsOptions,
): GroupedCommands[] {
  const maxPerGroup = opts?.maxPerGroup ?? 6
  const maxTotal = opts?.maxTotal ?? 20
  const maxRecent = opts?.maxRecent ?? 4

  const normQuery = searchNorm(query)
  if (!normQuery) {
    const byId = new Map(entries.map((e) => [e.id, e]))
    const recentItems: CommandEntry[] = []
    for (const id of recentIds) {
      const found = byId.get(id)
      if (found && !recentItems.some((x) => x.id === found.id)) {
        recentItems.push(found)
        if (recentItems.length >= maxRecent) break
      }
    }
    const quickPages = entries.filter((e) => e.group === 'pages' && e.quick).slice(0, 10)
    const out: GroupedCommands[] = []
    if (recentItems.length > 0) out.push({ group: 'recent', items: recentItems })
    if (quickPages.length > 0) out.push({ group: 'pages', items: quickPages })
    return out
  }

  const buckets = new Map<Exclude<CommandGroup, 'recent'>, { entry: CommandEntry; score: number }[]>()
  for (const entry of entries) {
    const score = scoreCommand(entry, normQuery)
    if (score <= 0) continue
    let list = buckets.get(entry.group)
    if (!list) {
      list = []
      buckets.set(entry.group, list)
    }
    list.push({ entry, score })
  }

  const sortedGroups = [...buckets.entries()]
    .map(([group, scored]) => {
      scored.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title))
      return {
        group,
        topScore: scored[0].score,
        items: scored.slice(0, maxPerGroup).map((s) => s.entry),
      }
    })
    .sort((a, b) => b.topScore - a.topScore || GROUP_ORDER[a.group] - GROUP_ORDER[b.group])

  const out: GroupedCommands[] = []
  let remaining = maxTotal
  for (const g of sortedGroups) {
    if (remaining <= 0) break
    const slice = g.items.slice(0, remaining)
    if (slice.length > 0) {
      out.push({ group: g.group, items: slice })
      remaining -= slice.length
    }
  }
  return out
}

/** Brauzer xotirasidan oxirgi ochilgan buyruqlar ro'yxatini o'qiydi. */
export function readRecentCommandIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((x): x is string => typeof x === 'string')
  } catch {
    return []
  }
}

/** Tanlangan buyruq ID sini oxirgilar boshiga qo'shadi va saqlaydi. */
export function recordRecentCommandId(id: string): string[] {
  const prev = readRecentCommandIds()
  const next = [id, ...prev.filter((x) => x !== id)].slice(0, MAX_RECENT_STORED)
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* localStorage cheklangan muhitlarda e'tiborsiz */
  }
  return next
}
