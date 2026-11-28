import { departmentOf } from '@shared/categories'
import type { Gender, StoreProfile } from '@shared/types'

/** Bump when the rules below change, so the next sync may retire what the old ones kept. */
export const PROFILE_VERSION = 4

// A store "has" men's or women's sections once they hold this many items; fewer
// is a gift guide or a one-off edit, not a department.
const MIN_SECTION_ITEMS = 5
// A family of product codes is learned once it has this many pieces, and only
// at a store whose own men's section names at least MIN_NAMED_MEN pieces.
const MIN_FAMILY = 10
const MIN_NAMED_MEN = 20
// The other families must be at least this well represented in the men's section.
const MEN_SHARE_ELSEWHERE = 0.25
const CODE_DEPARTMENTS = ['Clothing', 'Shoes']
const CODE_POSITIONS = 6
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
  /** The parts of the store's product code ("25p", "2d1", "zd0333"…), when it has one. */
  code: string[]
  /** In a section whose own name says men's ("Uomo"), the surest men's label. */
  namedMen: boolean
}

/**
 * The parts of a product code: the SKU, else a code ending the product's address
 * ("…-blue-25p_2d1_zd0333_sa0534_00_0780"). Only parts with a digit count.
 */
export function codeParts(handle: string, sku?: string | null): string[] {
  const tail = handle.split('-').pop() ?? ''
  const source = tail.split('_').length >= 3 ? tail.split('_') : (sku ?? '').split(/[-_\s/]+/)
  return source.length >= 3 ? source.map((p) => (/\d/.test(p) ? p.toLowerCase() : '')) : []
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
 *    Product codes: stores often build a line into every code (Boglioli's
 *    "…25p_2d1_zd0333…": men's lines start with 1, women's with 2). A family of
 *    codes (same position, same leading character) with many pieces and not
 *    one in the store's own named men's section, while the other families are
 *    well represented there, is a women's line, even where a menu files those
 *    pieces under a men's heading. Only the largest such family counts.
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
  const womenCode = womensCodeFamily(items)
  if (womenCode)
    for (const i of items) {
      if (!(i.gender === 'unknown' || (i.gender === 'men' && i.section === 'men')) || i.namedMen || SAYS_MEN.test(i.title)) continue
      if (!CODE_DEPARTMENTS.includes(departmentOf(i.category))) continue
      if (i.code[womenCode.position]?.startsWith(womenCode.lead)) i.gender = 'women'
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
    notForSale,
    womenCode: womenCode ? `part ${womenCode.position + 1} starting “${womenCode.lead}”` : null
  }
}

/** The family of product codes that marks women's pieces at this store, if one stands out. */
function womensCodeFamily(items: ProfileItem[]): { position: number; lead: string } | null {
  if (items.filter((i) => i.namedMen).length < MIN_NAMED_MEN) return null
  let best: { position: number; lead: string; size: number } | null = null
  for (let position = 0; position < CODE_POSITIONS; position++) {
    const families = new Map<string, { n: number; men: number }>()
    for (const i of items) {
      const part = i.code[position]
      if (!part) continue
      const f = families.get(part[0]) ?? families.set(part[0], { n: 0, men: 0 }).get(part[0])!
      f.n++
      if (i.namedMen) f.men++
    }
    const total = [...families.values()].reduce((a, f) => ({ n: a.n + f.n, men: a.men + f.men }), { n: 0, men: 0 })
    for (const [lead, f] of families) {
      const others = { n: total.n - f.n, men: total.men - f.men }
      if (f.n < MIN_FAMILY || f.men > 0 || !others.n || others.men / others.n < MEN_SHARE_ELSEWHERE) continue
      if (!best || f.n > best.size) best = { position, lead, size: f.n }
    }
  }
  return best && { position: best.position, lead: best.lead }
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
