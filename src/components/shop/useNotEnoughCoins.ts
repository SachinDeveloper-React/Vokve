import { useCallback, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useToast, type ToastAction } from '../feedback/Toast';
import { formatCoins } from '../../utils/format';

/**
 * What a tap on a "Not enough coins" button says, worded once so the
 * product page, the cart and the checkout all say the same thing.
 *
 * Those buttons are drawn as unavailable but still take the tap: a button
 * that silently ignores the finger reads as broken, while one that answers
 * with how many coins are missing, and where more come from, reads as a
 * rule. `short` is the till's `coinsShort`, never a sum the app made.
 *
 * The follow-up defaults to the wallet, where the ways to earn are; a
 * screen with something better to offer — saving the item, so its bar
 * shows on Home — passes its own. A second tap replaces the notice rather
 * than stacking another copy of it under the first.
 */
export function useNotEnoughCoins() {
  const navigation = useNavigation();
  const toast = useToast();
  const shown = useRef<string | null>(null);

  return useCallback(
    (short: number, action?: ToastAction) => {
      if (shown.current) toast.hide(shown.current);
      shown.current = toast.show({
        title: 'Not enough coins',
        message: `You need ${formatCoins(
          short,
        )} more coins. Keep walking to earn them.`,
        tone: 'warning',
        action: action ?? {
          label: 'Ways to earn',
          onPress: () => navigation.navigate('Main', { screen: 'Wallet' }),
        },
      });
    },
    [navigation, toast],
  );
}
