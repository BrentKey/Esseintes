// A real price change touches some of a store's pieces, by a believable amount.
// Nearly the whole catalogue moving several times over in one read is a bad read
// (a feed briefly serving another currency: Kardo's jumped 90× for two days).
const FACTOR = 3
const SHARE = 0.6
const MIN_ITEMS = 5
/** How long a shift is held back before it's accepted as genuine. */
export const PRICE_HOLD_MS = 48 * 3_600_000

/** Whether most of a store's prices moved the same way by FACTOR or more since the last read. */
export function priceShock(items: { id: string; price: number }[], before: Map<string, { price: number; removed_at?: string | null }>): boolean {
  const pairs = items.flatMap((i) => {
    const prev = before.get(i.id)
    return prev && !prev.removed_at && prev.price > 0 && i.price > 0 ? [i.price / prev.price] : []
  })
  if (pairs.length < MIN_ITEMS) return false
  const up = pairs.filter((r) => r >= FACTOR).length
  const down = pairs.filter((r) => r <= 1 / FACTOR).length
  return Math.max(up, down) >= pairs.length * SHARE
}
