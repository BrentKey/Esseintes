import type { Gender } from '@shared/types'
import { departmentOf, WOMEN_ONLY_CATEGORIES } from '@shared/categories'

// Ordered: the first matching rule wins, so specific items come before the
// generic words they contain ("t-shirt" before "shirt", "sunglasses" before "glasses").
const CATEGORY_RULES: [string, RegExp][] = [
  ['Grooming', /\b(fragrances?|cologne|parfum|perfume|eau de|shampoo|conditioner|moisturi[sz]er|grooming|skincare|deodorant|shaving|razor|soap|body wash|hand cream|beard oil|candles?)\b/],
  ['Sunglasses', /\b(sunglass(es)?|sun ?glasses|shades)\b/],
  ['Glasses', /\b(optical|opticals|eyeglass(es)?|spectacles|frames?|glasses|eyewear|prescription|lens(es)?|blue ?light (lens(es)?|glasses|filter|blocking))\b/],
  ['Watches', /\b(watch(?! ?caps?)(es)?|wristwatch(es)?|timepieces?|chronograph)\b/],
  ['Jewellery', /\b(ring(?![- ]?spun)s?|signet|necklaces?|bracelets?|earrings?|pendants?|jewell?ery|cufflinks?|bangles?|tie ?(bar|clip)s?|brooch(es)?)\b/],
  ['Shoes', /\b(shoes?|sneakers?|trainers?|boots?|loafers?|sandals?|slides?|derbys?|brogues?|mules?|espadrilles?|footwear|slippers?|clogs?|moccasins?|oxfords? shoes?|monk ?straps?)\b/],
  ['Bags', /\b(bags?|carry-?alls?|backpacks?|totes?|holdalls?|duffle|duffel|briefcases?|rucksacks?|messenger|pouch(es)?|weekender|satchels?|crossbody|luggage|suitcases?)\b/],
  ['Ties & Pocket Squares', /\b(knit(ted)? ties?|silk ties?|neckties?|bow ?ties?)\b/],
  ['Hats & Caps', /\b((knit(ted)?|wool|woolen|woollen|cashmere|merino|ribbed) (caps?|hats?)|beanies?)\b/],
  ['Swimwear', /\b(swim|swimwear|swimsuits?|bathing ?suits?|swim ?shorts|board ?shorts|trunks swim)\b/],
  ['Underwear & Socks', /\b(socks?|boxers?|briefs|underwear|trunks|undershirts?|vest top|leg ?warmers?)\b/],
  ['Loungewear', /\b(pyjamas?|pajamas?|loungewear|robes?|dressing gown|nightwear|sleepwear)\b/],
  ['Shorts', /\b(shorts|bermudas?|half tights)\b/],
  ['Suits & Blazers', /\b(suits?|blazers?|sport ?coats?|tuxedos?|waistcoats?|tailoring|dinner jacket)\b/],
  ['Coats & Jackets', /\b(coats?|jackets?|parkas?|anoraks?|gilets?|bombers?|overcoats?|trench|puffers?|windbreakers?|shackets?|chore|outerwear|overjackets?|blousons?|harrington|peacoat|caban|raincoat|down vest|body ?warmer|sahariana|safari jacket|sahara)\b/],
  ['Sweats & Hoodies', /\b(hoodies?|hooded|sweatshirts?|sweats?|crewneck sweat|track ?tops?|zip[- ]?ups?|(half|quarter)[- ]?zip|fleece|\w*fleece)\b/],
  ['Polos', /\b(polos?(?! ?necks?)|polo shirts?|rugby)\b/],
  ['Knitwear', /\b(knit(?!(ted)? ties?\b)|knits|knitted(?! ties?\b)|knitwear|sweaters?|jumpers?|cardigans?|pullovers?|turtlenecks?|roll ?necks?|merino|cashmere crew|mock ?neck|crew ?necks?|v-?necks?)\b/],
  ['T-Shirts & Tops', /\b(t-?shirts?|tees?|tank|tanks|vests?|singlets?|base ?layers?|henleys?|longsleeves?|tops?|camisoles?|bodysuits?|jerseys?(?! (trousers?|pants|shorts|joggers?|shirts?|polos?|dress)))\b/],
  ['Shirts', /\b(shirts?|overshirts?|oxford|button[- ]?down|flannel|shirting)\b/],
  ['Jeans', /\b(jeans?|denim trousers|selvedge)\b/],
  ['Trousers', /\b(trousers?|pants|chinos?|joggers?|sweatpants|slacks|cargos?|fatigues?|bottoms|tights)\b/],
  ['Dresses & Skirts', /\b(dress|dresses|skirts?|blouses?|bras?|bikinis?|leggings|jumpsuits?|gowns?|tunics?|kaftans?)\b/],
  ['Hats & Caps', /\b(hats?|caps?|beanies?|beret|bucket hat|headwear|balaclavas?|fedora|flat cap|trapper|ear ?warmers?|earmuffs?)\b/],
  ['Belts', /\b(belts?|braces|suspenders)\b/],
  ['Wallets & Leather Goods', /\b(wallets?|card ?(holders?|cases?|wallets?)|billfolds?|coin (purse|pouch)|key ?(rings?|chains?|holders?|fobs?)|passport (holders?|covers?)|leather goods|small leather)\b/],
  ['Scarves & Gloves', /\b(scarf|scarves|snoods?|\w*gloves?|neck (warmers?|gaiters?|coolers?|clooers?)|mittens?|foulards?|shawls?|bandanas?|neckerchiefs?)\b/],
  ['Ties & Pocket Squares', /\b(ties?|bow ?ties?|neckties?|pocket squares?|cravats?)\b/],
  ['Home & Lifestyle', /\b(napkins?|table ?cloths?|tablelcoths?|table runners?|tea towels?|placemats?|coasters?|mugs?|cups?|books?|magazines?|issue \d+|printed (matter|goods)|posters?|prints?|blankets?|throws?|towels?|cushions?|homewares?|trays?|bowls?|plates?|vases?|carafes?|bottle openers?|glassware|ceramics?|incense|souvenirs?|kitchen|wine|bikes?|bicycles?|bar tape|playing cards|games?|stationery|notebooks?|pens?|objects?|decor|lighters?|ashtrays?|matches|match ?box(es)?|flasks?|tumblers?|set of \d|speedcups?)\b/],
  ['Other Accessories', /\b(umbrellas?|lanyards?|(arm |leg )?sleeves|patches|pins?|badges?|cleaning cloth|cases?|phone|airpods|keyrings?|sachets?)\b/]
]

// Item words in a title that beat the store's product type. Some stores file
// everything under one type (an eyewear brand calling its cases, cloths and
// lens sprays "sunglasses"), but the title names the actual thing.
const TITLE_OVERRIDES: [string, RegExp][] = [
  ['Wallets & Leather Goods', /\b(card ?(holders?|cases?|wallets?)|wallets?)\b/],
  // Deliberately narrow: "cloth" and "cord" are also fabrics ("Wool Cloth Jacket", "Cord Trousers").
  ['Other Accessories', /\b((?<!(brief|suit|pillow) ?)cases?|cleaners?|cleansers?|cleaning|(cleaning|lens|polishing|microfib(re|er)) cloths?|care kit|kits?|(spectacle|eyewear|glasses|sunglass(es)?) (cords?|chains?|straps?)|retainers?|refills?|lanyards?)\b/],
  ['Grooming', /\b(fragrances?|eau de (parfum|toilette)|cologne|perfumes?|candles?)\b/]
]

// Eyewear product types that mean sunglasses (Oliver Peoples and Akoni use "Sun").
const SUN_TYPE = /^(sun|sunwear|sun ?glass(es)?|sunglass(es)?|clip-? ?ons?|snow goggles?|goggles?)$/
const OPTICAL_TYPE = /\b(optical|opticals|optics?|rx|prescription|eyeglass(es)?|ophthalmic)\b/
// The only real difference between sunglasses and glasses is the lens.
const SUN_LENS = /\b(sun|solar|polari[sz]ed|tinted|photochromic|mirror(ed)? lens|gradient|g-?15|uv ?400|(grey|gray|green|brown|dark|smoke|blue|rose) lens(es)?|dark (grey|gray|green|brown)|solid (black|grey|gray|brown|green))\b/

/**
 * `extra` carries weaker hints (URL path, colourway names) that only settle
 * whether a frame is sun or optical.
 */
const ruleFor = (text: string) => {
  const t = normalize(text)
  return t ? (CATEGORY_RULES.find(([, re]) => re.test(t))?.[0] ?? null) : null
}

/** A category for a store's own collection name ("Running Pants", "shirts-men"), or null for catch-alls. */
export function collectionCategory(handle: string, title: string): string | null {
  const c = ruleFor(`${title} ${handle.replace(/-/g, ' ')}`)
  return c && c !== 'Other' && c !== 'Other Accessories' ? c : null
}

// Description words only settle garments and accessories; descriptions mention
// "prints", "books" and "home" too casually to trust for anything else.
const DESCRIPTION_DEPARTMENTS = ['Clothing', 'Shoes', 'Bags', 'Accessories']

/**
 * `extra` carries weaker hints (URL path, colourway names) that only settle
 * whether a frame is sun or optical. `storeCategory` is the category of the
 * most specific store collection the product sits in.
 */
export function classifyCategory(
  productType: string,
  title: string,
  tags: string[],
  extra = '',
  storeCategory: string | null = null,
  description = ''
): string {
  const pt = normalize(productType)
  if (SUN_TYPE.test(pt)) return 'Sunglasses'
  const t0 = normalize(title)
  // …unless the title also names a bag or shoe ("Chain Strap Bag", "Strap Sandal").
  if (!/\b(bags?|backpacks?|totes?|sandals?|shoes?|boots?|loafers?|sneakers?)\b/.test(t0))
    for (const [name, re] of TITLE_OVERRIDES) if (re.test(t0)) return name
  // The store's own category decides when the title is vague or misleading
  // ("…Block Print" trousers). A title naming a specific item still wins within
  // the same department (a "Shirt" in a store's "Tops"), and a wearable item in a
  // store's homeware/souvenir collection stays wearable. Eyewear always follows
  // the store's sun/optical sorting.
  if (storeCategory) {
    const fromTitle = ruleFor(title)
    const wearable = (c: string) => departmentOf(c) !== 'Lifestyle'
    const storeWins =
      ['Sunglasses', 'Glasses'].includes(storeCategory) ||
      !fromTitle ||
      !wearable(fromTitle) ||
      (wearable(storeCategory) && departmentOf(fromTitle) !== departmentOf(storeCategory))
    if (storeWins) return storeCategory
  }
  // Product type is the most deliberate signal, then the title, then the tags.
  let found = 'Other'
  for (const text of [productType, title, tags.join(' , ')]) {
    const t = normalize(text)
    if (!t) continue
    const hit = CATEGORY_RULES.find(([, re]) => re.test(t))
    if (hit) {
      found = hit[0]
      break
    }
  }
  if (found === 'Glasses' && !OPTICAL_TYPE.test(pt)) {
    const hints = normalize([title, tags.join(' '), extra.replace(/[-/]/g, ' ')].join(' '))
    if (SUN_LENS.test(hints) && !/\b(clear|demo|blue ?light|rx|optical)\b/.test(normalize(title))) return 'Sunglasses'
  }
  // A generic type like "Top" or "T-Shirt" shouldn't turn a named shirt into a tee.
  if (found === 'T-Shirts & Tops' && /\b(?<!t-?|sweat|over)shirts?\b/.test(t0) && !/\b(t-?shirts?|tees?)\b/.test(t0)) return 'Shirts'
  if (found === 'Other' && description) {
    const fromDescription = ruleFor(description.slice(0, 400))
    if (fromDescription && DESCRIPTION_DEPARTMENTS.includes(departmentOf(fromDescription))) return fromDescription
  }
  // A store's catch-all "Accessories" type is the last resort, not the first.
  if (found === 'Other' && /\baccessor(y|ies)\b/.test(normalize([productType, tags.join(' ')].join(' ')))) return 'Other Accessories'
  return found
}

// Plural forms only: "kid leather", "Beach Boy" and "baby alpaca" are adult items.
const KIDS = /\b(kids|boys|girls|children|childrens|juniors?|toddlers?|infants?|youth|little ones|bambin[oi]|enfants?)\b/

/** Children's clothing, which the app never collects. */
export function isKids(...texts: string[]): boolean {
  return KIDS.test(normalize(texts.join(' ').replace(/[-/]/g, ' ')))
}

// Words in store names that don't name the brand.
const STORE_FILLER = new Set(['the', 'and', 'of', 'a', 'an', 'kind', 'store', 'shop', 'official', 'online', 'web', 'site', 'company', 'studio', 'clothing'])

/**
 * A store's kids' line, named "Little", "Mini" or "Petit" plus the brand ("Little
 * Guise" at A Kind of Guise), as a test over a product's words. Null when the
 * store's name gives nothing to match.
 */
export function kidsLine(storeName: string): ((...texts: string[]) => boolean) | null {
  const words = normalize(storeName)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4 && !STORE_FILLER.has(w))
  if (!words.length) return null
  const line = new RegExp(`\\b(little|mini|petite?|piccol[oai]|kleine?|baby)\\s+(${words.join('|')})\\b`)
  return (...texts) => line.test(normalize(texts.join(' ').replace(/[-/]/g, ' ')))
}

const INSPIRED_BY =
  /\b(inspired by|based on|modell?ed (on|after)|adapted from|borrowed from|taken from|references?|referencing|reproduc\w*|recreat\w*|reinterpret\w*)\s+(\S+\s+){0,4}?(mens|womens)\b/g
const MEN = /\b(men|mens|man|male|menswear|homme|hommes|uomo|herren|him|gents?)\b/
const WOMEN = /\b(women|womens|wmns|woman|female|womenswear|ladies|lady|femme|femmes|donna|damen|her)\b/
const UNISEX = /\b(unisex|genderless|gender neutral|all gender|genderfluid)\b/

/**
 * Gender from the product's own words. Collection membership (the store's
 * men's/women's sections) is more reliable and wins when available.
 */
export function classifyGender(
  texts: { productType: string; title: string; tags: string[]; url: string; description?: string },
  category: string,
  collectionHint: Gender | null
): Gender {
  if (WOMEN_ONLY_CATEGORIES.includes(category)) return 'women'
  // Garments that are womenswear whatever section a store files them under.
  if (/\b(palazzo|culottes?|blouses?|camisoles?|kaftans?)\b/.test(normalize(texts.title))) return 'women'
  const titleText = normalize(texts.title)
  // An explicit "Women's ..." in the title beats a store filing it under men.
  if (WOMEN.test(titleText) && !MEN.test(titleText)) return 'women'
  if (MEN.test(titleText) && !WOMEN.test(titleText)) return 'men'
  // A title calling the piece unisex beats it being filed on one side's sections
  // ("Unisex Corduroy Shorts" listed under Women). Tags are too loose to do the same.
  if (UNISEX.test(titleText)) return 'unisex'
  // Found only in the store's men's or only its women's sections: that settles it
  // (BODE sells copies of men's pieces on its women's side, still typed "MENS").
  if (collectionHint === 'men' || collectionHint === 'women') return collectionHint
  // Otherwise the store's own product type ("WOMENS SWEATERS") is its most deliberate
  // label; tags are often messier (BODE tags women's pieces "MENS").
  const typeText = normalize(texts.productType)
  if (WOMEN.test(typeText) && !MEN.test(typeText)) return 'women'
  if (MEN.test(typeText) && !WOMEN.test(typeText)) return 'men'
  if (collectionHint) return collectionHint
  // Some stores only say it in the description ("… Men's Knitwear. Fall 2026.").
  // Only the possessive form counts: descriptions mention "her" or "women" casually.
  // A garment's history ("inspired by a men's swimsuit from the 1920s") says
  // nothing about who it's for, so those phrases are ignored.
  const d = (texts.description ?? '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(INSPIRED_BY, ' ')
  const mensDesc = /\bmens\b/.test(d)
  const womensDesc = /\bwomens\b/.test(d)
  if (mensDesc !== womensDesc) return mensDesc ? 'men' : 'women'

  let path = ''
  try {
    path = new URL(texts.url).pathname
  } catch {
    /* not a URL */
  }
  const t = normalize([texts.productType, texts.tags.join(' '), path.replace(/[-/]/g, ' ')].join(' '))
  if (UNISEX.test(t)) return 'unisex'
  const m = MEN.test(t)
  const w = WOMEN.test(t)
  if (m && w) return 'unisex'
  if (m) return 'men'
  if (w) return 'women'
  return 'unknown'
}

/** Classifies a store collection/category name as a men's or women's section. */
export function collectionGender(handle: string, title: string): 'men' | 'women' | null {
  const t = normalize(`${handle.replace(/-/g, ' ')} ${title}`)
  const m = MEN.test(t)
  const w = WOMEN.test(t)
  if (m === w) return null
  return m ? 'men' : 'women'
}

function normalize(s: string): string {
  return (s || '').toLowerCase().replace(/[’']/g, '').replace(/[_/|,()]+/g, ' ')
}

const SIZE_OPTION = /\b(size|sizes|waist|length|inseam|shoe|chest|collar|fit|taille|größe)\b/i

export function isSizeOption(name: string): boolean {
  return SIZE_OPTION.test(name) && !/\b(colou?r|style|material)\b/i.test(name)
}

const SIZE_ALIASES: Record<string, string> = {
  'EXTRA SMALL': 'XS', 'X-SMALL': 'XS', SMALL: 'S', MEDIUM: 'M', LARGE: 'L',
  'EXTRA LARGE': 'XL', 'X-LARGE': 'XL', 'XX-LARGE': 'XXL', '2XL': 'XXL', '3XL': 'XXXL',
  'ONE SIZE': 'OS', 'O/S': 'OS', ONESIZE: 'OS'
}

export function normalizeSize(label: string): string {
  const s = label.trim().toUpperCase().replace(/\s+/g, ' ')
  return SIZE_ALIASES[s] ?? s
}

/** True when a size label is one of the user's sizes, e.g. "32" matches "32 / Regular" or "32W". */
export function sizeMatches(label: string, mySizes: string[]): boolean {
  const s = normalizeSize(label)
  return mySizes.some((mine) => {
    const m = normalizeSize(mine)
    if (!m) return false
    if (s === m) return true
    const esc = m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`^${esc}(?![0-9.])`).test(s) || new RegExp(`(^|[ /(-])${esc}([ /)]|$)`).test(s)
  })
}
