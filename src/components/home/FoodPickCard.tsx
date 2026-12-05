import React, { memo, useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { typography, useTheme } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import type { FoodSuggestion } from '../../types/models';
import { formatGrouped } from '../../utils/format';
import { HStack, VStack } from '../layout/Stack';
import { Icon } from '../media/Icon';
import { Pressable } from '../form/Pressable';
import { FoodGlyph } from '../meal/FoodGlyph';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';

const CARD_WIDTH = moderateScale(136);
const GLYPH = moderateScale(56);
const ADD = moderateScale(28);

interface Props {
  suggestion: FoodSuggestion;
  onPress: (suggestion: FoodSuggestion) => void;
}

/** The macro a suggestion is answering, said the way the card says it. */
const GAP_LINE: Record<
  FoodSuggestion['gap'],
  (food: FoodSuggestion['food']) => string | null
> = {
  protein: food =>
    food.proteinG > 0
      ? `${formatGrouped(Math.round(food.proteinG))}g protein`
      : null,
  carbs: food =>
    food.carbsG > 0 ? `${formatGrouped(Math.round(food.carbsG))}g carbs` : null,
  fats: food =>
    food.fatsG > 0 ? `${formatGrouped(Math.round(food.fatsG))}g fats` : null,
  calories: () => null,
};

/**
 * One food the server suggests eating next (RULES N12), as a Home card.
 *
 * The figure under the calories is the one the suggestion is *for* — the
 * protein when the day is short of protein — because that is the number
 * that makes it a recommendation rather than a menu item.
 *
 * The tap carries the food to Add Meal rather than logging it here, as the
 * Nutrition screen's own list does: a meal is a slot and a portion, and
 * neither is a thing this card knows. The "+" says that is what the tap
 * does; the whole card is the target.
 */
export const FoodPickCard = memo(({ suggestion, onPress }: Props) => {
  const { colors } = useTheme();
  const press = useCallback(() => onPress(suggestion), [onPress, suggestion]);
  const { food } = suggestion;
  const kcal = `${formatGrouped(Math.round(food.calories))} kcal`;
  const answers = GAP_LINE[suggestion.gap](food);

  return (
    <Pressable
      onPress={press}
      feedback="scale"
      accessibilityRole="button"
      accessibilityLabel={`Add ${food.name}, ${food.portion}, ${kcal}${
        answers ? `, ${answers}` : ''
      }`}
    >
      <Card radius="xl" padding="md" style={styles.card}>
        <VStack gap="sm">
          <HStack align="start" justify="between">
            <FoodGlyph
              imageUrl={food.imageUrl}
              emoji={food.emoji}
              size={GLYPH}
              emojiSize="lg"
            />
            <View
              style={[styles.add, { backgroundColor: colors.primary }]}
              pointerEvents="none"
            >
              <Icon as={Plus} size="xs" tint={colors.primaryForeground} />
            </View>
          </HStack>

          <VStack gap="xxs">
            <AppText
              variant="bodyStrong"
              numberOfLines={2}
              style={styles.title}
            >
              {food.name}
            </AppText>
            <AppText
              variant="miniMicro"
              color="textSecondary"
              numberOfLines={1}
            >
              {food.portion}
            </AppText>
          </VStack>

          <VStack gap="xxs">
            <AppText variant="micro" style={{ color: colors.success }}>
              {kcal}
            </AppText>
            <AppText
              variant="miniMicro"
              color="textTertiary"
              numberOfLines={1}
              style={styles.answers}
            >
              {answers ?? ' '}
            </AppText>
          </VStack>
        </VStack>
      </Card>
    </Pressable>
  );
});

FoodPickCard.displayName = 'FoodPickCard';

const styles = StyleSheet.create({
  card: { width: CARD_WIDTH },
  add: {
    width: ADD,
    height: ADD,
    borderRadius: ADD / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { minHeight: typography.bodyStrong.lineHeight * 2 },
  // Held open on a card with no macro line, so the row's cards stay one height.
  answers: { minHeight: typography.miniMicro.lineHeight },
});
