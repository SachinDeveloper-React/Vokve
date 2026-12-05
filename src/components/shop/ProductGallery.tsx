import React, { memo, useCallback, useRef, useState } from 'react';
import {
  FlatList,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Expand } from 'lucide-react-native';
import { useThemedStyles, type ThemeShape } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import type { ShopItem } from '../../types/models';
import { withAlpha } from '../../utils/color';
import { HStack } from '../layout/Stack';
import { AppImage } from '../media/AppImage';
import { Emoji } from '../media/Emoji';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';
import { Pressable } from '../form/Pressable';
import { ImagePreview } from './ImagePreview';
import { WishlistButton } from './WishlistButton';
import { discountPercent } from './discount';

interface Props {
  item: ShopItem;
}

const THUMB = moderateScale(58);
const DOT = moderateScale(6);

const makeStyles = ({ colors, spacing, radius }: ThemeShape) =>
  StyleSheet.create({
    well: {
      width: '100%',
      aspectRatio: 1,
      borderRadius: radius.xl,
      backgroundColor: colors.muted,
      overflow: 'hidden',
    },
    slide: { alignItems: 'center', justifyContent: 'center' },
    soldOut: { opacity: 0.5 },
    heart: { position: 'absolute', top: spacing.md, right: spacing.md },
    off: {
      position: 'absolute',
      top: spacing.md,
      left: spacing.md,
      paddingVertical: spacing.xxs,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      backgroundColor: colors.success,
    },
    offText: { color: colors.primaryForeground, fontWeight: '700' },
    counter: {
      position: 'absolute',
      bottom: spacing.md,
      right: spacing.md,
      paddingVertical: spacing.xxs,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.pill,
      backgroundColor: withAlpha('rgba(15, 23, 42, 1)', 0.62),
    },
    counterText: { color: 'rgba(248, 250, 252, 1)' },
    dots: {
      position: 'absolute',
      bottom: spacing.md,
      left: 0,
      right: 0,
    },
    dot: {
      width: DOT,
      height: DOT,
      borderRadius: DOT / 2,
      backgroundColor: withAlpha(colors.foreground, 0.25),
    },
    dotOn: { width: DOT * 2.5, backgroundColor: colors.brandAccent },
    thumbs: { gap: spacing.sm, paddingTop: spacing.md },
    thumb: {
      borderRadius: radius.md,
      borderWidth: 2,
      borderColor: 'transparent',
      padding: 2,
    },
    thumbOn: { borderColor: colors.brandAccent },
  });

/**
 * The product's photos, first thing on its page: one large square at a
 * time to swipe through, the count in the corner, the heart, how much is
 * off the list price, and a strip of thumbnails under it to jump to one.
 * A tap opens them full screen, where they can be zoomed (RULES R21).
 *
 * Until an item has photos the well shows its emoji instead — one page, so
 * no count and no strip: promising pictures that are not there would be a
 * lie the member swipes to discover.
 */
export const ProductGallery = memo(({ item }: Props) => {
  const styles = useThemedStyles(makeStyles);
  const [side, setSide] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [preview, setPreview] = useState<number | null>(null);
  const list = useRef<FlatList<string | null>>(null);
  const pages = item.images.length > 0 ? item.images : [null];
  const off = discountPercent(item);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const next = Math.floor(event.nativeEvent.layout.width);
    setSide(prev => (prev === next ? prev : next));
  }, []);

  const onScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!side) return;
      setPage(Math.round(event.nativeEvent.contentOffset.x / side));
    },
    [side],
  );

  const show = useCallback((index: number, animated = true) => {
    setPage(index);
    list.current?.scrollToIndex({ index, animated });
  }, []);

  const onClosePreview = useCallback(
    (index: number) => {
      setPreview(null);
      if (index !== page) show(index, false);
    },
    [page, show],
  );

  const renderPage = useCallback<ListRenderItem<string | null>>(
    ({ item: uri, index }) =>
      side ? (
        <Pressable
          onPress={() => (uri ? setPreview(index) : undefined)}
          feedback="none"
          disabled={!uri}
          accessibilityRole={uri ? 'imagebutton' : 'image'}
          accessibilityLabel={
            uri
              ? `${item.title}, photo ${index + 1} of ${pages.length}`
              : item.title
          }
          accessibilityHint={uri ? 'Opens the photos full screen' : undefined}
          style={[styles.slide, { width: side, height: side }]}
        >
          <AppImage
            uri={uri}
            width={side}
            height={side}
            radius="none"
            resizeMode="cover"
            fallback={
              <Emoji size={moderateScale(88)} label={item.title}>
                {item.emoji}
              </Emoji>
            }
          />
        </Pressable>
      ) : null,
    [item.emoji, item.title, pages.length, side, styles.slide],
  );

  const getItemLayout = useCallback(
    (_: unknown, index: number) => ({
      length: side ?? 0,
      offset: (side ?? 0) * index,
      index,
    }),
    [side],
  );

  return (
    <View>
      <View
        style={[styles.well, !item.inStock && styles.soldOut]}
        onLayout={onLayout}
      >
        {side ? (
          <FlatList
            ref={list}
            data={pages}
            keyExtractor={(uri, index) => `${index}:${uri ?? 'emoji'}`}
            renderItem={renderPage}
            horizontal
            pagingEnabled
            scrollEnabled={pages.length > 1}
            showsHorizontalScrollIndicator={false}
            getItemLayout={getItemLayout}
            onMomentumScrollEnd={onScrollEnd}
          />
        ) : null}

        {off > 0 ? (
          <View style={styles.off} pointerEvents="none">
            <AppText variant="micro" style={styles.offText}>
              {`${off}% OFF`}
            </AppText>
          </View>
        ) : null}

        {pages.length > 1 ? (
          <>
            {pages.length <= 8 ? (
              <HStack
                justify="center"
                gap="xs"
                style={styles.dots}
                pointerEvents="none"
              >
                {pages.map((_, index) => (
                  <View
                    key={index}
                    style={[styles.dot, index === page && styles.dotOn]}
                  />
                ))}
              </HStack>
            ) : null}
            <HStack
              align="center"
              gap="xxs"
              style={styles.counter}
              pointerEvents="none"
              accessibilityLabel={`Photo ${page + 1} of ${pages.length}`}
            >
              <Icon as={Expand} size="xs" tint="rgba(248, 250, 252, 1)" />
              <AppText variant="micro" style={styles.counterText}>
                {`${page + 1}/${pages.length}`}
              </AppText>
            </HStack>
          </>
        ) : null}
      </View>

      <View style={styles.heart}>
        <WishlistButton item={item} size="md" />
      </View>

      {pages.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.thumbs}
        >
          {item.images.map((uri, index) => (
            <Pressable
              key={`${index}:${uri}`}
              onPress={() => show(index)}
              feedback="opacity"
              accessibilityRole="button"
              accessibilityState={{ selected: index === page }}
              accessibilityLabel={`Show photo ${index + 1}`}
              style={[styles.thumb, index === page && styles.thumbOn]}
            >
              <AppImage
                uri={uri}
                width={THUMB}
                height={THUMB}
                radius="sm"
                resizeMode="cover"
                fallback={
                  <Emoji size="md" label={item.title}>
                    {item.emoji}
                  </Emoji>
                }
              />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {item.images.length > 0 ? (
        <ImagePreview
          visible={preview !== null}
          images={item.images}
          index={preview ?? page}
          title={item.title}
          emoji={item.emoji}
          onClose={onClosePreview}
        />
      ) : null}
    </View>
  );
});

ProductGallery.displayName = 'ProductGallery';
