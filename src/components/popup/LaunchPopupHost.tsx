import React, { useCallback, useRef } from 'react';
import { Linking } from 'react-native';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { useLaunchPopups } from '../../hooks/useLaunchPopups';
import { contentApi } from '../../services/api/endpoints';
import { routeForLink } from '../../services/notifications';
import { useCurrentUser } from '../../stores/authStore';
import type { LaunchPopup, LaunchPopupAction } from '../../types/models';
import type { RootStackParamList } from '../../types/navigation';
import { logger } from '../../utils/logger';
import { LaunchPopupModal } from './LaunchPopupModal';

interface Props {
  navigationRef: NavigationContainerRefWithCurrent<RootStackParamList>;
  /** Inside the app, past every set-up screen, with no update prompt up. */
  enabled: boolean;
}

/** Told and forgotten: a report that does not arrive costs a figure, never the member's tap. */
const report = (id: string, action: LaunchPopupAction) => {
  contentApi.popupAction(id, action).catch(() => undefined);
};

/**
 * Where the app-open pop-up lives (RULES M14): inside the navigator, over
 * whatever is on screen, so a tap can go where the pop-up points — a tab, a
 * screen, a product — or out to the browser for a sponsor's page.
 *
 * It opens only over Home (the root route is `Main`): a member who arrived
 * by a notification's tap on some other screen came for that, not for this.
 * A tap is followed after the window has gone, never under it.
 */
export const LaunchPopupHost = ({ navigationRef, enabled }: Props) => {
  const userId = useCurrentUser()?.id ?? null;
  const canShow = useCallback(() => {
    if (!navigationRef.isReady()) return false;
    const state = navigationRef.getRootState();
    return state?.routes?.[state.index ?? 0]?.name === 'Main';
  }, [navigationRef]);
  const { shown, done } = useLaunchPopups({ userId, enabled, canShow });
  const follow = useRef<LaunchPopup | null>(null);

  const onView = useCallback((popup: LaunchPopup) => report(popup.id, 'view'), []);
  const onClose = useCallback((popup: LaunchPopup) => report(popup.id, 'close'), []);
  const onNever = useCallback((popup: LaunchPopup) => report(popup.id, 'never'), []);
  const onTap = useCallback((popup: LaunchPopup) => {
    report(popup.id, 'tap');
    follow.current = popup;
  }, []);

  const onDone = useCallback(() => {
    done();
    const popup = follow.current;
    follow.current = null;
    const link = popup?.link;
    if (!link) return;
    if (link.startsWith('https://')) {
      Linking.openURL(link).catch(error => logger.warn('LaunchPopupHost', 'Could not open the link', error));
      return;
    }
    const route = routeForLink(link);
    if (!route || !navigationRef.isReady()) return;
    if (route.kind === 'product') navigationRef.navigate('ProductDetail', { id: route.id });
    else if (route.kind === 'tab') navigationRef.navigate('Main', { screen: route.name });
    // Every screen a link names takes no params — see `NotificationRoute`.
    else navigationRef.navigate(route.name as 'Notifications');
  }, [done, navigationRef]);

  if (!shown) return null;
  return (
    <LaunchPopupModal
      key={shown.key}
      popups={shown.popups}
      autoAdvanceSeconds={shown.autoAdvanceSeconds}
      onView={onView}
      onTap={onTap}
      onClose={onClose}
      onNever={onNever}
      onDone={onDone}
    />
  );
};
