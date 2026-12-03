import { useEffect } from 'react';
import { AppState } from 'react-native';
import { OTA_UPDATE_STRATEGY, otaUpdater } from '../services/otaUpdates';
import { logger } from '../utils/logger';

/** The least time between two checks on returning to the app. */
export const OTA_CHECK_INTERVAL_MS = 15 * 60_000;

/**
 * How long the app has to have been in the background before a downloaded
 * update is put in on the way back. Long enough that a trip to Settings
 * (Autostart, battery), an OTP from SMS or a payment page never comes back
 * to a restarted app; short enough that an update reaches a member the
 * same day.
 */
export const OTA_APPLY_AFTER_AWAY_MS = 10 * 60_000;

/*
 * Kept for as long as this JavaScript instance lives — which on Android is
 * as long as the process, not the screen.
 *
 * The step counter is a foreground service, so the process outlives the app
 * being swiped out of Recents: opening it again builds a new screen on the
 * same JavaScript, and a downloaded update was never loaded. Ordinary
 * updates reached a member only after a reboot, a force stop or an OEM kill
 * (seen on a Redmi on 2026-12-04: downloaded, still on the built-in bundle
 * after close-and-reopen, running at once after a force stop).
 */

/** An ordinary update has downloaded in this instance and is not running yet. */
let waiting = false;
/** How many times the app's root has mounted in this instance. */
let mounts = 0;
/** When the app last went to the background, or null while it is in front. */
let awaySince: number | null = null;

/**
 * Looks for an over-the-air update (D-111) on launch and on returns to the
 * foreground, at most every quarter of an hour.
 *
 * An ordinary update downloads in the background and is put in at the first
 * moment that does not take a screen away from a member: the app opened
 * again after being closed (a new root on the same JavaScript), or a return
 * after `OTA_APPLY_AFTER_AWAY_MS` away. A launch in a new process loads it
 * by itself. One deployed as forced (`deploy -f`) — a fix that cannot wait
 * — reloads the app as soon as it has downloaded.
 *
 * Off in development (Metro serves the bundle) and until OTA is configured.
 * Never gated on the session, maintenance or the update wall: an update may
 * be the fix for whichever of those a member is looking at.
 */
export function useOtaUpdates(): void {
  useEffect(() => {
    const updater = otaUpdater;
    if (!updater || __DEV__) {
      return;
    }
    mounts += 1;

    /** Puts a waiting update in now. False when there is none. */
    const applyWaiting = (why: string): boolean => {
      if (!waiting) {
        return false;
      }
      waiting = false;
      logger.info('useOtaUpdates', `Loading the downloaded update (${why})`);
      updater.reload().catch(error => {
        // It stays downloaded; the next launch in a new process loads it.
        logger.warn('useOtaUpdates', 'Could not load the update', error);
      });
      return true;
    };

    // A second root on the same JavaScript is the app opened again after it
    // was closed: nothing on screen yet that a reload could take away.
    if (mounts > 1 && applyWaiting('app opened again')) {
      return;
    }

    let lastCheck = 0;
    let checking = false;

    const check = async () => {
      if (checking || Date.now() - lastCheck < OTA_CHECK_INTERVAL_MS) {
        return;
      }
      checking = true;
      lastCheck = Date.now();
      try {
        // Null for "nothing newer" and for a failed check alike; the
        // failure has already gone to `onError`.
        const update = await updater.checkForUpdate({
          updateStrategy: OTA_UPDATE_STRATEGY,
        });
        if (!update) {
          return;
        }
        const downloaded = await update.updateBundle();
        if (!downloaded) {
          return;
        }
        if (update.shouldForceUpdate) {
          await updater.reload();
        } else {
          waiting = true;
        }
      } catch (error) {
        logger.warn('useOtaUpdates', 'Over-the-air update failed', error);
      } finally {
        checking = false;
      }
    };

    check();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') {
        awaySince = Date.now();
        return;
      }
      if (state !== 'active') {
        return;
      }
      const away = awaySince === null ? 0 : Date.now() - awaySince;
      awaySince = null;
      if (away >= OTA_APPLY_AFTER_AWAY_MS && applyWaiting('back after a while')) {
        return;
      }
      check();
    });
    return () => subscription.remove();
  }, []);
}
