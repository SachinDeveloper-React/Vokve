import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
  useWindowDimensions,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { moderateScale } from '../../theme/responsive';
import { spacing, radius } from '../../theme';
import { AppImage } from '../media/AppImage';
import { Emoji } from '../media/Emoji';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';
import { Pressable } from '../form/Pressable';
import { ZoomableImage } from './ZoomableImage';

interface Props {
  visible: boolean;
  images: string[];
  /** The photo it opens on. */
  index: number;
  title: string;
  emoji: string;
  onClose: (index: number) => void;
}

const THUMB = moderateScale(52);
const INK = 'rgba(248, 250, 252, 1)';
const BACKDROP = 'rgba(0, 0, 0, 1)';

/**
 * The product's photos full screen, the way a shop app previews them: one
 * at a time on black, swipe between them, pinch or double-tap to look
 * closer, a strip of thumbnails to jump, and the count at the top.
 *
 * Closing hands back the photo it was on, so the page underneath shows the
 * same one.
 */
export const ImagePreview = memo(
  ({ visible, images, index, title, emoji, onClose }: Props) => {
    const insets = useSafeAreaInsets();
    const { width, height } = useWindowDimensions();
    const [page, setPage] = useState(index);
    const [zoomed, setZoomed] = useState(false);
    const [resetKey, setResetKey] = useState(0);
    const list = useRef<FlatList<string>>(null);
    const photos = images.length > 0 ? images : [''];
    const stageHeight = Math.max(
      0,
      height - insets.top - insets.bottom - THUMB - moderateScale(120),
    );

    useEffect(() => {
      if (!visible) return;
      setPage(index);
      setZoomed(false);
      setResetKey(key => key + 1);
    }, [index, visible]);

    const onScrollEnd = useCallback(
      (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const next = Math.round(event.nativeEvent.contentOffset.x / width);
        if (next !== page) {
          setPage(next);
          setResetKey(key => key + 1);
        }
      },
      [page, width],
    );

    const jumpTo = useCallback((next: number) => {
      setPage(next);
      setZoomed(false);
      setResetKey(key => key + 1);
      list.current?.scrollToIndex({ index: next, animated: true });
    }, []);

    const close = useCallback(() => onClose(page), [onClose, page]);

    const renderPage = useCallback<ListRenderItem<string>>(
      ({ item: uri }) => (
        <View style={[styles.page, { width, height: stageHeight }]}>
          <ZoomableImage
            uri={uri || null}
            width={width}
            height={stageHeight}
            label={title}
            onZoomChange={setZoomed}
            resetKey={resetKey}
            fallback={
              <Emoji size={moderateScale(96)} label={title}>
                {emoji}
              </Emoji>
            }
          />
        </View>
      ),
      [emoji, resetKey, stageHeight, title, width],
    );

    const getItemLayout = useCallback(
      (_: unknown, at: number) => ({
        length: width,
        offset: width * at,
        index: at,
      }),
      [width],
    );

    return (
      <Modal
        visible={visible}
        animationType="fade"
        onRequestClose={close}
        statusBarTranslucent
        supportedOrientations={['portrait']}
      >
        <StatusBar barStyle="light-content" />
        <View
          style={[
            styles.root,
            { paddingTop: insets.top, paddingBottom: insets.bottom },
          ]}
        >
          <View style={styles.top}>
            <AppText variant="bodyStrong" style={styles.ink}>
              {`${page + 1} / ${photos.length}`}
            </AppText>
            <Pressable
              onPress={close}
              feedback="opacity"
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Close photos"
              style={styles.close}
            >
              <Icon as={X} size="md" tint={INK} />
            </Pressable>
          </View>

          <FlatList
            ref={list}
            data={photos}
            keyExtractor={(uri, at) => `${at}:${uri}`}
            renderItem={renderPage}
            horizontal
            pagingEnabled
            scrollEnabled={!zoomed && photos.length > 1}
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={Math.min(index, photos.length - 1)}
            getItemLayout={getItemLayout}
            onMomentumScrollEnd={onScrollEnd}
            style={styles.stage}
          />

          <AppText
            variant="caption"
            numberOfLines={1}
            style={[styles.ink, styles.title]}
          >
            {title}
          </AppText>

          {photos.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbs}
            >
              {photos.map((uri, at) => (
                <Pressable
                  key={`${at}:${uri}`}
                  onPress={() => jumpTo(at)}
                  feedback="opacity"
                  accessibilityRole="button"
                  accessibilityState={{ selected: at === page }}
                  accessibilityLabel={`Photo ${at + 1} of ${photos.length}`}
                  style={[styles.thumb, at === page && styles.thumbOn]}
                >
                  <AppImage
                    uri={uri}
                    width={THUMB}
                    height={THUMB}
                    radius="sm"
                    resizeMode="cover"
                  />
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
        </View>
      </Modal>
    );
  },
);

ImagePreview.displayName = 'ImagePreview';

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BACKDROP },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.base,
  },
  close: {
    position: 'absolute',
    right: spacing.base,
    padding: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  ink: { color: INK },
  stage: { flexGrow: 0 },
  page: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  title: {
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    opacity: 0.8,
  },
  thumbs: {
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  thumb: {
    borderRadius: radius.sm + 2,
    borderWidth: 2,
    borderColor: 'transparent',
    opacity: 0.6,
  },
  thumbOn: { borderColor: INK, opacity: 1 },
});
