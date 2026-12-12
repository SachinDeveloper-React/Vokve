import React, { memo } from 'react';
import { StyleSheet } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { HIT_SLOP_MIN, radius, useTheme } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import { Box } from '../layout/Box';
import { HStack } from '../layout/Stack';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';
import { Pressable } from '../form/Pressable';

type Size = 'sm' | 'md';

/** Height of the control, width of each button, least width of the count. */
const SIZES: Record<
  Size,
  { height: number; button: number; count: number; icon: number }
> = {
  sm: {
    height: moderateScale(24),
    button: moderateScale(24),
    count: moderateScale(16),
    icon: moderateScale(12),
  },
  md: {
    height: moderateScale(34),
    button: moderateScale(30),
    count: moderateScale(22),
    icon: moderateScale(14),
  },
};

interface Props {
  /** Helpings of this food already on the meal. */
  count: number;
  /** Read out with the buttons: "One fewer Banana". */
  name: string;
  onAdd: () => void;
  onRemove: () => void;
  size?: Size;
}

/**
 * How many of a food are on the meal, with a way to take one back.
 *
 * At zero it is only a "+", and not a button of its own: the card it sits on
 * adds when tapped anywhere, and a second target inside the first would only
 * be something to miss. From one up it becomes minus, the count, plus, so a
 * food tapped twice by accident is one tap from right again rather than a
 * trip down to the Added Foods list to find the second row.
 *
 * The two buttons pad their touch area up and down and on their outer side,
 * never towards each other, so a thumb on the count lands on neither.
 */
export const FoodCountStepper = memo(
  ({ count, name, onAdd, onRemove, size = 'md' }: Props) => {
    const { colors } = useTheme();
    const dims = SIZES[size];
    const slopY = Math.max(0, Math.ceil((HIT_SLOP_MIN - dims.height) / 2));
    const slopX = Math.max(0, Math.ceil((HIT_SLOP_MIN - dims.button) / 2));
    const fill = { backgroundColor: colors.primary, height: dims.height };

    if (count <= 0) {
      return (
        <Box
          radius="pill"
          style={[styles.centre, fill, { width: dims.height }]}
        >
          <Icon as={Plus} size={dims.icon + 2} color="primaryForeground" />
        </Box>
      );
    }

    return (
      <HStack align="center" style={[styles.pill, fill]}>
        <Pressable
          onPress={onRemove}
          feedback="opacity"
          hitSlop={{ top: slopY, bottom: slopY, left: slopX, right: 0 }}
          style={[styles.centre, { width: dims.button, height: dims.height }]}
          accessibilityRole="button"
          accessibilityLabel={`One fewer ${name}`}
        >
          <Icon
            as={Minus}
            size={dims.icon}
            color="primaryForeground"
            strokeWidth={2.5}
          />
        </Pressable>

        <AppText
          variant={size === 'sm' ? 'micro' : 'bodyStrong'}
          center
          numberOfLines={1}
          style={[
            styles.count,
            { minWidth: dims.count, color: colors.primaryForeground },
          ]}
          accessibilityLabel={`${count} on this meal`}
        >
          {count}
        </AppText>

        <Pressable
          onPress={onAdd}
          feedback="opacity"
          hitSlop={{ top: slopY, bottom: slopY, left: 0, right: slopX }}
          style={[styles.centre, { width: dims.button, height: dims.height }]}
          accessibilityRole="button"
          accessibilityLabel={`One more ${name}`}
        >
          <Icon
            as={Plus}
            size={dims.icon}
            color="primaryForeground"
            strokeWidth={2.5}
          />
        </Pressable>
      </HStack>
    );
  },
);

FoodCountStepper.displayName = 'FoodCountStepper';

const styles = StyleSheet.create({
  centre: { alignItems: 'center', justifyContent: 'center' },
  pill: { borderRadius: radius.pill, overflow: 'hidden' },
  count: { fontWeight: '700' },
});
