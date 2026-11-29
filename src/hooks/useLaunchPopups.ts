import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image } from 'react-native';
import { contentApi } from '../services/api/endpoints';
import { toApiError } from '../services/api/errors';
import { mediaUri } from '../services/api/mediaUri';
import { getMMKV } from '../stores';
import type { LaunchPopup, LaunchPopupTrigger } from '../types/models';
import { logger } from '../utils/logger';

/**
 * When the app-open pop-up is asked for, and whether it is drawn (RULES M14).
 *
 * Asked once per member per launch, and again on a return to the app after
 * the server's `resumeAfterMinutes` away — remembered from the last answer,
 * so a return needs no request just to learn whether it counts.
 *
 * The answer is the server's whole decision; what this adds is the phone's
 * half: the pictures are fetched *before* the window opens (an ad that
 * arrives as a grey box is not an ad), a picture that will not load drops
 * its pop-up rather than showing it broken, and the window waits the
 * pop-up's delay and then opens only if the member is still on Home with
 * nothing else in the way. A member who tapped a notification and went
 * straight to a product is not interrupted there.
 */

const RESUME_KEY = 'vokve.popups.resumeAfterMinutes';
const DEFAULT_RESUME_MINUTES = 30;
/** A picture that takes longer than this on the way in is a picture this open goes without. */
const PREFETCH_TIMEOUT_MS = 8_000;
/** Home gets this long to paint before anything opens over it, whatever the delay says. */
const MIN_DELAY_MS = 400;
const LAYOUTS = new Set(['image', 'card', 'fullscreen']);

/** The member this process last asked for on launch — a launch is asked once. */
let askedFor: string | null = null;

/** Tests start from a fresh launch. */
export function resetLaunchPopups(): void {
  askedFor = null;
}

function rememberedResumeMinutes(): number {
  try {
    const value = getMMKV().getNumber(RESUME_KEY);
    return typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_RESUME_MINUTES;
  } catch {
    return DEFAULT_RESUME_MINUTES;
  }
}

function rememberResumeMinutes(minutes: number): void {
  try {
    getMMKV().set(RESUME_KEY, minutes);
  } catch (error) {
    logger.warn('useLaunchPopups', 'Could not remember the resume rule', error);
  }
}

const timeout = (ms: number) => new Promise<false>(resolve => setTimeout(() => resolve(false), ms));

/** Whether the picture is on the phone, ready to draw the moment the window opens. */
async function prefetched(url: string): Promise<boolean> {
  try {
    return Boolean(await Promise.race([Image.prefetch(mediaUri(url)), timeout(PREFETCH_TIMEOUT_MS)]));
  } catch {
    return false;
  }
}

/**
 * The pop-ups this build can draw, with their pictures loaded. A picture
 * layout whose picture failed is dropped; a card keeps its words and loses
 * only the picture.
 */
export async function readyToShow(popups: LaunchPopup[]): Promise<LaunchPopup[]> {
  const known = popups.filter(popup => LAYOUTS.has(popup.layout) && (popup.layout === 'card' || popup.imageUrl));
  const loaded = await Promise.all(known.map(popup => (popup.imageUrl ? prefetched(popup.imageUrl) : Promise.resolve(true))));
  return known.flatMap((popup, at) => {
    if (loaded[at]) return [popup];
    return popup.layout === 'card' ? [{ ...popup, imageUrl: null }] : [];
  });
}

export interface ShownPopups {
  /** A fresh key per window, so a second one is a new window and not a re-render of the first. */
  key: string;
  popups: LaunchPopup[];
  autoAdvanceSeconds: number;
}

export function useLaunchPopups({
  userId,
  enabled,
  canShow,
}: {
  /** The signed-in member; nothing is asked without one. */
  userId: string | null;
  /** Inside the app, past every set-up screen, with no update prompt up. */
  enabled: boolean;
  /** Asked just before the window opens: is the member still where it belongs? */
  canShow: () => boolean;
}): { shown: ShownPopups | null; done: () => void } {
  const [shown, setShown] = useState<ShownPopups | null>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  const live = useRef({ enabled, canShow, userId, showing: false });
  live.current = { enabled, canShow, userId, showing: shown !== null };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const ask = useCallback(async (trigger: LaunchPopupTrigger) => {
    if (busy.current || live.current.showing) return;
    busy.current = true;
    const forUser = live.current.userId;
    try {
      const answer = await contentApi.popups(trigger);
      rememberResumeMinutes(answer.resumeAfterMinutes);
      if (answer.popups.length === 0) return;
      const ready = await readyToShow(answer.popups);
      if (ready.length === 0) return;
      const delay = Math.max(MIN_DELAY_MS, Math.min(10, ready[0].delaySeconds) * 1000);
      await new Promise(resolve => setTimeout(resolve, delay));
      const now = live.current;
      if (
        !alive.current ||
        !now.enabled ||
        now.userId !== forUser ||
        AppState.currentState === 'background' ||
        !now.canShow()
      ) {
        return;
      }
      setShown({
        key: `${trigger}:${Date.now()}`,
        popups: ready,
        autoAdvanceSeconds: answer.autoAdvanceSeconds,
      });
    } catch (error) {
      // Offline, or a server that cannot answer: the app opens as it always
      // did. A pop-up is never worth an error.
      logger.debug('useLaunchPopups', 'No pop-up this open', toApiError(error));
    } finally {
      busy.current = false;
    }
  }, []);

  // The launch: once per member per process, the first moment it may show.
  useEffect(() => {
    if (!enabled || !userId || askedFor === userId) return;
    askedFor = userId;
    ask('launch');
  }, [ask, enabled, userId]);

  // A return after long enough away is an open too.
  useEffect(() => {
    let awayAt: number | null = null;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') {
        awayAt = Date.now();
        return;
      }
      if (state !== 'active' || awayAt === null) return;
      const away = Date.now() - awayAt;
      awayAt = null;
      const minutes = rememberedResumeMinutes();
      if (minutes > 0 && away >= minutes * 60_000 && live.current.enabled && live.current.userId) {
        ask('resume');
      }
    });
    return () => subscription.remove();
  }, [ask]);

  const done = useCallback(() => setShown(null), []);
  return { shown, done };
}
