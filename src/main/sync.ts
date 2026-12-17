import type { Gender, Size, Store, SyncStatus, SyncStoreResult } from '@shared/types'
import { adss } from './adapters/adss'
import { auralee } from './adapters/auralee'
import { pageReading, takePendingReads } from './adapters/gentle'
import { depict } from './adapters/depict'
import { ebisumart } from './adapters/ebisumart'
import { generic } from './adapters/generic'
import { shopify } from './adapters/shopify'
import type { Adapter, RawProduct } from './adapters/types'
import { woocommerce } from './adapters/woocommerce'
import { type NewAlert, wishlistAlerts } from './alerts'
import { brandResolver } from './brands'
import { settleColourways } from './colourways'
import { classifyCategory, classifyGender, isKids, kidsLine } from './classify'
import { colourName, describe } from './details'
import * as db from './db'
import { codeParts, PROFILE_VERSION, profileStore } from './profile'
import { applyRules, groupKey } from './review'
import { HttpError, mapLimit } from './http'
import { refreshRates } from './currency'
import { PRICE_HOLD_MS, priceShock } from './pricecheck'
import { detectPromotions } from './promotions'

const ADAPTERS: Adapter[] = [auralee, shopify, woocommerce, depict, adss, ebisumart, generic]
// Different stores are read side by side; each store's own pace is unchanged.
const STORE_CONCURRENCY = 5
const PAGE_READ_CONCURRENCY = 3
// Listings that aren't things you'd buy on their own: gift cards, shipping
// add-ons, and lens upgrades that eyewear stores list as separate products.
// Listings that aren't for sale at all: lookbook pages ("Resort 21 Look 8", typed
// "Lookbook") and placeholders priced at something like $9,999,999,999.
const LOOKBOOK = /\blook ?books?/i
const LOOK_TITLE = /^(\S+\s+){0,4}look \d+$/i
const PLACEHOLDER_PRICE = 10_000_000
const notForSale = (raw: RawProduct) =>
  raw.price >= PLACEHOLDER_PRICE || LOOKBOOK.test(raw.productType) || LOOK_TITLE.test(raw.title.trim())
// Stores' own test listings ("TEST060", "Testing Bucket Hat").
const TEST_LISTING = /^(test\d*|testing\b.*)$/i
const NOT_A_PRODUCT = /\b(gift ?cards?|e-?gift|gift ?vouchers?|gift ?certificates?|shipping protection|route package protection|prescription lens(es)?|custom lens(es)?|lens (upgrade|option)s?|blue light filter lens(es)?|rox_lens)\b/i

let status: SyncStatus = { running: false, currentStore: null, completed: 0, total: 0, lastRunAt: null, results: [] }
let listener: (s: SyncStatus) => void = () => {}
let alertListener: (alerts: NewAlert[]) => void = () => {}

export function onStatus(fn: (s: SyncStatus) => void) {
  listener = fn
}

/** Called once per sync run with any new wishlist alerts. */
export function onAlerts(fn: (alerts: NewAlert[]) => void) {
  alertListener = fn
}

export function getStatus(): SyncStatus {
  return status
}

function emit(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch }
  listener(status)
}

export async function detectPlatform(base: string): Promise<Adapter> {
  for (const a of ADAPTERS) if (await a.detect(base)) return a
  return generic
}

async function syncStore(store: Store, alerts: NewAlert[], pages: 'defer' | 'cached' = 'defer'): Promise<SyncStoreResult> {
  const result: SyncStoreResult = { storeId: store.id, storeName: store.name, added: 0, updated: 0, removed: 0, priceDrops: 0, error: null }
  try {
    // Stores on the generic fallback are re-checked, so they move to a dedicated reader once one exists.
    const known = store.platform && store.platform !== 'generic' ? ADAPTERS.find((a) => a.platform === store.platform) : undefined
    const adapter = known ?? (await detectPlatform(store.url))
    if (adapter.platform !== store.platform) db.updateStore(store.id, { platform: adapter.platform })

    const fetched = await pageReading.run({ mode: pages, storeId: store.id }, () => adapter.fetchAll(store.url, () => {}))
    if (!fetched.products.length) throw new Error('No products found. The store may be empty, or it may block automated access.')
    const existing = db.existingProducts(store.id)
    const liveBefore = [...existing.values()].filter((r) => !r.removed_at).length
    const initial = existing.size === 0
    // A different catalogue (e.g. switching to a store's English/US version) can
    // carry different prices; that's not a markdown, so skip drop detection once.
    const sourceChanged = !!fetched.source && store.source !== fetched.source
    const currency = fetched.currency ?? store.currency ?? 'USD'
    const settings = db.getSettings()
    const favorites = db.favoriteSizes()
    const storeAlerts: NewAlert[] = []

    // Classify everything first so the store's overall mix can inform unlabelled items.
    const kidsLineOf = kidsLine(store.name)
    const listed = fetched.products.filter(
      (raw) =>
        !NOT_A_PRODUCT.test(`${raw.productType} ${raw.title}`) &&
        !TEST_LISTING.test(raw.title.trim()) &&
        // Listings without a single photo are placeholders or spare parts.
        raw.images.length > 0 &&
        // Children's lines are never collected.
        !raw.kids &&
        !isKids(raw.title, raw.productType, raw.tags.join(' '), urlPath(raw.url)) &&
        !kidsLineOf?.(raw.title, raw.productType, raw.tags.join(' '), urlPath(raw.url))
    )
    // Lookbook pages and placeholders are only offered at review, in a group of their own.
    const products = listed.filter((raw) => !notForSale(raw))
    const lookbook = listed.filter(notForSale)
    // A store moved to another reader may identify products differently; the same
    // web address is the same product, so it keeps its history and saved state.
    const byUrl = new Map([...existing.values()].map((r) => [r.url as string, r.external_id as string]))
    for (const raw of products) {
      if (existing.has(`${store.id}:${raw.externalId}`)) continue
      const known = byUrl.get(raw.url)
      if (known) raw.externalId = known
    }
    const brandOf = brandResolver(store.name, products.map((p) => p.brand))
    const byId = new Map<string, Omit<db.StoredProductInput, 'position'>>()
    for (const raw of products) {
      const id = `${store.id}:${raw.externalId}`
      if (!byId.has(id)) byId.set(id, toStored(store, raw, id, currency, brandOf(raw.brand)))
    }
    // The store's own structure settles what the products' words leave open (see profile.ts).
    const rawById = new Map(products.map((r) => [`${store.id}:${r.externalId}`, r]))
    const items = [...byId.entries()].map(([id, p]) => ({ p, gender: p.gender as Gender, category: p.category, section: rawById.get(id)!.collectionGender, title: p.title, model: pieceOf(p.title), code: codeParts(rawById.get(id)!.handle, rawById.get(id)!.sku), namedMen: !!rawById.get(id)!.menByName }))
    const profile = profileStore(items, lookbook.length)
    for (const i of items) i.p.gender = i.gender
    const storeGender = profile.storeGender
    db.updateStore(store.id, { gender: storeGender ?? 'mixed' })
    const grouped: db.ReviewInput[] = [...byId.values()].map((p) => ({ ...p, groupKey: groupKey(p.gender as Gender, p.category) }))
    for (const raw of lookbook) {
      const id = `${store.id}:${raw.externalId}`
      if (!byId.has(id)) grouped.push({ ...toStored(store, raw, id, currency, brandOf(raw.brand)), groupKey: groupKey('notForSale', '') })
    }

    settleColourways(grouped)

    // A new store's first read is held for the user to review; nothing reaches the feed yet.
    if (store.review) {
      db.holdForReview(store.id, grouped)
      db.updateStore(store.id, { review: 'ready', lastSyncedAt: new Date().toISOString(), lastError: null, currency, scope: settings.gender, source: fetched.source ?? null, profile })
      return result
    }

    // A reviewed store keeps what the user chose; others keep the user's department.
    let wanted: db.ReviewInput[]
    if (store.rules) {
      const applied = applyRules(grouped, store.rules, settings)
      wanted = applied.kept
      db.updateStore(store.id, { newGroups: applied.newGroups })
    } else {
      const unwanted = settings.gender === 'men' ? 'women' : settings.gender === 'women' ? 'men' : null
      wanted = grouped.filter((p) => !p.groupKey.startsWith('notForSale') && p.gender !== unwanted)
    }
    // A read where most prices jumped together is held back: pieces keep their last
    // good price, and new ones wait for the next read. If it lasts, it's genuine.
    const shocked = priceShock(wanted, existing)
    const holdingSince = shocked ? (store.priceHold ?? new Date().toISOString()) : null
    if (holdingSince !== store.priceHold) db.updateStore(store.id, { priceHold: holdingSince })
    if (holdingSince && Date.now() - new Date(holdingSince).getTime() < PRICE_HOLD_MS) {
      wanted = wanted.flatMap((p) => {
        const prev = existing.get(p.id)
        return prev ? [{ ...p, price: prev.price, compareAtPrice: prev.compare_at_price, currency: prev.currency }] : []
      })
    }
    const seen = new Set<string>()

    db.transaction(() => {
      for (const stored of wanted) {
        const id = stored.id
        seen.add(id)
        const prev = existing.get(id)
        const next = { ...stored, position: seen.size }
        const { priceDropped } = db.upsertProduct(next, initial, prev, sourceChanged || shocked)
        // Restocks are judged against the size saved with the item, else the user's sizes.
        if (prev && favorites.has(id)) {
          const size = favorites.get(id)
          storeAlerts.push(...wishlistAlerts(prev, next, size ? [size] : settings.mySizes, db.formatPrice))
        }
        if (!prev) result.added++
        else result.updated++
        if (priceDropped) result.priceDrops++
      }

      // Only retire products when we trust the fetch was complete; a partial
      // response (rate limit, outage) shouldn't wipe out the catalogue. A
      // department change legitimately shrinks it, so skip the check then.
      // New gender rules (a changed profile version) can too.
      const scopeChanged = store.scope !== settings.gender || store.profile?.version !== PROFILE_VERSION
      const plausible = scopeChanged || seen.size >= liveBefore * 0.5
      if (fetched.complete && plausible) {
        const gone = [...existing.entries()].filter(([id, r]) => !seen.has(id) && !r.removed_at).map(([id]) => id)
        db.markRemoved(gone)
        result.removed = gone.length
      }
      db.insertAlerts(storeAlerts)
    })
    alerts.push(...storeAlerts)

    try {
      // A sale announced only for the other department isn't one for the user.
      const otherSide = settings.gender === 'men' ? 'women' : settings.gender === 'women' ? 'men' : null
      db.replaceDetectedPromotions(store.id, await detectPromotions(store.url, otherSide))
    } catch {
      /* homepage unreachable: keep previous promotions */
    }
    db.updateStore(store.id, { lastSyncedAt: new Date().toISOString(), lastError: null, currency, scope: settings.gender, source: fetched.source ?? null, profile })
  } catch (e) {
    result.error = readableError(e)
    db.updateStore(store.id, { lastError: result.error })
  }
  return result
}

const urlPath = (url: string) => {
  try {
    return new URL(url).pathname
  } catch {
    return ''
  }
}

// Separators stores put between a model and its colour: "Slip On – Black", "Cord Trousers #Olive".
const COLOUR_SUFFIX = /^(.*?\S)\s*(?:#\s*|\s[–—-]\s+)([^–—#]{1,32})$/

/** Splits "Staples Slip On – Black" into the model ("staples slip on") and colour ("Black"). */
export function modelOf(title: string): { base: string; colour: string | null } {
  const t = title.replace(/\s+/g, ' ').trim()
  const m = t.match(COLOUR_SUFFIX)
  const base = (m ? m[1] : t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  return { base, colour: m ? m[2].trim() : null }
}

/**
 * The piece a title names when the title also names a colour: "Rhein Pant in
 * Black Nappa Leather" and "Solid Track Pant - Midnight" give "rhein pant" and
 * "solid track pant". Titles without a colour give '' (they aren't colourways).
 */
function pieceOf(title: string): string {
  const { base, colour } = modelOf(title)
  if (colour) return base
  const m = base.match(/^(\S+ \S+(?: \S+)*?) in \S/)
  return m ? m[1] : ''
}

/** Folds "54-17RX"-style prescription duplicates into the plain size. */
function foldRxSizes(sizes: Size[]): Size[] {
  const out = new Map<string, boolean>()
  for (const s of sizes) {
    const label = s.label.replace(/\s*[-/]?\s*RX$/i, '').trim()
    if (label) out.set(label, (out.get(label) ?? false) || s.available)
  }
  return [...out].map(([label, available]) => ({ label, available }))
}

function toStored(store: Store, raw: RawProduct, id: string, currency: string, brand: string): Omit<db.StoredProductInput, 'position'> {
  const { base, colour } = modelOf(raw.title)
  // The colour a piece comes in: its one colour option, else as its title names it
  // ("Slip On – Black", "Macca Shirt in Old Rose"), when those words are only a colour.
  const inColour = raw.title.match(/^\S+ \S+(?: \S+)*? in (\S.{1,40})$/)?.[1] ?? null
  const { text: description, facts } = describe(raw.descriptionHtml, raw.colour ?? colourName(colour) ?? colourName(inColour))
  const category = classifyCategory(
    raw.productType,
    raw.title,
    raw.tags,
    [urlPath(raw.url), ...(raw.colors ?? []).map((c) => c.name)].join(' '),
    raw.storeCategory ?? null,
    description
  )
  const gender = classifyGender(
    { productType: raw.productType, title: raw.title, tags: raw.tags, url: raw.url, description },
    category,
    raw.collectionGender
  )
  return {
    id,
    storeId: store.id,
    externalId: raw.externalId,
    title: raw.title,
    brand,
    description,
    url: raw.url,
    productType: raw.productType,
    tags: raw.tags,
    category,
    gender,
    images: raw.images,
    price: raw.price,
    compareAtPrice: raw.compareAtPrice,
    currency: raw.currency ?? currency,
    sizes: foldRxSizes(raw.sizes),
    sku: raw.sku ?? null,
    colors: raw.colors ?? [],
    modelKey: `${store.id}|${category}|${gender}|${base}`,
    colorLabel: colour,
    details: facts,
    available: raw.available
  }
}

// Requests made while a sync is running are queued; null means "all stores".
let queued: Set<number> | null | undefined

// What a store's failed read means, in words; the pieces it had stay as they were.
const HTTP_MEANING: Record<number, string> = {
  402: 'This shop is closed or paused (its online store isn’t active). Its pieces stay as they were.',
  403: 'The store refused the request (it may block automated reading). Its pieces stay as they were.',
  404: 'The store’s product listing wasn’t found; the shop may have moved or closed. Its pieces stay as they were.',
  429: 'The store asked for fewer requests; it will be read again at the next refresh. Its pieces stay as they were.',
  500: 'The store’s site had an error. Its pieces stay as they were; it will be tried again at the next refresh.',
  502: 'The store’s site is down. Its pieces stay as they were; it will be tried again at the next refresh.',
  503: 'The store’s site is down (often for maintenance). Its pieces stay as they were; it will be tried again at the next refresh.',
  504: 'The store’s site didn’t answer in time. Its pieces stay as they were; it will be tried again at the next refresh.'
}

function readableError(e: unknown): string {
  if (e instanceof HttpError) return HTTP_MEANING[e.status] ?? `The store’s site answered with an error (HTTP ${e.status}). Its pieces stay as they were.`
  const msg = e instanceof Error ? e.message : String(e)
  if (/ENOTFOUND|ERR_NAME_NOT_RESOLVED|getaddrinfo/i.test(msg)) return 'The store’s web address no longer resolves; the site may be gone. Its pieces stay as they were.'
  if (/timeout|timed out|aborted/i.test(msg)) return 'The store’s site didn’t answer in time. Its pieces stay as they were; it will be tried again at the next refresh.'
  return msg
}

/**
 * At launch, reads only stores not updated within the refresh interval (a store
 * whose last read failed counts as stale). With automatic refresh off, reads all.
 */
export async function runStaleSync(): Promise<void> {
  const hours = db.getSettings().refreshHours
  const stores = db.listStores().filter((s) => s.enabled)
  const cutoff = Date.now() - hours * 3_600_000
  const stale = stores.filter((s) => hours <= 0 || !s.lastSyncedAt || new Date(s.lastSyncedAt).getTime() < cutoff)
  if (stale.length === stores.length) return runSync()
  // Show when the stores were last read, even though nothing is read now.
  const latest = stores.map((s) => s.lastSyncedAt).filter((t): t is string => !!t).sort().pop() ?? null
  emit({ lastRunAt: latest })
  if (stale.length) await runSync(undefined, new Set(stale.map((s) => s.id)))
}

/**
 * Reads one store, the given set of stores, or (with neither) every enabled store.
 * Catalogues come first; slow product-page reading (photos, sizes at shops that
 * only show them on product pages) runs afterwards, then the stores it touched
 * are quickly re-read so the new details show. `pages: 'cached'` is that re-read.
 */
export async function runSync(storeId?: number, only?: Set<number>, pages: 'defer' | 'cached' = 'defer'): Promise<void> {
  if (status.running) {
    if (storeId == null) queued = null
    else if (queued !== null) (queued ??= new Set()).add(storeId)
    return
  }
  // A store waiting for review has been read; it isn't read again until the user saves.
  const stores = db
    .listStores()
    .filter((s) => s.enabled && s.review !== 'ready' && (storeId == null || s.id === storeId) && (!only || only.has(s.id)))
  if (!stores.length) return
  emit({ running: true, completed: 0, total: stores.length, currentStore: stores[0].name, results: [] })
  await refreshRates()
  const results: SyncStoreResult[] = []
  const alerts: NewAlert[] = []
  await mapLimit(stores, STORE_CONCURRENCY, async (store) => {
    emit({ currentStore: store.name })
    results.push(await syncStore(store, alerts, pages))
    emit({ completed: results.length, results: [...results] })
  })
  db.purgeOldRemoved()
  emit({ running: false, currentStore: null, lastRunAt: new Date().toISOString() })
  if (alerts.length) alertListener(alerts)

  // Product pages queued during the sync, read now at each store's usual pace.
  const reads = takePendingReads()
  if (reads.length) {
    const byStore = new Map<number, (() => Promise<number>)[]>()
    for (const r of reads) byStore.set(r.storeId, [...(byStore.get(r.storeId) ?? []), r.run])
    const touched = new Set<number>()
    await mapLimit([...byStore], PAGE_READ_CONCURRENCY, async ([id, runs]) => {
      for (const run of runs) if ((await run()) > 0) touched.add(id)
    })
    if (touched.size && queued === undefined) await runSync(undefined, touched, 'cached')
  }

  const next = queued
  queued = undefined
  if (next === null) await runSync()
  else if (next) for (const id of next) await runSync(id)
}
