import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import LinearGradient from 'react-native-linear-gradient';
import { ArrowRight, Copy } from 'lucide-react-native';
import { radius, spacing, useTheme } from '../../theme';
import type { ShopBanner } from '../../types/models';
import { readableOn, withAlpha } from '../../utils/color';
import { useToast } from '../feedback/Toast';
import { Pressable } from '../form/Pressable';
import { HStack, VStack } from '../layout/Stack';
import { AppImage } from '../media/AppImage';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';

interface Props {
  banners: ShopBanner[];
  /** Seconds each one stays before the next slides in; 0 leaves it to the member. */
  seconds: number;
  onPress: (banner: ShopBanner) => void;
  /** Read out before the banners: "Offers", "Promotions". */
  label: string;
}

/** The shape every banner is drawn in, so a row of them never jumps: 2.5 wide to 1 tall. */
export const BANNER_ASPECT = 2.5;
const DOT = 6;
const DARK = 'rgba(15, 23, 42, 1)';

/**
 * A row of offer or promotion banners on a product page (RULES R21),
 * turning by itself every few seconds — the panel says how many — and
 * swipeable. A banner with a picture is the picture: the operator's artwork
 * carries its own words. One without is drawn as a card in the tone the
 * operator picked, with its title, a line under it, the coupon code to copy
 * and the button.
 *
 * A touch stops the turning until the swipe settles, so a member reading
 * one is not pulled to the next.
 */
export const BannerCarousel = memo(
  ({ banners, seconds, onPress, label }: Props) => {
    const [width, setWidth] = useState(0);
    const [page, setPage] = useState(0);
    const list = useRef<FlatList<ShopBanner>>(null);
    const held = useRef(false);
    const shown = useRef(0);
    shown.current = page;
    const height = width > 0 ? Math.round(width / BANNER_ASPECT) : 0;

    const onLayout = useCallback((event: LayoutChangeEvent) => {
      const next = Math.floor(event.nativeEvent.layout.width);
      setWidth(prev => (prev === next ? prev : next));
    }, []);

    // A different set of banners starts from the first.
    const ids = banners.map(row => row.id).join('|');
    useEffect(() => setPage(0), [ids]);

    useEffect(() => {
      if (seconds <= 0 || banners.length < 2 || width === 0) return undefined;
      const timer = setInterval(() => {
        if (held.current) return;
        const next = (shown.current + 1) % banners.length;
        list.current?.scrollToOffset({ offset: next * width, animated: true });
        setPage(next);
      }, seconds * 1000);
      return () => clearInterval(timer);
    }, [banners.length, seconds, width]);

    const onDragStart = useCallback(() => {
      held.current = true;
    }, []);
    const onScrollEnd = useCallback(
      (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        held.current = false;
        if (width === 0) return;
        setPage(Math.round(event.nativeEvent.contentOffset.x / width));
      },
      [width],
    );

    const renderBanner = useCallback<ListRenderItem<ShopBanner>>(
      ({ item }) => (
        <BannerSlide
          banner={item}
          width={width}
          height={height}
          onPress={onPress}
        />
      ),
      [height, onPress, width],
    );

    if (banners.length === 0) return null;

    return (
      <VStack gap="sm" accessibilityLabel={label}>
        <View onLayout={onLayout} style={[styles.frame, { height }]}>
          {width > 0 ? (
            <FlatList
              ref={list}
              data={banners}
              keyExtractor={row => row.id}
              renderItem={renderBanner}
              horizontal
              pagingEnabled
              scrollEnabled={banners.length > 1}
              showsHorizontalScrollIndicator={false}
              onScrollBeginDrag={onDragStart}
              onMomentumScrollEnd={onScrollEnd}
              getItemLayout={(_, index) => ({
                length: width,
                offset: width * index,
                index,
              })}
            />
          ) : null}
        </View>
        {banners.length > 1 ? (
          <Dots count={banners.length} page={page} />
        ) : null}
      </VStack>
    );
  },
);

BannerCarousel.displayName = 'BannerCarousel';

const Dots = ({ count, page }: { count: number; page: number }) => {
  const { colors } = useTheme();
  return (
    <HStack
      justify="center"
      gap="xs"
      accessibilityLabel={`${page + 1} of ${count}`}
    >
      {Array.from({ length: count }, (_, index) => (
        <View
          key={index}
          style={[
            styles.dot,
            {
              backgroundColor:
                index === page
                  ? colors.brandAccent
                  : withAlpha(colors.foreground, 0.2),
              width: index === page ? DOT * 2.5 : DOT,
            },
          ]}
        />
      ))}
    </HStack>
  );
};

interface SlideProps {
  banner: ShopBanner;
  width: number;
  height: number;
  onPress: (banner: ShopBanner) => void;
}

const BannerSlide = memo(({ banner, width, height, onPress }: SlideProps) => {
  const { colors } = useTheme();
  const press = useCallback(() => onPress(banner), [banner, onPress]);
  const tint =
    banner.tone === 'dark'
      ? DARK
      : banner.tone === 'success'
      ? colors.success
      : banner.tone === 'accent'
      ? colors.primary
      : colors.brandAccent;
  const onLight = readableOn(tint) === 'dark';
  const ink = onLight ? DARK : 'rgba(248, 250, 252, 1)';
  const words = [banner.title, banner.subtitle].filter(Boolean).join('. ');

  return (
    <Pressable
      onPress={press}
      feedback="none"
      disabled={!banner.link}
      accessibilityRole={banner.link ? 'button' : 'image'}
      accessibilityLabel={words || 'Offer'}
      style={{ width, height }}
    >
      {banner.imageUrl ? (
        <View style={styles.slide}>
          <AppImage
            uri={banner.imageUrl}
            width={width}
            height={height}
            radius="xl"
            resizeMode="cover"
          />
          {banner.couponCode ? (
            <View style={styles.codeOnImage}>
              <CouponCode
                code={banner.couponCode}
                ink={DARK}
                fill="rgba(255, 255, 255, 0.92)"
              />
            </View>
          ) : null}
        </View>
      ) : (
        <View style={[styles.slide, styles.card, { backgroundColor: tint }]}>
          <LinearGradient
            colors={
              onLight
                ? ['rgba(255, 255, 255, 0.26)', 'rgba(0, 0, 0, 0.08)']
                : ['rgba(255, 255, 255, 0.16)', 'rgba(0, 0, 0, 0.24)']
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <VStack gap="xs" flex={1} justify="center">
            {banner.title ? (
              <AppText variant="h3" numberOfLines={2} style={{ color: ink }}>
                {banner.title}
              </AppText>
            ) : null}
            {banner.subtitle ? (
              <AppText
                variant="micro"
                numberOfLines={2}
                style={{ color: withAlpha(ink, 0.8) }}
              >
                {banner.subtitle}
              </AppText>
            ) : null}
            <HStack align="center" gap="sm" wrap>
              {banner.couponCode ? (
                <CouponCode code={banner.couponCode} ink={ink} />
              ) : null}
              {banner.ctaLabel && banner.link ? (
                <HStack
                  align="center"
                  gap="xxs"
                  style={[
                    styles.cta,
                    onLight
                      ? styles.ctaOnLight
                      : { backgroundColor: colors.card },
                  ]}
                >
                  <AppText
                    variant="micro"
                    numberOfLines={1}
                    style={[styles.ctaText, { color: tint }]}
                  >
                    {banner.ctaLabel}
                  </AppText>
                  <Icon as={ArrowRight} size="xs" tint={tint} />
                </HStack>
              ) : null}
            </HStack>
          </VStack>
        </View>
      )}
    </Pressable>
  );
});

BannerSlide.displayName = 'BannerSlide';

/** The code, dashed like a cut-out voucher, copied on a tap. */
const CouponCode = ({
  code,
  ink,
  fill,
}: {
  code: string;
  ink: string;
  fill?: string;
}) => {
  const toast = useToast();
  const onCopy = useCallback(() => {
    Clipboard.setString(code);
    toast.show({
      title: 'Code copied',
      message: `Use ${code} at checkout.`,
      tone: 'success',
    });
  }, [code, toast]);
  return (
    <Pressable
      onPress={onCopy}
      feedback="opacity"
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`Copy code ${code}`}
    >
      <HStack
        align="center"
        gap="xs"
        style={[
          styles.code,
          { borderColor: withAlpha(ink, 0.55) },
          fill ? { backgroundColor: fill } : null,
        ]}
      >
        <AppText variant="micro" style={[styles.codeText, { color: ink }]}>
          {code}
        </AppText>
        <Icon as={Copy} size="xs" tint={ink} />
      </HStack>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  frame: { width: '100%' },
  slide: { flex: 1, borderRadius: radius.xl, overflow: 'hidden' },
  card: { padding: spacing.base },
  dot: { height: DOT, borderRadius: DOT / 2 },
  code: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  codeText: { fontWeight: '800', letterSpacing: 1.4 },
  codeOnImage: { position: 'absolute', left: spacing.md, bottom: spacing.md },
  cta: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  ctaText: { fontWeight: '700' },
  ctaOnLight: { backgroundColor: 'rgba(255, 255, 255, 0.92)' },
});
