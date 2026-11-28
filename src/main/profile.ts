import { departmentOf } from '@shared/categories'
import type { Gender, StoreProfile } from '@shared/types'

/** Bump when the rules below change, so the next sync may retire what the old ones kept. */
export const PROFILE_VERSION = 3

// A store "has" men's or women's sections once they hold this many items; fewer
// is a gift guide or a one-off edit, not a department.
const MIN_SECTION_ITEMS = 5
// A category's men's sizing is known once this many men's-section pieces in it have numeric sizes.
const MIN_SIZED_REFERENCE = 8
// A size is typical of the men's pieces when at least this share of them come in it.
const TYPICAL_SHARE = 0.2
// Garments where men's and women's numbering tell them apart (EU tailoring 44–58 vs 36–44).
// Not shoes: a men's store's small sizes are legitimately rare.
const SIZED_DEPARTMENTS = ['Clothing']
// European tailoring sizes (even, 34–64). Waist (28–36) and collar (37–46) sizes
// are other systems: comparing across them says nothing about who a piece is for.
const EU_SIZE = (s: string) => /^\d{2}$/.test(s) && Number(s) % 2 === 0 && Number(s) >= 34 && Number(s) <= 64
const SAYS_MEN = /\b(men|mens|man|men’s|men's|uomo|homme)\b/i

export interface ProfileItem {
  /** Gender from the product's own words and sections (see classifyGender). */
  gender: Gender
  category: string
  /** Which of the store's men's/women's sections the item was found in. */
  section: Gender | null
  title: string
  /** The piece without its colour ("rhein flare pant"), shared by its other colourways; '' when the title names no colour. */
  model: string
  /** Size labels, for comparing against the store's men's sizing. */
  sizes: string[]
}

/**
 * Decides how a store is read and settles the items its sections and words
 * leave unlabelled. The most reliable signal wins:
 *
 * 1. The store's own men's and women's sections, found by name or by the menu
 *    heading they sit under, are applied by the store's reader. Here, a store
 *    whose men's section holds nearly everything and that has no women's side
 *    is signalling that the clothing and shoes left outside it are womenswear.
 *    Items outside every section otherwise stay unlabelled: at stores divided
 *    both ways they're usually unisex (eyewear, accessories, home goods).
 *    An unlabelled piece whose other colourways all sit in the same side's
 *    sections is that side's too ("Rhein Flare Pant in Burnt Sienna Suede"
 *    when the Ivory one is under Women › Pants).
 *    A garment whose sizes mostly fall outside those typical of the store's
 *    men's pieces in the same category is women's, even inside a broad men's
 *    section: Boglioli files its women's blazers (36–44) in sections its menu
 *    puts under "Man", where the men's blazers run 46–58. Each store's own
 *    men's sizing is the yardstick, so men's suits in US 36–46 at a store that
 *    sells them that way aren't affected, and shirts (collar 37–46 against
 *    women's 38–42) overlap and stay as they are.
 * 2. A store whose labelled items are almost all one gender sells to that
 *    gender; its unlabelled items follow.
 * 3. Otherwise only each product's own words, which are already applied.
 *
 * Mutates `gender` on the items it settles.
 */
export function profileStore(items: ProfileItem[], notForSale: number): StoreProfile {
  const count = (s: Gender) => items.filter((i) => i.section === s).length
  const inMen = count('men')
  const inWomen = count('women')
  const inBoth = count('unisex')
  const inNeither = items.length - inMen - inWomen - inBoth
  const hasMen = inMen + inBoth >= MIN_SECTION_ITEMS
  const hasWomen = inWomen + inBoth >= MIN_SECTION_ITEMS

  const menDepartments = hasMen && inWomen + inBoth === 0 && (inMen + inBoth) / Math.max(1, items.length) >= 0.85 ? ['Clothing', 'Shoes'] : []
  // What the store's sections say about each piece, across its colourways.
  // Only true colourways count: a store listing the same name twice ("AuraLite
  // T-Shirt" in its men's and women's lines) has two pieces, not two colours.
  const byModel = new Map<string, ProfileItem[]>()
  for (const i of items) if (i.model) (byModel.get(i.model) ?? byModel.set(i.model, []).get(i.model)!).push(i)
  for (const i of items) {
    if (i.gender !== 'unknown' || i.section || !i.model) continue
    const siblings = byModel.get(i.model)!.filter((o) => o !== i)
    if (siblings.some((o) => o.title === i.title)) continue
    const side = new Set(siblings.map((o) => o.section).filter((g): g is Gender => !!g))
    if (side.size === 1 && !side.has('unisex')) i.gender = [...side][0]
  }
  // The sizes typical of each category's men's-section pieces.
  // A piece's sizes when all of them are European tailoring sizes.
  const numeric = (sizes: string[]) => {
    const all = [...new Set(sizes.map((s) => s.trim()).filter((s) => /^\d/.test(s)))]
    return all.length && all.every(EU_SIZE) ? all : []
  }
  const reference = new Map<string, { counts: Map<string, number>; pieces: number }>()
  for (const i of items) {
    if (i.section !== 'men' || !SIZED_DEPARTMENTS.includes(departmentOf(i.category))) continue
    const sized = numeric(i.sizes)
    if (!sized.length) continue
    const ref = reference.get(i.category) ?? reference.set(i.category, { counts: new Map(), pieces: 0 }).get(i.category)!
    ref.pieces++
    for (const s of sized) ref.counts.set(s, (ref.counts.get(s) ?? 0) + 1)
  }
  for (const i of items) {
    if (!(i.gender === 'unknown' || (i.gender === 'men' && i.section === 'men')) || (i.section && i.section !== 'men') || SAYS_MEN.test(i.title)) continue
    const ref = reference.get(i.category)
    const sized = numeric(i.sizes)
    if (!ref || ref.pieces < MIN_SIZED_REFERENCE || !sized.length) continue
    // Women's is smaller: most of the piece's sizes below every size typical of the men's.
    const typical = [...ref.counts].filter(([, n]) => n >= ref.pieces * TYPICAL_SHARE).map(([s]) => Number(s))
    if (typical.length < 3) continue
    const smallest = Math.min(...typical)
    // One size left (the rest sold through) only counts when it's well below: 40 against 46.
    const below = sized.length === 1 ? Number(sized[0]) <= smallest - 4 : sized.filter((s) => Number(s) < smallest).length > sized.length / 2
    if (below) i.gender = 'women'
  }
  for (const i of items)
    if (i.gender === 'unknown' && !i.section && menDepartments.includes(departmentOf(i.category))) i.gender = 'women'

  const storeGender = inferStoreGender(items.map((i) => i.gender))
  if (storeGender) for (const i of items) if (i.gender === 'unknown') i.gender = storeGender

  return {
    version: PROFILE_VERSION,
    source: hasMen || hasWomen ? 'sections' : storeGender ? 'single' : 'words',
    inMen,
    inWomen,
    inBoth,
    inNeither,
    menDepartments,
    storeGender,
    notForSale
  }
}

/**
 * A store whose labelled items are overwhelmingly one gender (a menswear
 * brand, say) is treated as that gender for items it doesn't label.
 */
function inferStoreGender(genders: string[]): 'men' | 'women' | null {
  const men = genders.filter((g) => g === 'men').length
  const women = genders.filter((g) => g === 'women').length
  const labelled = men + women
  // A handful of labelled items isn't enough to judge a whole store (Our Legacy
  // labelled a few women's pieces and left its menswear unmarked).
  if (labelled < Math.max(5, genders.length * 0.3)) return null
  if (men / labelled >= 0.9) return 'men'
  if (women / labelled >= 0.9) return 'women'
  return null
}
