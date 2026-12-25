/** One spelling for one and many ("berry", "berries"), without accents or symbols. */
const stem = (w: string) => (w.length > 3 ? w.replace(/([^s])s$/, '$1').replace(/oe$/, 'o').replace(/(?<=..)(ie|y)$/, 'i') : w)
const words = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f'’&]/g, '').toLowerCase().split(/[^a-z0-9%.]+/).filter(Boolean).map(stem)
const indexes = new WeakMap<readonly string[], string[][]>()

const ALIAS: Record<string, string> = { coke: 'cola' } // the USDA list names the drink, not the brand

/** Positions of the names that hold every word of the query, best first. The words can be partly typed. */
export function searchNames(names: readonly string[], query: string): number[] {
  const wanted = words(query).map((w) => ALIAS[w] ?? w)
  if (!wanted.length) return []
  let index = indexes.get(names)
  if (!index) indexes.set(names, (index = names.map(words)))
  const hits: { i: number; rank: number[] }[] = []
  index.forEach((has, i) => {
    let partial = 0
    for (const w of wanted) {
      if (has.includes(w)) continue
      if (!has.some((h) => h.startsWith(w))) return
      partial++
    }
    hits.push({ i, rank: [partial, wanted.some((w) => has[0].startsWith(w)) ? 0 : 1, has.length, i] })
  })
  return hits.sort((a, b) => { const k = a.rank.findIndex((x, n) => x !== b.rank[n]); return a.rank[k] - b.rank[k] }).map((h) => h.i)
}
