import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { ChevronRight, Info } from 'lucide-react-native';
import { radius, spacing, useTheme } from '../../theme';
import { formatGrouped } from '../../utils/format';
import { withAlpha } from '../../utils/color';
import { HStack, VStack } from '../layout/Stack';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';
import { Pressable } from '../form/Pressable';

interface Props {
  /** Steps the counter handed over in one go today, after a kill. */
  steps: number;
  /** Something can still be allowed so it stops happening; absent when not. */
  onFix?: () => void;
}

/**
 * Below the dashboard's step count, the steps it leaves out (D-133): the
 * ones the phone counted while it had Vokve closed. They are in the
 * notification of an older build and in what the phone remembers, never in
 * what the server verifies, so the reason is said here rather than left as
 * two numbers that disagree — and, while the phone still lets it happen,
 * the way to stop it is one tap away.
 */
export const ClosedAppStepsNote = memo(({ steps, onFix }: Props) => {
  const { colors, isDark } = useTheme();
  const tint = colors.warning;
  const message = `${formatGrouped(steps)} steps were counted while Vokve was closed — they don't earn coins.`;

  const body = (
    <View
      style={[
        styles.note,
        {
          backgroundColor: withAlpha(tint, isDark ? 0.12 : 0.07),
          borderColor: withAlpha(tint, isDark ? 0.28 : 0.18),
        },
      ]}
    >
      <HStack align="center" gap="sm">
        <Icon as={Info} size="sm" tint={tint} />
        <VStack flex={1} gap="xxs">
          <AppText variant="caption" color="textSecondary">
            {message}
          </AppText>
          {onFix ? (
            <AppText variant="caption" color="warning">
              Let Vokve run in the background
            </AppText>
          ) : null}
        </VStack>
        {onFix ? <Icon as={ChevronRight} size="sm" tint={tint} /> : null}
      </HStack>
    </View>
  );

  return onFix ? (
    <Pressable
      onPress={onFix}
      feedback="scale"
      accessibilityRole="button"
      accessibilityLabel={`${message} Let Vokve run in the background`}
    >
      {body}
    </Pressable>
  ) : (
    <View accessible accessibilityLabel={message}>
      {body}
    </View>
  );
});

ClosedAppStepsNote.displayName = 'ClosedAppStepsNote';

const styles = StyleSheet.create({
  note: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
