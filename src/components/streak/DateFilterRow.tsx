import React, { memo, useCallback, useEffect, useState, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { spacing } from '../../theme';
import { todayIso, type IsoDate } from '../../utils/date';
import { HStack } from '../layout/Stack';
import { DATE_CHIP_FITS, DateChip, dateChipLabel } from './DateChip';

interface Props {
  /** The day shown. Defaults to today. */
  date?: IsoDate;
  onPressDate: () => void;
  accessibilityHint?: string;
  /** The period switch. It is always drawn whole: never shortened, never clipped. */
  children: ReactNode;
}

interface Measured {
  label: string;
  width: number;
}

/**
 * The date chip on the left, a period switch on the right — on every screen
 * width and at every text size.
 *
 * Both halves keep their natural width, so on a narrow phone (most Android
 * phones are 360–393pt across) or with a larger system font, "Today,
 * 29 November 2026" beside "Day | Week | Month" is wider than the screen and
 * the switch used to run off its right edge. Now the row measures itself and
 * steps the date down — "Today, 29 Nov 2026", then "Today, 29 Nov" — until
 * both fit. Only if even the briefest date cannot sit beside the switch does
 * the switch move to a line of its own, so nothing is ever cut.
 *
 * The switch is the half that is kept whole because it is the control: a
 * period that is cut off cannot be chosen, while a shortened date still says
 * the same day (and the screen reader still hears it in full).
 */
export const DateFilterRow = memo(
  ({ date = todayIso(), onPressDate, accessibilityHint, children }: Props) => {
    const [rowWidth, setRowWidth] = useState(0);
    const [switchWidth, setSwitchWidth] = useState(0);
    const [chip, setChip] = useState<Measured | null>(null);

    // Every fresh date or width starts again from the full form, so a row
    // that grew (a rotation, a smaller font) gets its long date back.
    const key = `${date}|${Math.round(rowWidth)}|${Math.round(switchWidth)}`;
    const [step, setStep] = useState({ key, index: 0 });
    const index = step.key === key ? step.index : 0;
    const fit = DATE_CHIP_FITS[index];
    const label = dateChipLabel(date, fit);

    const onRowLayout = useCallback(
      (e: LayoutChangeEvent) => setRowWidth(e.nativeEvent.layout.width),
      [],
    );
    const onSwitchLayout = useCallback(
      (e: LayoutChangeEvent) => setSwitchWidth(e.nativeEvent.layout.width),
      [],
    );
    // Tagged with the label it was taken at: a width measured for the long
    // form says nothing about whether the short one fits.
    const onChipLayout = useCallback(
      (e: LayoutChangeEvent) =>
        setChip({ label, width: e.nativeEvent.layout.width }),
      [label],
    );

    useEffect(() => {
      if (rowWidth <= 0 || switchWidth <= 0 || chip?.label !== label) return;
      const fits = chip.width + spacing.sm + switchWidth <= rowWidth + 0.5;
      if (!fits && index < DATE_CHIP_FITS.length - 1) {
        setStep({ key, index: index + 1 });
      }
    }, [chip, index, key, label, rowWidth, switchWidth]);

    return (
      <HStack
        align="center"
        justify="between"
        gap="sm"
        wrap
        onLayout={onRowLayout}
      >
        <View onLayout={onChipLayout}>
          <DateChip
            date={date}
            size="sm"
            fit={fit}
            onPress={onPressDate}
            accessibilityHint={accessibilityHint}
          />
        </View>

        <View onLayout={onSwitchLayout}>{children}</View>
      </HStack>
    );
  },
);

DateFilterRow.displayName = 'DateFilterRow';
