import React, { memo } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { useTheme, typography, type TypographyVariant } from '../../theme';
import type { ThemeColors } from '../../constants/colors';

type ColorToken = Extract<
  keyof ThemeColors,
  | 'text'
  | 'textSecondary'
  | 'textTertiary'
  | 'primary'
  | 'success'
  | 'destructive'
  | 'warning'
>;

interface Props extends TextProps {
  variant?: TypographyVariant;
  color?: ColorToken;
  center?: boolean;
}

/**
 * The only Text component screens should use. Routing every string through the
 * type scale is what stops a codebase drifting into fourteen slightly
 * different font sizes.
 */
export const AppText = memo(
  ({
    variant = 'body',
    color = 'text',
    center = false,
    style,
    ...rest
  }: Props) => {
    const { colors } = useTheme();
    const textStyle: StyleProp<TextStyle> = [
      typography[variant],
      { color: colors[color] },
      center && styles.center,
      style,
    ];

    return (
      <Text
        style={
          Platform.OS === 'ios' && rest.adjustsFontSizeToFit
            ? withoutFixedLineHeight(textStyle)
            : textStyle
        }
        // Respect the OS font-size setting, but stop runaway scaling from
        // destroying dense workout tables.
        maxFontSizeMultiplier={1.4}
        {...rest}
      />
    );
  },
);

AppText.displayName = 'AppText';

/** A system font's own line, ascender to descender, as a share of its size. */
const NATURAL_LINE = 1.19;

/**
 * A text that shrinks to fit, without the fixed line height — iOS only.
 *
 * On the new architecture, iOS shrinks such a text again when it *draws*,
 * to fit the frame it was laid out in, and it checks the height as well as
 * the width. Its fixed line height does not get smaller with the font, so
 * when the frame comes out a hair shorter than the line — a float rounding
 * of a height like 15.33pt, which `moderateScale` makes on any iPhone
 * wider than 375pt — no font size ever fits and the text drops to iOS's
 * 4pt floor. `minimumFontScale` cannot stop it: React Native passes it to
 * Android only. That is the "sometimes tiny" text on the Home metric tiles,
 * the step goal and button labels.
 *
 * Without a fixed line height the line shrinks with the font, so the worst
 * a rounding can do is a fraction of a percent. Padding gives back the
 * height the line height took, so the layout does not move.
 */
export function withoutFixedLineHeight(
  style: StyleProp<TextStyle>,
): TextStyle {
  const { lineHeight, ...rest } = StyleSheet.flatten(style) ?? {};
  if (lineHeight == null || rest.fontSize == null) return rest;
  const gap = Math.max(0, (lineHeight - rest.fontSize * NATURAL_LINE) / 2);
  const top = rest.paddingTop ?? rest.paddingVertical ?? rest.padding ?? 0;
  const bottom =
    rest.paddingBottom ?? rest.paddingVertical ?? rest.padding ?? 0;
  return {
    ...rest,
    paddingTop: (typeof top === 'number' ? top : 0) + gap,
    paddingBottom: (typeof bottom === 'number' ? bottom : 0) + gap,
  };
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
});
