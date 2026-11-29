import React, { memo, useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import LinearGradient from 'react-native-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowRight, Copy, X } from 'lucide-react-native';
import { useCampaignBanner } from '../../hooks/useContent';
import { routeForLink } from '../../services/notifications';
import { radius, spacing, useTheme } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import type { CampaignPlacement } from '../../types/models';
import type { RootStackParamList } from '../../types/navigation';
import { readableOn, withAlpha } from '../../utils/color';
import { useToast } from '../feedback/Toast';
import { Pressable } from '../form/Pressable';
import { HStack, VStack } from '../layout/Stack';
import { Emoji } from '../media/Emoji';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';

interface Props {
  /** Which place this is; it draws only the banner the operator put here. */
  placement: CampaignPlacement;
}

const ART = moderateScale(120);
const MIN_HEIGHT = moderateScale(132);

/**
 * The operator's campaign banner for this member (RULES M13) — "10% off in
 * the shop" for the members who spend their time there, a diet suggestion
 * for the ones reading Nutrition.
 *
 * Drawn like the invite banner (`ReferralPromoCard`) — the accent as the
 * field, the words on it, a glyph bled off the edge — because both are the
 * app asking for something rather than reporting it. Two things it adds:
 * a coupon code, tapped to copy, and a close button, because unlike the
 * invite this one is aimed at one member and they may not want it. Closed,
 * the server is told and never sends it again.
 *
 * Every word is the server's and its placeholders are already filled. The
 * button opens the campaign's link the way a notification's does; a link
 * this build does not know falls back to staying where it is.
 */
export const CampaignBanner = memo(({ placement }: Props) => {
  const { colors } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { banner, close, tapped } = useCampaignBanner(placement);

  const onPress = useCallback(() => {
    if (!banner) return;
    tapped();
    const route = routeForLink(banner.link);
    if (!route) return;
    if (route.kind === 'product') navigation.navigate('ProductDetail', { id: route.id });
    else if (route.kind === 'tab') navigation.navigate('Main', { screen: route.name });
    // Every screen a link names takes no params — see `NotificationRoute`.
    else navigation.navigate(route.name as 'Notifications');
  }, [banner, navigation, tapped]);

  if (!banner) return null;

  const tint =
    banner.accent === 'gold'
      ? colors.gold
      : banner.accent === 'success'
      ? colors.success
      : banner.accent === 'primary'
      ? colors.primary
      : colors.brandAccent;
  const onLight = readableOn(tint) === 'dark';
  const ink = onLight ? 'rgba(15, 23, 42, 1)' : 'rgba(248, 250, 252, 1)';
  const quiet = withAlpha(ink, 0.76);
  const ctaFill = onLight ? 'rgba(255, 255, 255, 0.92)' : colors.card;
  const sheen = onLight
    ? ['rgba(255, 255, 255, 0.26)', 'rgba(0, 0, 0, 0.1)']
    : ['rgba(255, 255, 255, 0.18)', 'rgba(0, 0, 0, 0.22)'];

  return (
    <Pressable
      onPress={onPress}
      feedback="scale"
      accessibilityRole="button"
      accessibilityLabel={`${banner.title}. ${banner.message}`}
      accessibilityHint={banner.ctaLabel}
      testID={`campaign-banner-${placement}`}
    >
      <View style={[styles.banner, { backgroundColor: tint, minHeight: MIN_HEIGHT }]}>
        <LinearGradient
          colors={sheen}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <View
          style={styles.art}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Emoji size={ART * 0.5}>{banner.emoji}</Emoji>
        </View>

        <VStack gap="sm" style={styles.body}>
          <VStack gap="xxs">
            <AppText variant="h3" numberOfLines={2} style={{ color: ink }}>
              {banner.title}
            </AppText>
            <AppText variant="micro" numberOfLines={3} style={{ color: quiet }}>
              {banner.message}
            </AppText>
          </VStack>

          {banner.coupon ? <CouponChip code={banner.coupon.code} ink={ink} /> : null}

          <HStack align="center" gap="xs" style={[styles.cta, { backgroundColor: ctaFill }]}>
            <AppText variant="micro" numberOfLines={1} style={[styles.ctaText, { color: tint }]}>
              {banner.ctaLabel}
            </AppText>
            <Icon as={ArrowRight} size="xs" tint={tint} />
          </HStack>
        </VStack>

        <Pressable
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close this offer"
          hitSlop={10}
          style={[styles.close, { backgroundColor: withAlpha(ink, onLight ? 0.12 : 0.2) }]}
          testID={`campaign-banner-${placement}-close`}
        >
          <Icon as={X} size="xs" tint={ink} />
        </Pressable>
      </View>
    </Pressable>
  );
});

CampaignBanner.displayName = 'CampaignBanner';

/**
 * The code, dashed like a cut-out voucher, copied on a tap. Its own
 * component so the toast it raises is only asked for when there is a code.
 */
const CouponChip = ({ code, ink }: { code: string; ink: string }) => {
  const toast = useToast();
  const onCopy = useCallback(() => {
    Clipboard.setString(code);
    toast.show({ title: 'Code copied', message: `${code} is on your clipboard.`, tone: 'success' });
  }, [code, toast]);
  return (
    <Pressable onPress={onCopy} accessibilityRole="button" accessibilityLabel={`Copy code ${code}`} hitSlop={8}>
      <HStack align="center" gap="xs" style={[styles.coupon, { borderColor: withAlpha(ink, 0.55) }]}>
        <AppText variant="micro" style={[styles.couponText, { color: ink }]}>
          {code}
        </AppText>
        <Icon as={Copy} size="xs" tint={ink} />
      </HStack>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  banner: {
    borderRadius: radius.xl,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  body: {
    padding: spacing.base,
    paddingRight: ART * 0.6,
    alignItems: 'flex-start',
  },
  art: {
    position: 'absolute',
    width: ART,
    height: ART,
    right: -ART * 0.14,
    bottom: -ART * 0.12,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.9,
    transform: [{ rotate: '-8deg' }],
  },
  coupon: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  couponText: { fontWeight: '800', letterSpacing: 1.6 },
  cta: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  ctaText: { fontWeight: '700' },
  close: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: moderateScale(26),
    height: moderateScale(26),
    borderRadius: moderateScale(13),
    alignItems: 'center',
    justifyContent: 'center',
  },
});
