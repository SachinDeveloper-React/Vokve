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
import LinearGradient from 'react-native-linear-gradient';
import { ArrowRight } from 'lucide-react-native';
import { radius, spacing, useTheme } from '../../theme';
import type { ShopAd, ShopItem } from '../../types/models';
import { readableOn, withAlpha } from '../../utils/color';
import { Pressable } from '../form/Pressable';
import { Box } from '../layout/Box';
import { HStack, VStack } from '../layout/Stack';
import { AppImage } from '../media/AppImage';
import { Emoji } from '../media/Emoji';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';
import { CoinAmount } from '../wallet/CoinAmount';
import { Price } from './Price';
import { RatingStars } from './RatingStars';

/**
 * Every ad is drawn this shape, 2.2 wide to 1 tall, so a row of them never
 * jumps and a product ad has room for its photo beside its name and price.
 */
export const AD_ASPECT = 2.2;
const DOT = 6;
const DARK = 'rgba(15, 23, 42, 1)';
const LIGHT = 'rgba(248, 250, 252, 1)';

/** A row of a two-across product grid: a product, or an ad across both columns. */
export type ShopGridRow =
  | { kind: 'item'; key: string; item: ShopItem }
  | { kind: 'ad'; key: string; ad: ShopAd };

/**
 * The grid's products with an ad after every `every` of them (⚙
 * `shopAds.gridEvery`, always even, so an ad never splits a row), until
 * the ads run out. An ad is only put where products follow it: the list
 * pages as it scrolls, and an ad as the last row would sit under the
 * spinner.
 */
export function withAds(
  items: readonly ShopItem[],
  ads: readonly ShopAd[] | null | undefined,
  every: number,
): ShopGridRow[] {
  const rows: ShopGridRow[] = [];
  let next = 0;
  items.forEach((item, index) => {
    rows.push({ kind: 'item', key: item.id, item });
    const placed = index + 1;
    if (
      ads &&
      every > 0 &&
      next < ads.length &&
      placed % every === 0 &&
      placed < items.length
    ) {
      const ad = ads[next];
      rows.push({ kind: 'ad', key: `ad:${ad.id}`, ad });
      next += 1;
    }
  });
  return rows;
}

/** The small "Sponsored" tag every ad carries, so nobody mistakes one for a result. */
const AdTag = ({ label, onImage }: { label: string; onImage?: boolean }) => {
  const { colors } = useTheme();
  const fill = onImage
    ? 'rgba(255, 255, 255, 0.9)'
    : withAlpha(colors.foreground, 0.08);
  return (
    <View style={[styles.tag, { backgroundColor: fill }]}>
      <AppText
        variant="miniMicro"
        style={{ color: onImage ? DARK : colors.textSecondary }}
      >
        {label}
      </AppText>
    </View>
  );
};

interface AdCardProps {
  ad: ShopAd;
  /** The tag on it — "Sponsored" (⚙ `shopAds.label`). */
  label: string;
  width: number;
  onPress: (ad: ShopAd) => void;
}

/**
 * One ad (D-130). The team's picture where they gave one — the artwork
 * carries its own words. Otherwise the product it advertises, drawn from
 * the live item: its photo beside its name, its price as it is now and a
 * button. Otherwise the ad's words on a card in the tone the team picked.
 */
export const AdCard = memo(({ ad, label, width, onPress }: AdCardProps) => {
  const { colors } = useTheme();
  const height = Math.round(width / AD_ASPECT);
  const press = useCallback(() => onPress(ad), [ad, onPress]);
  const item = ad.item;
  const title = ad.title ?? item?.title ?? null;
  const subtitle = ad.subtitle ?? item?.subcategory ?? null;
  const words = [label, title, subtitle].filter(Boolean).join('. ');

  if (ad.imageUrl) {
    return (
      <Pressable
        onPress={press}
        feedback="opacity"
        disabled={!ad.link}
        accessibilityRole={ad.link ? 'button' : 'image'}
        accessibilityLabel={words}
        style={{ width, height }}
      >
        <View style={styles.frame}>
          <AppImage
            uri={ad.imageUrl}
            width={width}
            height={height}
            radius="xl"
            resizeMode="cover"
          />
          <View style={styles.tagOnImage}>
            <AdTag label={label} onImage />
          </View>
        </View>
      </Pressable>
    );
  }

  if (item) {
    const cta = ad.ctaLabel ?? 'Shop now';
    return (
      <Pressable
        onPress={press}
        feedback="opacity"
        disabled={!ad.link}
        accessibilityRole="button"
        accessibilityLabel={words}
        style={{ width, height }}
      >
        <HStack
          style={[
            styles.frame,
            styles.product,
            {
              backgroundColor: colors.card,
              borderColor: withAlpha(colors.brandAccent, 0.35),
            },
          ]}
        >
          {item.images.length > 0 ? (
            <AppImage
              uri={item.images[0]}
              width={height}
              height={height}
              radius="none"
              resizeMode="cover"
              fallback={
                <Emoji size="xl" label={item.title}>
                  {item.emoji}
                </Emoji>
              }
            />
          ) : (
            <Box
              bg="muted"
              style={[styles.emojiWell, { width: height, height }]}
            >
              <Emoji size="xl" label={item.title}>
                {item.emoji}
              </Emoji>
            </Box>
          )}
          <VStack flex={1} gap="xxs" justify="between" style={styles.words}>
            <VStack gap="xxs">
              <AdTag label={label} />
              {title ? (
                <AppText variant="bodyStrong" numberOfLines={2}>
                  {title}
                </AppText>
              ) : null}
              {subtitle ? (
                <AppText
                  variant="micro"
                  color="textSecondary"
                  numberOfLines={1}
                >
                  {subtitle}
                </AppText>
              ) : null}
            </VStack>
            <HStack align="center" justify="between" gap="xs">
              <VStack gap="xxs" flex={1}>
                {item.paymentMode === 'coins' ? (
                  <CoinAmount
                    amount={item.coinPrice}
                    size="sm"
                    tint={colors.brandAccent}
                    withUnit
                  />
                ) : (
                  <Price
                    price={item.price}
                    mrp={item.mrp}
                    currency={item.currency}
                    size="sm"
                  />
                )}
                {item.rating.count > 0 ? (
                  <RatingStars
                    value={item.rating.average}
                    count={item.rating.count}
                    size="sm"
                  />
                ) : null}
              </VStack>
              {ad.link ? (
                <HStack
                  align="center"
                  gap="xxs"
                  style={[styles.cta, { backgroundColor: colors.brandAccent }]}
                >
                  <AppText
                    variant="micro"
                    numberOfLines={1}
                    style={[
                      styles.ctaText,
                      { color: colors.primaryForeground },
                    ]}
                  >
                    {cta}
                  </AppText>
                  <Icon
                    as={ArrowRight}
                    size="xs"
                    tint={colors.primaryForeground}
                  />
                </HStack>
              ) : null}
            </HStack>
          </VStack>
        </HStack>
      </Pressable>
    );
  }

  // Words alone, on the team's colour.
  const tint =
    ad.tone === 'dark'
      ? DARK
      : ad.tone === 'success'
      ? colors.success
      : ad.tone === 'accent'
      ? colors.primary
      : colors.brandAccent;
  const onLight = readableOn(tint) === 'dark';
  const ink = onLight ? DARK : LIGHT;
  return (
    <Pressable
      onPress={press}
      feedback="opacity"
      disabled={!ad.link}
      accessibilityRole={ad.link ? 'button' : 'text'}
      accessibilityLabel={words}
      style={{ width, height }}
    >
      <View style={[styles.frame, styles.words, { backgroundColor: tint }]}>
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
          <AdTag label={label} onImage />
          {title ? (
            <AppText variant="h3" numberOfLines={2} style={{ color: ink }}>
              {title}
            </AppText>
          ) : null}
          {subtitle ? (
            <AppText
              variant="micro"
              numberOfLines={2}
              style={{ color: withAlpha(ink, 0.8) }}
            >
              {subtitle}
            </AppText>
          ) : null}
          {ad.ctaLabel && ad.link ? (
            <HStack
              align="center"
              gap="xxs"
              style={[styles.cta, styles.ctaOnTint]}
            >
              <AppText
                variant="micro"
                numberOfLines={1}
                style={[styles.ctaText, { color: DARK }]}
              >
                {ad.ctaLabel}
              </AppText>
              <Icon as={ArrowRight} size="xs" tint={DARK} />
            </HStack>
          ) : null}
        </VStack>
      </View>
    </Pressable>
  );
});

AdCard.displayName = 'AdCard';

interface GridAdProps {
  ad: ShopAd;
  label: string;
  onPress: (ad: ShopAd) => void;
}

/** One ad across both columns of a product grid, as wide as the row it sits in. */
export const GridAd = memo(({ ad, label, onPress }: GridAdProps) => {
  const [width, setWidth] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const next = Math.floor(event.nativeEvent.layout.width);
    setWidth(prev => (prev === next ? prev : next));
  }, []);
  return (
    <View onLayout={onLayout} style={styles.gridAd}>
      {width > 0 ? (
        <AdCard ad={ad} label={label} width={width} onPress={onPress} />
      ) : (
        <View style={{ aspectRatio: AD_ASPECT }} />
      )}
    </View>
  );
});

GridAd.displayName = 'GridAd';

interface CarouselProps {
  ads: readonly ShopAd[];
  label: string;
  /** Seconds each stays before the next slides in; 0 leaves it to the member. */
  seconds: number;
  onPress: (ad: ShopAd) => void;
}

/**
 * A row of ads that turns by itself and swipes (D-130) — on the shop's
 * front and on a product page. A touch holds it until the swipe settles,
 * the way the offer banners do.
 */
export const SponsoredCarousel = memo(
  ({ ads, label, seconds, onPress }: CarouselProps) => {
    const { colors } = useTheme();
    const [width, setWidth] = useState(0);
    const [page, setPage] = useState(0);
    const list = useRef<FlatList<ShopAd>>(null);
    const held = useRef(false);
    const shown = useRef(0);
    shown.current = page;
    const height = width > 0 ? Math.round(width / AD_ASPECT) : 0;

    const onLayout = useCallback((event: LayoutChangeEvent) => {
      const next = Math.floor(event.nativeEvent.layout.width);
      setWidth(prev => (prev === next ? prev : next));
    }, []);

    const ids = ads.map(ad => ad.id).join('|');
    useEffect(() => setPage(0), [ids]);

    useEffect(() => {
      if (seconds <= 0 || ads.length < 2 || width === 0) return undefined;
      const timer = setInterval(() => {
        if (held.current) return;
        const next = (shown.current + 1) % ads.length;
        list.current?.scrollToOffset({ offset: next * width, animated: true });
        setPage(next);
      }, seconds * 1000);
      return () => clearInterval(timer);
    }, [ads.length, seconds, width]);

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

    const renderAd = useCallback<ListRenderItem<ShopAd>>(
      ({ item }) => (
        <AdCard ad={item} label={label} width={width} onPress={onPress} />
      ),
      [label, onPress, width],
    );

    if (ads.length === 0) return null;

    return (
      <VStack gap="sm" accessibilityLabel={`${label} products`}>
        <View onLayout={onLayout} style={[styles.carousel, { height }]}>
          {width > 0 ? (
            <FlatList
              ref={list}
              data={ads as ShopAd[]}
              keyExtractor={ad => ad.id}
              renderItem={renderAd}
              horizontal
              pagingEnabled
              scrollEnabled={ads.length > 1}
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
        {ads.length > 1 ? (
          <HStack
            justify="center"
            gap="xs"
            accessibilityLabel={`${page + 1} of ${ads.length}`}
          >
            {ads.map((ad, index) => (
              <View
                key={ad.id}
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
        ) : null}
      </VStack>
    );
  },
);

SponsoredCarousel.displayName = 'SponsoredCarousel';

const styles = StyleSheet.create({
  frame: { flex: 1, borderRadius: radius.xl, overflow: 'hidden' },
  product: { borderWidth: 1 },
  emojiWell: { alignItems: 'center', justifyContent: 'center' },
  words: { padding: spacing.md },
  tag: {
    alignSelf: 'flex-start',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
  },
  tagOnImage: { position: 'absolute', top: spacing.sm, left: spacing.sm },
  cta: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  ctaOnTint: { backgroundColor: 'rgba(255, 255, 255, 0.92)' },
  ctaText: { fontWeight: '700' },
  carousel: { width: '100%' },
  gridAd: { paddingHorizontal: spacing.xs, paddingVertical: spacing.sm },
  dot: { height: DOT, borderRadius: DOT / 2 },
});
