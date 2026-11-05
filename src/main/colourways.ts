import type { Colorway, ProductFacts } from '@shared/types'

// Some stores list each colour of a piece separately, yet show every sibling
// colour on each listing as well, so that shoppers can cross between them
// (five listings of a jacket, each offering the same five colours). Read
// naively, that's 25 colours. Each listing's own code (its SKU) says which
// colour it really is; colours another listing owns come off the others.

interface Listing {
  modelKey: string
  sku?: string | null
  colors: Colorway[]
  colorLabel: string | null
  details?: ProductFacts
}

const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** The colour's words without fabric or season codes: "CORD14 BLACK" and "CORD21 BLACK" are both "black". */
const colourWords = (name: string) =>
  name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !/\d/.test(w))
    .join(' ')

/** The one colour named in a listing's code, longest match first; null if none or unclear. */
function ownColour(item: Listing): string | null {
  const code = squash(item.sku ?? '')
  if (!code) return null
  const names = item.colors.map((c) => c.name).sort((a, b) => squash(b).length - squash(a).length)
  const hit = names.find((n) => squash(n).length >= 2 && code.includes(squash(n)))
  if (!hit) return null
  return names.filter((n) => squash(n).length === squash(hit).length && code.includes(squash(n))).length === 1 ? hit : null
}

/** Gives each colour to one listing, across listings of the same piece. Mutates the listings. */
export function settleColourways<T extends Listing>(items: T[]) {
  const byModel = new Map<string, T[]>()
  for (const i of items) (byModel.get(i.modelKey) ?? byModel.set(i.modelKey, []).get(i.modelKey)!).push(i)
  for (const listings of byModel.values()) {
    const offering = listings.filter((l) => l.colors.length > 1)
    if (listings.length < 2 || !offering.length) continue
    const owners = new Map<T, string>()
    for (const l of offering) {
      const own = ownColour(l)
      if (own) owners.set(l, own)
    }
    const taken = new Set<string>()
    for (const c of owners.values()) taken.add(squash(c)).add(colourWords(c))
    const claimed = new Set<string>()
    for (const l of offering) {
      const own = owners.get(l)
      l.colors = l.colors.filter((c) => {
        if (c.name === own) return true
        // Owned by another listing, or already kept on one: a colour appears once.
        if (taken.has(squash(c.name)) || (colourWords(c.name) && taken.has(colourWords(c.name))) || claimed.has(squash(c.name))) return false
        claimed.add(squash(c.name))
        return true
      })
      if (l.colors.length > 1) continue
      const name = own ?? l.colors[0]?.name ?? null
      l.colors = []
      if (name) {
        l.colorLabel = name
        if (l.details) l.details = { ...l.details, colour: name }
      }
    }
  }
}
