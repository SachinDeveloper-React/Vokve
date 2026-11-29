import { contentApi } from '../services/api/endpoints';
import { useCallback, useSyncExternalStore } from 'react';
import type {
  CampaignBanner,
  CampaignPlacement,
  ContentTip,
  ContentTopic,
  ReferralCard,
  ReferralScreen,
} from '../types/models';
import { todayIso } from '../utils/date';
import { useServerRead } from './useServerRead';

/**
 * The day's tip for one place in the app (`GET /content/tips/:topic`), or
 * null while it is on its way or could not be had — a tip is never worth a
 * spinner or an error, so a card waiting for one simply is not drawn.
 */
export function useTip(topic: ContentTopic): ContentTip | null {
  return useServerRead(`tip:${topic}:${todayIso()}`, () =>
    contentApi.tip(topic),
  ).data;
}

/**
 * This screen's invite card (`GET /content/referral-cards`), or null where
 * the operator has not put one here — in which case nothing is drawn.
 *
 * Every screen reads the same answer under the same key, so the ten screens
 * that can carry a card share one request and one cached copy: the key is
 * the day, not the screen. Like a tip, a promo is never worth a spinner or
 * an error message, so a card still on its way is simply absent.
 */
export function useReferralCard(screen: ReferralScreen): ReferralCard | null {
  const { data } = useServerRead(`referral-cards:${todayIso()}`, () =>
    contentApi.referralCards(),
  );
  return data?.cards[screen] ?? null;
}

/**
 * The banners closed on this device since it started, so a closed one goes
 * at once — from every screen — rather than when the next read comes back
 * without it. The server is told too, and never sends it again.
 */
const closedBanners = new Set<string>();
const closedListeners = new Set<() => void>();
const subscribeClosed = (listener: () => void) => {
  closedListeners.add(listener);
  return () => closedListeners.delete(listener);
};
let closedVersion = 0;

/**
 * This place's campaign banner (`GET /content/campaign-banners`, RULES M13),
 * or null — the usual answer, which draws nothing.
 *
 * Read again each time a screen carrying one opens (the operator decides
 * who gets one, and it can change within the hour), and the answer is the
 * same for all three places, so one read serves them all. Like a tip, a
 * banner is never worth a spinner or an error.
 */
export function useCampaignBanner(placement: CampaignPlacement): {
  banner: CampaignBanner | null;
  close: () => void;
  tapped: () => void;
} {
  const { data, isStale } = useServerRead('campaign-banners', () => contentApi.campaignBanners());
  useSyncExternalStore(subscribeClosed, () => closedVersion);
  // Only an answer from this visit: a remembered one could be a campaign
  // switched off since, or a banner closed on a day this device forgot.
  const banner = isStale
    ? null
    : data?.banners.find(row => row.placement === placement && !closedBanners.has(row.id)) ?? null;
  const id = banner?.id ?? null;

  const close = useCallback(() => {
    if (!id) return;
    closedBanners.add(id);
    closedVersion += 1;
    closedListeners.forEach(listener => listener());
    contentApi.campaignBannerAction(id, 'dismiss').catch(() => undefined);
  }, [id]);
  const tapped = useCallback(() => {
    if (id) contentApi.campaignBannerAction(id, 'tap').catch(() => undefined);
  }, [id]);

  return { banner, close, tapped };
}
