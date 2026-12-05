import React, { memo, useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { radius, spacing, useTheme } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import { withAlpha } from '../../utils/color';
import { Pressable } from '../form/Pressable';
import { AppImage } from '../media/AppImage';
import { AppText } from '../ui/AppText';
import { ImagePreview } from './ImagePreview';

export interface StripPhoto {
  url: string;
  /** Drawn over the photo — "Being checked" on the writer's own new one. */
  label?: string | null;
}

interface Props {
  photos: readonly StripPhoto[];
  /** What the full-screen view is titled — the product's name. */
  title: string;
  size?: number;
  /**
   * Every photo there is, where the strip shows only some: the last tile
   * reads "+N" for the rest.
   */
  total?: number;
  /** Where "+N" leads — the page with every review. */
  onPressMore?: () => void;
}

const DEFAULT_SIZE = moderateScale(64);

/**
 * A row of review photos (D-130) — under one review, or the "Customer
 * photos" across all of a product's reviews. A tap opens them full screen
 * to swipe and zoom, the way the product's own photos open.
 */
export const ReviewPhotoStrip = memo(
  ({ photos, title, size = DEFAULT_SIZE, total, onPressMore }: Props) => {
    const { colors } = useTheme();
    const [open, setOpen] = useState<number | null>(null);
    const close = useCallback(() => setOpen(null), []);
    if (photos.length === 0) return null;
    const more = Math.max(0, (total ?? photos.length) - photos.length);

    return (
      <>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.row}
        >
          {photos.map((photo, index) => {
            const isMore = more > 0 && index === photos.length - 1;
            return (
              <Pressable
                key={`${photo.url}-${index}`}
                onPress={() =>
                  isMore && onPressMore ? onPressMore() : setOpen(index)
                }
                feedback="opacity"
                accessibilityRole="imagebutton"
                accessibilityLabel={
                  isMore
                    ? `${more} more photos`
                    : `Photo ${index + 1} of ${photos.length}`
                }
                style={[styles.tile, { width: size, height: size }]}
              >
                <AppImage
                  uri={photo.url}
                  width={size}
                  height={size}
                  radius="none"
                  resizeMode="cover"
                />
                {isMore ? (
                  <View
                    style={[
                      styles.cover,
                      { backgroundColor: withAlpha(colors.foreground, 0.55) },
                    ]}
                  >
                    <AppText
                      variant="bodyStrong"
                      style={{ color: colors.background }}
                    >
                      {`+${more}`}
                    </AppText>
                  </View>
                ) : photo.label ? (
                  <View
                    style={[
                      styles.label,
                      { backgroundColor: withAlpha(colors.foreground, 0.6) },
                    ]}
                  >
                    <AppText
                      variant="miniMicro"
                      numberOfLines={1}
                      style={{ color: colors.background }}
                    >
                      {photo.label}
                    </AppText>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
        <ImagePreview
          visible={open !== null}
          images={photos.map(photo => photo.url)}
          index={open ?? 0}
          title={title}
          emoji="📷"
          onClose={close}
        />
      </>
    );
  },
);

ReviewPhotoStrip.displayName = 'ReviewPhotoStrip';

const styles = StyleSheet.create({
  row: { gap: spacing.sm },
  tile: { borderRadius: radius.md, overflow: 'hidden' },
  cover: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 2,
    alignItems: 'center',
  },
});
