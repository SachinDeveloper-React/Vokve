import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  type GestureResponderEvent,
} from 'react-native';
import { AppImage } from '../media/AppImage';
import { Pressable } from '../form/Pressable';

interface Props {
  uri: string | null;
  width: number;
  height: number;
  /** Read out for the photo, and shown when it fails to load. */
  label: string;
  fallback: React.ReactNode;
  /** Zoomed in or back out — the pager stops swiping while a photo is zoomed. */
  onZoomChange?: (zoomed: boolean) => void;
  /** Bumped by the pager when this photo scrolls away, so it opens unzoomed next time. */
  resetKey?: number;
}

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 280;

const distance = (event: GestureResponderEvent): number => {
  const [a, b] = event.nativeEvent.touches;
  if (!a || !b) return 0;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
};

/**
 * One photo that can be looked at closely: pinch to zoom, drag about once
 * zoomed, double-tap to zoom in and again to come back out.
 *
 * Plain React Native — a responder and `Animated` — rather than a gesture
 * library, so the preview ships in an over-the-air update with no native
 * module to install. A photo at its normal size claims no gesture at all,
 * so a one-finger swipe still turns the page; only two fingers, or a photo
 * already zoomed, are held here.
 */
export const ZoomableImage = memo(
  ({ uri, width, height, label, fallback, onZoomChange, resetKey }: Props) => {
    const scale = useRef(new Animated.Value(1)).current;
    const x = useRef(new Animated.Value(0)).current;
    const y = useRef(new Animated.Value(0)).current;
    const now = useRef({ scale: 1, x: 0, y: 0 });
    const start = useRef({ scale: 1, x: 0, y: 0, distance: 0 });
    const lastTap = useRef(0);
    const zoomed = useRef(false);
    const onZoom = useRef(onZoomChange);
    onZoom.current = onZoomChange;

    const bounded = useCallback(
      (s: number, nx: number, ny: number) => {
        const maxX = (width * (s - 1)) / 2;
        const maxY = (height * (s - 1)) / 2;
        return {
          scale: s,
          x: Math.min(maxX, Math.max(-maxX, nx)),
          y: Math.min(maxY, Math.max(-maxY, ny)),
        };
      },
      [height, width],
    );

    const show = useCallback(
      (next: { scale: number; x: number; y: number }, animate: boolean) => {
        now.current = next;
        const isZoomed = next.scale > 1.01;
        if (isZoomed !== zoomed.current) {
          zoomed.current = isZoomed;
          onZoom.current?.(isZoomed);
        }
        if (!animate) {
          scale.setValue(next.scale);
          x.setValue(next.x);
          y.setValue(next.y);
          return;
        }
        Animated.parallel([
          Animated.spring(scale, {
            toValue: next.scale,
            useNativeDriver: true,
            bounciness: 0,
          }),
          Animated.spring(x, {
            toValue: next.x,
            useNativeDriver: true,
            bounciness: 0,
          }),
          Animated.spring(y, {
            toValue: next.y,
            useNativeDriver: true,
            bounciness: 0,
          }),
        ]).start();
      },
      [scale, x, y],
    );

    // Swiped away and back: it opens at its normal size.
    useEffect(() => {
      show({ scale: 1, x: 0, y: 0 }, false);
    }, [resetKey, show]);

    const responder = useMemo(
      () =>
        PanResponder.create({
          onStartShouldSetPanResponder: () => false,
          onMoveShouldSetPanResponder: event =>
            event.nativeEvent.touches.length >= 2 || now.current.scale > 1.01,
          onMoveShouldSetPanResponderCapture: event =>
            event.nativeEvent.touches.length >= 2,
          // While zoomed the drag is ours; the pager does not get it.
          onPanResponderTerminationRequest: () => now.current.scale <= 1.01,
          onPanResponderGrant: event => {
            start.current = { ...now.current, distance: distance(event) };
          },
          onPanResponderMove: (event, gesture) => {
            if (event.nativeEvent.touches.length >= 2) {
              const d = distance(event);
              if (start.current.distance === 0) {
                start.current = { ...now.current, distance: d };
                return;
              }
              const s = Math.min(
                MAX_SCALE,
                Math.max(1, (start.current.scale * d) / start.current.distance),
              );
              show(bounded(s, now.current.x, now.current.y), false);
              return;
            }
            // One finger left after a pinch: carry on from here as a drag.
            if (start.current.distance !== 0) {
              start.current = {
                ...now.current,
                x: now.current.x - gesture.dx,
                y: now.current.y - gesture.dy,
                distance: 0,
              };
            }
            show(
              bounded(
                now.current.scale,
                start.current.x + gesture.dx,
                start.current.y + gesture.dy,
              ),
              false,
            );
          },
          onPanResponderRelease: () => {
            if (now.current.scale < 1.05) show({ scale: 1, x: 0, y: 0 }, true);
          },
          onPanResponderTerminate: () => {
            if (now.current.scale < 1.05) show({ scale: 1, x: 0, y: 0 }, true);
          },
        }),
      [bounded, show],
    );

    const onPress = useCallback(
      (event: GestureResponderEvent) => {
        const at = Date.now();
        if (at - lastTap.current > DOUBLE_TAP_MS) {
          lastTap.current = at;
          return;
        }
        lastTap.current = 0;
        if (now.current.scale > 1.01) {
          show({ scale: 1, x: 0, y: 0 }, true);
          return;
        }
        // Zoom in on the spot tapped, not the middle.
        const { locationX, locationY } = event.nativeEvent;
        const s = DOUBLE_TAP_SCALE;
        show(
          bounded(
            s,
            (width / 2 - locationX) * (s - 1),
            (height / 2 - locationY) * (s - 1),
          ),
          true,
        );
      },
      [bounded, height, show, width],
    );

    return (
      <Animated.View
        {...responder.panHandlers}
        style={[
          styles.frame,
          { width, height },
          { transform: [{ translateX: x }, { translateY: y }, { scale }] },
        ]}
      >
        <Pressable
          onPress={onPress}
          feedback="none"
          accessibilityRole="image"
          accessibilityLabel={label}
          accessibilityHint="Double-tap to zoom"
        >
          <AppImage
            uri={uri}
            width={width}
            height={height}
            radius="none"
            resizeMode="contain"
            style={styles.image}
            fallback={fallback}
          />
        </Pressable>
      </Animated.View>
    );
  },
);

ZoomableImage.displayName = 'ZoomableImage';

const styles = StyleSheet.create({
  frame: { alignItems: 'center', justifyContent: 'center' },
  image: { backgroundColor: 'transparent' },
});
