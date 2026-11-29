import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable as RNPressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import LinearGradient from 'react-native-linear-gradient';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowRight, Check, Copy, X } from 'lucide-react-native';
import { mediaUri } from '../../services/api/mediaUri';
import { duration, radius, spacing, useTheme } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import type { ThemeColors } from '../../theme';
import type { LaunchPopup } from '../../types/models';
import { readableOn, withAlpha } from '../../utils/color';
import { Pressable } from '../form/Pressable';
import { HStack, VStack } from '../layout/Stack';
import { Emoji } from '../media/Emoji';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';

export interface LaunchPopupModalProps {
  /** What this open shows, in order. One is a window; several are a carousel. */
  popups: LaunchPopup[];
  /** Seconds a carousel stays on one before moving on; 0 waits for a swipe. */
  autoAdvanceSeconds: number;
  /** A page was put on screen — once per page per window. */
  onView: (popup: LaunchPopup) => void;
  /** The picture or the button was tapped. The window closes itself. */
  onTap: (popup: LaunchPopup) => void;
  /** Closed by the cross, the back button or a tap outside, on this page. */
  onClose: (popup: LaunchPopup) => void;
  /** "Don't show this again", for this page. */
  onNever: (popup: LaunchPopup) => void;
  /** The window has gone — whatever closed it. */
  onDone: () => void;
}

const SHAPES: Record<string, number> = {
  '1:1': 1,
  '4:5': 4 / 5,
  '3:4': 3 / 4,
  '2:3': 2 / 3,
  '9:16': 9 / 16,
  '16:9': 16 / 9,
};
/** Width over height for a shape this build knows; 4:5 — the usual app-open ad — for one it does not. */
export const ratioOf = (aspect: string): number => SHAPES[aspect] ?? 4 / 5;

/** The tint a pop-up asks for, as this theme draws it. */
function tintOf(accent: string, colors: ThemeColors): string {
  switch (accent) {
    case 'gold':
      return colors.gold;
    case 'success':
      return colors.success;
    case 'primary':
      return colors.primary;
    default:
      return colors.brandAccent;
  }
}

const CLOSE = moderateScale(34);
const MAX_WIDTH = moderateScale(400);

/**
 * The app-open pop-up (RULES M14): an offer, a new product or a sponsor's ad
 * in a window over Home, the moment the app opens — the shape every shopping
 * app has, drawn from what the panel chose.
 *
 * Three layouts. **image**: the picture is the ad — tapping it is the tap —
 * with the button under it when there is one. **card**: a heading, a line,
 * maybe a coupon, on the app's own card, with a picture or a big glyph on
 * top. **fullscreen**: the picture covers the screen, the button at its foot.
 *
 * Several at once are a carousel — swiped, or moving on by itself until it
 * is touched — with dots under it. Each page counts as seen when it is on
 * screen, not when it arrives: the figures the panel reads, and a sponsor's
 * impression budget, are pages people actually saw.
 *
 * The cross can wait a few seconds (the panel's `closeAfterSeconds`, never
 * more than five) and counts them down; until then neither the back button
 * nor a tap outside closes it either, or the wait would mean nothing. After
 * that, all three do — a window a member cannot leave is a member who
 * leaves the app.
 */
export const LaunchPopupModal = memo(
  ({ popups: given, autoAdvanceSeconds, onView, onTap, onClose, onNever, onDone }: LaunchPopupModalProps) => {
    const { colors } = useTheme();
    const insets = useSafeAreaInsets();
    const { width: screenWidth, height: screenHeight } = useWindowDimensions();
    const [popups, setPopups] = useState(given);
    const [index, setIndex] = useState(0);
    const [visible, setVisible] = useState(true);
    const list = useRef<FlatList<LaunchPopup>>(null);
    const touched = useRef(false);
    const seen = useRef(new Set<string>());

    const wait = Math.max(0, Math.min(5, ...popups.map(popup => popup.closeAfterSeconds)));
    const [left, setLeft] = useState(wait);
    const canClose = left <= 0;

    const current = popups[Math.min(index, popups.length - 1)] ?? null;
    const fullscreen = current?.layout === 'fullscreen';
    const width = Math.min(screenWidth - spacing.xl * 2, MAX_WIDTH);
    // The tallest a picture may be, so a tall ad on a short phone still leaves
    // room for its button and the dots.
    const maxPicture = (screenHeight - insets.top - insets.bottom) * 0.62;

    // In and out: a short fade and lift, on the UI thread.
    const shown = useSharedValue(0);
    useEffect(() => {
      shown.value = withTiming(visible ? 1 : 0, { duration: duration.normal });
    }, [shown, visible]);
    const backdrop = useAnimatedStyle(() => ({ opacity: shown.value }));
    const lift = useAnimatedStyle(() => ({
      opacity: shown.value,
      transform: [{ scale: 0.94 + shown.value * 0.06 }],
    }));

    // Counted as seen when it is on screen.
    useEffect(() => {
      if (!visible || !current || seen.current.has(current.id)) return;
      seen.current.add(current.id);
      onView(current);
    }, [current, onView, visible]);

    // Counted from when the window opened, not tick by tick, so a slow
    // frame never stretches the wait past what the panel set.
    useEffect(() => {
      if (wait <= 0) return;
      const openedAt = Date.now();
      const timer = setInterval(() => {
        const next = Math.max(0, wait - Math.floor((Date.now() - openedAt) / 1000));
        setLeft(next);
        if (next <= 0) clearInterval(timer);
      }, 250);
      return () => clearInterval(timer);
      // The wait is the window's from its first paint; a page turned down
      // later does not restart it.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Moves on by itself until somebody touches it.
    useEffect(() => {
      if (!visible || popups.length < 2 || autoAdvanceSeconds <= 0 || touched.current) return;
      const timer = setTimeout(() => {
        if (touched.current) return;
        const next = (index + 1) % popups.length;
        list.current?.scrollToOffset({ offset: next * width, animated: true });
        setIndex(next);
      }, autoAdvanceSeconds * 1000);
      return () => clearTimeout(timer);
    }, [autoAdvanceSeconds, index, popups.length, visible, width]);

    const finish = useCallback(() => {
      setVisible(false);
      // Long enough for the fade; the caller navigates after this, never
      // under a window still on its way out.
      setTimeout(onDone, duration.normal);
    }, [onDone]);

    const close = useCallback(() => {
      if (!canClose || !visible) return;
      if (current) onClose(current);
      finish();
    }, [canClose, current, finish, onClose, visible]);

    const tap = useCallback(
      (popup: LaunchPopup) => {
        if (!visible) return;
        onTap(popup);
        finish();
      },
      [finish, onTap, visible],
    );

    const never = useCallback(
      (popup: LaunchPopup) => {
        if (!visible) return;
        onNever(popup);
        const rest = popups.filter(row => row.id !== popup.id);
        if (rest.length === 0) {
          finish();
          return;
        }
        setPopups(rest);
        setIndex(value => Math.min(value, rest.length - 1));
      },
      [finish, onNever, popups, visible],
    );

    const onScrollEnd = useCallback(
      (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const next = Math.round(event.nativeEvent.contentOffset.x / width);
        if (next !== index && next >= 0 && next < popups.length) setIndex(next);
      },
      [index, popups.length, width],
    );

    const renderPage = useCallback(
      ({ item }: { item: LaunchPopup }) => (
        <View style={{ width }}>
          {item.layout === 'card' ? (
            <CardPage popup={item} width={width} maxPicture={maxPicture} onTap={tap} onClose={close} onNever={never} />
          ) : (
            <ImagePage popup={item} width={width} maxPicture={maxPicture} onTap={tap} onNever={never} />
          )}
        </View>
      ),
      [close, maxPicture, never, tap, width],
    );

    const layoutOf = useCallback(
      (_: ArrayLike<LaunchPopup> | null | undefined, at: number) => ({ length: width, offset: width * at, index: at }),
      [width],
    );

    if (!current) return null;

    const closeButton = (
      <Pressable
        onPress={close}
        disabled={!canClose}
        accessibilityRole="button"
        accessibilityLabel={canClose ? 'Close' : `Close in ${left} seconds`}
        accessibilityState={{ disabled: !canClose }}
        hitSlop={12}
        style={styles.close}
        testID="launch-popup-close"
      >
        {canClose ? (
          <Icon as={X} size="sm" tint="rgba(248, 250, 252, 1)" />
        ) : (
          <AppText variant="micro" style={styles.countdown}>
            {left}
          </AppText>
        )}
      </Pressable>
    );

    return (
      <Modal
        visible
        transparent
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <View style={styles.root} accessibilityViewIsModal testID="launch-popup">
          <Animated.View style={[StyleSheet.absoluteFill, backdrop]}>
            <RNPressable
              style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlayHeavy }]}
              onPress={current.backdropCloses ? close : undefined}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              testID="launch-popup-backdrop"
            />
          </Animated.View>

          {fullscreen ? (
            <Animated.View style={[StyleSheet.absoluteFill, lift]}>
              <FullScreenPage popup={current} onTap={tap} onNever={never} insets={insets} />
              <View style={[styles.fullClose, { top: insets.top + spacing.md }]}>{closeButton}</View>
            </Animated.View>
          ) : (
            <Animated.View style={[styles.window, { width }, lift]}>
              <View style={styles.closeRow}>{closeButton}</View>
              <FlatList
                ref={list}
                data={popups}
                keyExtractor={popup => popup.id}
                renderItem={renderPage}
                horizontal
                pagingEnabled
                bounces={false}
                showsHorizontalScrollIndicator={false}
                scrollEnabled={popups.length > 1}
                getItemLayout={layoutOf}
                onScrollBeginDrag={() => {
                  touched.current = true;
                }}
                onMomentumScrollEnd={onScrollEnd}
                style={[styles.pages, { width }]}
                testID="launch-popup-pages"
              />
              {popups.length > 1 ? (
                <HStack align="center" justify="center" gap="xs" style={styles.dots} accessibilityLabel={`${index + 1} of ${popups.length}`}>
                  {popups.map((popup, at) => (
                    <View
                      key={popup.id}
                      style={[styles.dot, at === index ? styles.dotOn : null]}
                    />
                  ))}
                </HStack>
              ) : null}
            </Animated.View>
          )}
        </View>
      </Modal>
    );
  },
);

LaunchPopupModal.displayName = 'LaunchPopupModal';

interface PageProps {
  popup: LaunchPopup;
  width: number;
  maxPicture: number;
  onTap: (popup: LaunchPopup) => void;
  onNever: (popup: LaunchPopup) => void;
}

/** The picture sized to the window, or narrower when it would be too tall for the phone. */
function pictureSize(popup: LaunchPopup, width: number, maxPicture: number) {
  const ratio = ratioOf(popup.aspect);
  const height = width / ratio;
  return height <= maxPicture ? { width, height } : { width: maxPicture * ratio, height: maxPicture };
}

/** The picture is the ad. */
const ImagePage = ({ popup, width, maxPicture, onTap, onNever }: PageProps) => {
  const { colors } = useTheme();
  const tint = tintOf(popup.accent, colors);
  const size = pictureSize(popup, width, maxPicture);
  const label = [popup.title, popup.message].filter(Boolean).join('. ') || popup.ctaLabel || 'Offer';
  return (
    <VStack align="center" gap="md">
      <Pressable
        onPress={() => onTap(popup)}
        feedback="scale"
        accessibilityRole={popup.link ? 'link' : 'image'}
        accessibilityLabel={label}
        accessibilityHint={popup.ctaLabel ?? undefined}
        testID={`launch-popup-tap-${popup.id}`}
      >
        <View style={[styles.picture, size, { backgroundColor: colors.muted }]}>
          {popup.imageUrl ? (
            <Image source={{ uri: mediaUri(popup.imageUrl) }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
          ) : null}
          {popup.sponsor ? <SponsorTag text={popup.sponsor} /> : null}
        </View>
      </Pressable>
      {popup.coupon ? <CouponChip code={popup.coupon.code} ink="rgba(248, 250, 252, 1)" /> : null}
      {popup.ctaLabel ? <Cta label={popup.ctaLabel} tint={tint} onPress={() => onTap(popup)} width={size.width} /> : null}
      {popup.allowNeverAgain ? <NeverAgain popup={popup} onNever={onNever} light /> : null}
    </VStack>
  );
};

/** Words on the app's own card, under a picture or a big glyph. */
const CardPage = ({ popup, width, maxPicture, onTap, onNever, onClose }: PageProps & { onClose: () => void }) => {
  const { colors } = useTheme();
  const tint = tintOf(popup.accent, colors);
  const onTint = readableOn(tint) === 'dark' ? 'rgba(15, 23, 42, 1)' : 'rgba(248, 250, 252, 1)';
  const picture = popup.imageUrl ? pictureSize(popup, width, maxPicture * 0.6) : null;
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Pressable
        onPress={() => onTap(popup)}
        accessibilityRole={popup.link ? 'link' : 'button'}
        accessibilityLabel={popup.title ?? popup.ctaLabel ?? 'Offer'}
        testID={`launch-popup-tap-${popup.id}`}
      >
        {picture ? (
          <View style={[{ width, height: picture.height, backgroundColor: colors.muted }]}>
            <Image source={{ uri: mediaUri(popup.imageUrl!) }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
            {popup.sponsor ? <SponsorTag text={popup.sponsor} /> : null}
          </View>
        ) : (
          <View style={[styles.hero, { backgroundColor: tint }]}>
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.22)', 'rgba(0, 0, 0, 0.18)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <Emoji size={moderateScale(64)}>{popup.emoji || '\u{1F381}'}</Emoji>
            {popup.sponsor ? <SponsorTag text={popup.sponsor} /> : null}
          </View>
        )}
      </Pressable>

      <VStack gap="sm" style={styles.cardBody}>
        {popup.title ? (
          <AppText variant="h2" center numberOfLines={3}>
            {popup.title}
          </AppText>
        ) : null}
        {popup.message ? (
          <AppText variant="body" color="textSecondary" center numberOfLines={5}>
            {popup.message}
          </AppText>
        ) : null}
        {popup.coupon ? (
          <View style={styles.center}>
            <CouponChip code={popup.coupon.code} ink={colors.text} />
          </View>
        ) : null}
        <VStack gap="xs" style={styles.cardActions}>
          <Cta label={popup.ctaLabel ?? 'Open'} tint={tint} ink={onTint} onPress={() => onTap(popup)} />
          {popup.dismissLabel ? (
            <Pressable onPress={onClose} accessibilityRole="button" style={styles.secondary} testID={`launch-popup-later-${popup.id}`}>
              <AppText variant="bodyStrong" color="textSecondary" center>
                {popup.dismissLabel}
              </AppText>
            </Pressable>
          ) : null}
          {popup.allowNeverAgain ? <NeverAgain popup={popup} onNever={onNever} /> : null}
        </VStack>
      </VStack>
    </View>
  );
};

/** The picture covers the screen; the button sits at its foot. */
const FullScreenPage = ({
  popup,
  onTap,
  onNever,
  insets,
}: {
  popup: LaunchPopup;
  onTap: (popup: LaunchPopup) => void;
  onNever: (popup: LaunchPopup) => void;
  insets: { top: number; bottom: number };
}) => {
  const { colors } = useTheme();
  const tint = tintOf(popup.accent, colors);
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
      <Pressable
        onPress={() => onTap(popup)}
        style={StyleSheet.absoluteFill}
        accessibilityRole={popup.link ? 'link' : 'image'}
        accessibilityLabel={[popup.title, popup.message].filter(Boolean).join('. ') || popup.ctaLabel || 'Offer'}
        testID={`launch-popup-tap-${popup.id}`}
      >
        {popup.imageUrl ? (
          <Image source={{ uri: mediaUri(popup.imageUrl) }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
        ) : null}
      </Pressable>
      <LinearGradient
        colors={['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.55)']}
        style={styles.fullShade}
        pointerEvents="none"
      />
      {popup.sponsor ? (
        <View style={[styles.fullSponsor, { top: insets.top + spacing.md }]}>
          <SponsorTag text={popup.sponsor} inline />
        </View>
      ) : null}
      <VStack gap="sm" align="center" style={[styles.fullFoot, { paddingBottom: insets.bottom + spacing.xl }]}>
        {popup.coupon ? <CouponChip code={popup.coupon.code} ink="rgba(248, 250, 252, 1)" /> : null}
        {popup.ctaLabel ? <Cta label={popup.ctaLabel} tint={tint} onPress={() => onTap(popup)} width={moderateScale(280)} /> : null}
        {popup.allowNeverAgain ? <NeverAgain popup={popup} onNever={onNever} light /> : null}
      </VStack>
    </View>
  );
};

/** The button: the tint as its fill, words that read on it. */
const Cta = ({ label, tint, ink, onPress, width }: { label: string; tint: string; ink?: string; onPress: () => void; width?: number }) => (
  <Pressable
    onPress={onPress}
    feedback="scale"
    accessibilityRole="button"
    accessibilityLabel={label}
    style={[styles.cta, { backgroundColor: tint }, width ? { width } : styles.ctaFull]}
    testID="launch-popup-cta"
  >
    <HStack align="center" justify="center" gap="xs">
      <AppText
        variant="bodyStrong"
        numberOfLines={1}
        style={{ color: ink ?? (readableOn(tint) === 'dark' ? 'rgba(15, 23, 42, 1)' : 'rgba(248, 250, 252, 1)') }}
      >
        {label}
      </AppText>
      <Icon as={ArrowRight} size="sm" tint={ink ?? (readableOn(tint) === 'dark' ? 'rgba(15, 23, 42, 1)' : 'rgba(248, 250, 252, 1)')} />
    </HStack>
  </Pressable>
);

/** "Sponsored" on a paid ad — said plainly, on the picture itself. */
const SponsorTag = ({ text, inline }: { text: string; inline?: boolean }) => (
  <View style={[styles.sponsor, inline ? null : styles.sponsorCorner]} accessibilityLabel={text}>
    <AppText variant="miniMicro" style={styles.sponsorText} numberOfLines={1}>
      {text}
    </AppText>
  </View>
);

const NeverAgain = ({ popup, onNever, light }: { popup: LaunchPopup; onNever: (popup: LaunchPopup) => void; light?: boolean }) => (
  <Pressable onPress={() => onNever(popup)} accessibilityRole="button" hitSlop={8} testID={`launch-popup-never-${popup.id}`}>
    <AppText
      variant="micro"
      center
      color={light ? undefined : 'textTertiary'}
      style={[styles.never, light ? styles.neverLight : null]}
    >
      Don&apos;t show this again
    </AppText>
  </Pressable>
);

/**
 * The code, dashed like a cut-out voucher, copied on a tap. Says "Copied"
 * on itself: a toast would be drawn under this window.
 */
const CouponChip = ({ code, ink }: { code: string; ink: string }) => {
  const [copied, setCopied] = useState(false);
  const onCopy = useCallback(() => {
    Clipboard.setString(code);
    setCopied(true);
  }, [code]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const chip = useMemo(() => [styles.coupon, { borderColor: withAlpha(ink, 0.6) }], [ink]);
  return (
    <Pressable onPress={onCopy} accessibilityRole="button" accessibilityLabel={copied ? `${code} copied` : `Copy code ${code}`} hitSlop={8} testID="launch-popup-coupon">
      <HStack align="center" gap="xs" style={chip}>
        <AppText variant="bodyStrong" style={[styles.couponText, { color: ink }]}>
          {copied ? 'Copied' : code}
        </AppText>
        <Icon as={copied ? Check : Copy} size="xs" tint={ink} />
      </HStack>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  window: { alignItems: 'center' },
  pages: { flexGrow: 0 },
  closeRow: { width: '100%', alignItems: 'flex-end', marginBottom: spacing.sm },
  close: {
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    width: CLOSE,
    height: CLOSE,
    borderRadius: CLOSE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countdown: { color: 'rgba(248, 250, 252, 1)', fontWeight: '800' },
  picture: { borderRadius: radius.xl, overflow: 'hidden' },
  card: { borderRadius: radius.xl, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  hero: { height: moderateScale(132), alignItems: 'center', justifyContent: 'center' },
  cardBody: { padding: spacing.lg },
  cardActions: { paddingTop: spacing.xs },
  center: { alignItems: 'center' },
  secondary: { paddingVertical: spacing.sm },
  cta: {
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  ctaFull: { alignSelf: 'stretch' },
  never: { textDecorationLine: 'underline', paddingVertical: spacing.xs },
  neverLight: { color: 'rgba(248, 250, 252, 0.82)' },
  sponsor: {
    backgroundColor: 'rgba(15, 23, 42, 0.66)',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    maxWidth: moderateScale(220),
  },
  sponsorCorner: { position: 'absolute', top: spacing.sm, left: spacing.sm },
  sponsorText: { color: 'rgba(248, 250, 252, 1)', fontWeight: '700', letterSpacing: 0.4 },
  coupon: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  couponText: { letterSpacing: 1.6 },
  dots: { marginTop: spacing.md },
  dot: {
    width: moderateScale(6),
    height: moderateScale(6),
    borderRadius: moderateScale(3),
    backgroundColor: 'rgba(248, 250, 252, 0.45)',
  },
  dotOn: { width: moderateScale(18), backgroundColor: 'rgba(248, 250, 252, 1)' },
  fullClose: { position: 'absolute', right: spacing.base },
  fullSponsor: { position: 'absolute', left: spacing.base },
  fullShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '38%' },
  fullFoot: { position: 'absolute', left: spacing.base, right: spacing.base, bottom: 0 },
});
