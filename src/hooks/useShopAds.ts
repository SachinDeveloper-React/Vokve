import { useEffect, useState } from 'react';
import { shopApi } from '../services/api/endpoints';
import type { ShopAdsQuery } from '../services/api/contracts';
import type { ShopAds } from '../types/models';

/**
 * The sponsored products for one place in the shop (D-130) — the front, a
 * list, a search — read when the place changes and never kept: an ad is
 * only worth showing while it is live, and the server decides that.
 *
 * Null while the read is out, after it fails, or with `query` null (a
 * search with nothing typed yet). A failed read shows no ads rather than
 * an error: nobody is waiting for an advert. A new `refreshKey` — the
 * shop's pull-to-refresh — reads them again.
 */
export function useShopAds(
  query: ShopAdsQuery | null,
  refreshKey?: string | number | null,
): ShopAds | null {
  const [ads, setAds] = useState<ShopAds | null>(null);
  const placement = query?.placement ?? null;
  const department = query?.department;
  const category = query?.category;
  const q = query?.q;

  useEffect(() => {
    if (!placement) {
      setAds(null);
      return undefined;
    }
    let cancelled = false;
    shopApi
      .ads({ placement, department, category, q })
      .then(result => {
        if (!cancelled) setAds(result);
      })
      .catch(() => {
        if (!cancelled) setAds(null);
      });
    return () => {
      cancelled = true;
    };
  }, [placement, department, category, q, refreshKey]);

  return ads;
}
