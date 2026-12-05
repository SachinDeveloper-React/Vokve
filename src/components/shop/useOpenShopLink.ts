import { useCallback } from 'react';
import { Linking } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { shopApi } from '../../services/api/endpoints';
import { routeForLink } from '../../services/notifications';
import type { RootStackParamList } from '../../types/navigation';

/**
 * Follows a banner's or an ad's tap link (RULES R21, D-130): a product, a
 * shelf, a department, a page on the web, or any screen a notification may
 * open. The tap is counted first. A link this build does not know stays
 * put rather than guessing.
 *
 * `here` is the product page the tap came from, so an ad for the product
 * already open does not open it a second time over itself.
 */
export function useOpenShopLink(here?: string) {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return useCallback(
    (row: { id: string; link: string | null }) => {
      shopApi.tapBanner(row.id).catch(() => {});
      const link = row.link?.trim();
      if (!link) return;
      if (link.startsWith('https://')) {
        Linking.openURL(link).catch(() => {});
        return;
      }
      if (link.startsWith('category:')) {
        navigation.navigate('ShopBrowse', {
          category: link.slice('category:'.length),
        });
        return;
      }
      if (link.startsWith('department:')) {
        navigation.navigate('ShopBrowse', {
          department: link.slice('department:'.length),
        });
        return;
      }
      const target = routeForLink(link);
      if (!target) return;
      if (target.kind === 'product') {
        if (target.id !== here)
          navigation.push('ProductDetail', { id: target.id });
      } else if (target.kind === 'tab') {
        navigation.navigate('Main', { screen: target.name });
      } else {
        // Every screen a link names takes no params — see `NotificationRoute`.
        navigation.navigate(target.name as 'Notifications');
      }
    },
    [here, navigation],
  );
}
