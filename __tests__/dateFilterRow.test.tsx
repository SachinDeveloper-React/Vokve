/**
 * The date + period row (Nutrition, Steps Analytics) must fit any phone:
 * the period switch is never cut, the date steps down to a shorter form
 * instead, and only wraps under the date when even that cannot fit.
 */
import React from 'react';
import { Text as RNText, View } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { textOf } from './helpers/text';
import { dateChipLabel } from '../src/components/streak/DateChip';
import { DateFilterRow } from '../src/components/streak/DateFilterRow';
import { ThemeProvider } from '../src/theme';
import { todayIso } from '../src/utils/date';

const layout = (width: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width, height: 32 } } });

async function renderRow() {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <DateFilterRow onPressDate={() => {}}>
          <View testID="switch" />
        </DateFilterRow>
      </ThemeProvider>,
    );
  });
  // Row, then the chip's wrapper, then the switch's wrapper.
  const measured = () => tree.root.findAll(n => n.type === View && typeof n.props.onLayout === 'function');
  const fire = async (which: 0 | 1 | 2, width: number) => {
    await ReactTestRenderer.act(() => measured()[which].props.onLayout(layout(width)));
  };
  return { tree, fire, label: () => textOf(tree, RNText) };
}

test('the labels step down from the design form', () => {
  expect(dateChipLabel('2026-11-29', 'full', '2026-11-29')).toBe('Today, 29 November 2026');
  expect(dateChipLabel('2026-11-29', 'short', '2026-11-29')).toBe('Today, 29 Nov 2026');
  expect(dateChipLabel('2026-11-29', 'brief', '2026-11-29')).toBe('Today, 29 Nov');
  expect(dateChipLabel('2026-09-14', 'brief', '2026-11-29')).toBe('14 Sep');
  // Another year keeps its year, or "14 Sep" would be ambiguous.
  expect(dateChipLabel('2025-09-14', 'brief', '2026-11-29')).toBe('14 Sep 2025');
});

test('a wide phone keeps the full date', async () => {
  const { fire, label } = await renderRow();
  await fire(0, 400);
  await fire(2, 160);
  await fire(1, 200);
  expect(label()).toContain(dateChipLabel(todayIso(), 'full'));
});

test('a narrow phone shortens the date instead of cutting the switch', async () => {
  const { fire, label } = await renderRow();
  await fire(0, 328);
  await fire(2, 166);
  await fire(1, 200); // full form: 200 + gap + 166 > 328
  expect(label()).toContain(dateChipLabel(todayIso(), 'short'));
  await fire(1, 140); // short form fits
  expect(label()).toContain(dateChipLabel(todayIso(), 'short'));
});

test('steps down to the brief form, then stops, and a wider row starts again', async () => {
  const { fire, label } = await renderRow();
  await fire(0, 250);
  await fire(2, 166);
  await fire(1, 200);
  await fire(1, 150);
  expect(label()).toContain(dateChipLabel(todayIso(), 'brief'));
  await fire(1, 110); // still too wide: the switch wraps under the date
  expect(label()).toContain(dateChipLabel(todayIso(), 'brief'));

  await fire(0, 500); // rotated, or a tablet
  expect(label()).toContain(dateChipLabel(todayIso(), 'full'));
});
