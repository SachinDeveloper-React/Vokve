import type { ShopItem } from '../../types/models';

type Priced = Pick<ShopItem, 'price' | 'mrp' | 'coinPrice'> &
  Partial<Pick<ShopItem, 'mrpCoins'>>;

/**
 * How much is off the list price, as a whole percent — 0 when there is no
 * list price or it is not above the price. Rounded down, so "33% off" is
 * never more than the shop actually takes off.
 */
export function discountPercent(item: Priced): number {
  if (item.mrp === null || item.mrp <= item.price) return 0;
  return Math.floor(((item.mrp - item.price) / item.mrp) * 100);
}

/** The list price in paise less the price — 0 with no discount. */
export function savedPaise(item: Priced): number {
  return item.mrp !== null && item.mrp > item.price ? item.mrp - item.price : 0;
}

/**
 * The list price in coins, at the rate the item's own coin price was
 * worked out at — for a coins shop, where "₹1,199" struck through next to
 * "3,196 coins" would be comparing two different things. The server sends
 * it with the item (D-130); worked out here only for an older answer.
 */
export function mrpCoins(item: Priced): number | null {
  // The server's own figure (D-130) — the one the price breakdown adds up.
  if (item.mrpCoins !== undefined && item.mrpCoins !== null)
    return item.mrpCoins > item.coinPrice ? item.mrpCoins : null;
  if (item.mrp === null || item.mrp <= item.price || item.coinPrice <= 0)
    return null;
  return Math.round((item.coinPrice * item.mrp) / item.price);
}
