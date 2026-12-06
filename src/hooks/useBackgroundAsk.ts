import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { backgroundAsk, backgroundAskedThisLaunch } from '../services/steps';
import { useStepsStore } from '../stores/stepsStore';
import type { RootStackParamList } from '../types/navigation';

/**
 * How long the app has to have been away before a return counts as opening
 * it again. Long enough that coming back from the battery dialog, the
 * autostart page or another app for a minute does not ask again.
 */
export const BACKGROUND_ASK_AFTER_AWAY_MS = 30 * 60_000;

/**
 * Asks again for what keeps counting alive (D-132), the way the set-up
 * asked it: on every launch, and on a return after a while, until the phone
 * allows it — only while counting is on, and only on a phone that needs it
 * (`backgroundAsk`). Not on the launch whose set-up has just asked.
 */
export function useBackgroundAsk(
  navigationRef: NavigationContainerRefWithCurrent<RootStackParamList>,
  enabled: boolean,
): void {
  useEffect(() => {
    if (!enabled || Platform.OS !== 'android') return;
    let live = true;

    const offer = async () => {
      if (!useStepsStore.getState().trackingWanted) return;
      const ask = await backgroundAsk();
      if (!live || ask === null || !navigationRef.isReady()) return;
      if (navigationRef.getCurrentRoute()?.name === 'BackgroundPermission') {
        return;
      }
      navigationRef.navigate('BackgroundPermission');
    };

    if (!backgroundAskedThisLaunch()) offer();

    let awaySince: number | null = null;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') {
        awaySince = Date.now();
        return;
      }
      if (state !== 'active') return;
      const away = awaySince === null ? 0 : Date.now() - awaySince;
      awaySince = null;
      if (away >= BACKGROUND_ASK_AFTER_AWAY_MS) offer();
    });
    return () => {
      live = false;
      subscription.remove();
    };
  }, [enabled, navigationRef]);
}
