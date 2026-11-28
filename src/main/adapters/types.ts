import type { Colorway, Gender, Platform, Size } from '@shared/types'

/** A product as read from a store, before classification and storage. */
export interface RawProduct {
  externalId: string
  handle: string
  title: string
  brand: string
  descriptionHtml: string
  url: string
  productType: string
  tags: string[]
  images: string[]
  price: number
  compareAtPrice: number | null
  currency: string | null
  sizes: Size[]
  /** Colour options; empty when the product comes in one colour. */
  colors: Colorway[]
  /** The colour's name when the product comes in just one (from a single colour option). */
  colour?: string | null
  /** The store's code for the listing, which often names its colour. */
  sku?: string | null
  /** Found in a section whose own name says men's ("Uomo"), not just filed under a men's menu heading. */
  menByName?: boolean
  available: boolean
  /** Gender implied by the store collection the product was found in. */
  collectionGender: Gender | null
  /** Found in the store's kids' collection. */
  kids?: boolean
  /** Category of the most specific store collection the product is in. */
  storeCategory?: string | null
}

export interface FetchResult {
  products: RawProduct[]
  currency: string | null
  /** False when the catalogue may be incomplete; removals are skipped then. */
  complete: boolean
  /** Where the catalogue was read from (e.g. a store's /en-us version). */
  source?: string
}

export interface Adapter {
  platform: Platform
  detect(base: string): Promise<boolean>
  fetchAll(base: string, onProgress: (count: number) => void): Promise<FetchResult>
}
