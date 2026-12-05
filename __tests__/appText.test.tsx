/**
 * Text that shrinks to fit must not carry a fixed line height on iOS.
 *
 * The new architecture re-fits such a text when it draws, height included;
 * a fixed line height never shrinks with the font, so a frame a rounding
 * shorter than the line sent the text to iOS's 4pt floor — the tiny labels
 * on Home's metric tiles. See `withoutFixedLineHeight`.
 *
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Platform, StyleSheet, Text } from 'react-native';
import { AppText, withoutFixedLineHeight } from '../src/components/ui/AppText';
import { ThemeProvider, typography } from '../src/theme';

const render = async (element: React.ReactElement) => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(<ThemeProvider>{element}</ThemeProvider>);
  });
  return StyleSheet.flatten(tree.root.findByType(Text).props.style);
};

describe('AppText: shrink-to-fit on iOS', () => {
  it('drops the fixed line height and keeps the line box with padding', async () => {
    expect(Platform.OS).toBe('ios');
    const style = await render(
      <AppText variant="micro" numberOfLines={1} adjustsFontSizeToFit>
        Distance
      </AppText>,
    );
    const { fontSize, lineHeight } = typography.micro;
    expect(style.lineHeight).toBeUndefined();
    expect(style.fontSize).toBe(fontSize);
    // The box is as tall as before: the font's own line plus the padding.
    const gap = (lineHeight - fontSize * 1.19) / 2;
    expect(style.paddingTop).toBeCloseTo(gap, 5);
    expect(style.paddingBottom).toBeCloseTo(gap, 5);
  });

  it('leaves every other text as the type scale draws it', async () => {
    const style = await render(<AppText variant="micro">Distance</AppText>);
    expect(style.lineHeight).toBe(typography.micro.lineHeight);
    expect(style.paddingTop).toBeUndefined();
  });

  it('adds to padding a caller already set, and leaves a style with no line height alone', () => {
    const padded = withoutFixedLineHeight([
      { fontSize: 10, lineHeight: 20 },
      { paddingVertical: 2 },
    ]);
    expect(padded.lineHeight).toBeUndefined();
    expect(padded.paddingTop).toBeCloseTo(2 + (20 - 11.9) / 2, 5);
    expect(withoutFixedLineHeight({ fontSize: 10 })).toEqual({ fontSize: 10 });
  });
});
