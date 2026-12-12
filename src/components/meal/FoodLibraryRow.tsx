import React, { memo, useCallback } from 'react';
import type { AccessibilityActionEvent } from 'react-native';
import { useTheme } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import type { FoodItem } from '../../types/models';
import { formatGrouped } from '../../utils/format';
import { HStack, VStack } from '../layout/Stack';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { Pressable } from '../form/Pressable';
import { FoodCountStepper } from './FoodCountStepper';
import { FoodGlyph } from './FoodGlyph';

const DISC = moderateScale(40);

interface Props {
  item: FoodItem;
  /** How many helpings of it are already on the meal. Zero draws no count. */
  added: number;
  onAdd: (item: FoodItem) => void;
  /** Takes one helping back off the meal. */
  onRemove: (item: FoodItem) => void;
}

/**
 * One food in the library: what it is, the portion the figures describe, and
 * one tap to put it on the meal.
 *
 * The whole row adds rather than only the "+", because a list whose rows look
 * tappable and are not is a list people tap at twice. There is no quantity to
 * choose — once the food is on the meal the "+" becomes minus, the count,
 * plus, and tapping the row again adds another, which is the same gesture as
 * the quick-add tiles rather than a second idea of how portions work. The
 * minus is there for the tap that was one too many.
 *
 * The card grows a touch while it is held, so the finger can see which row it
 * is on before it lets go — a highlight behind the card did not show, because
 * the card paints its own background over it.
 */
export const FoodLibraryRow = memo(
  ({ item, added, onAdd, onRemove }: Props) => {
    const { colors } = useTheme();
    const add = useCallback(() => onAdd(item), [item, onAdd]);
    const remove = useCallback(() => onRemove(item), [item, onRemove]);
    const onAction = useCallback(
      (event: AccessibilityActionEvent) => {
        if (event.nativeEvent.actionName === 'remove') remove();
      },
      [remove],
    );

    const macros = `P ${Math.round(item.proteinG)}g · C ${Math.round(
      item.carbsG,
    )}g · F ${Math.round(item.fatsG)}g`;

    return (
      <Pressable
        onPress={add}
        feedback="grow"
        accessibilityRole="button"
        accessibilityLabel={`Add ${item.name}, ${item.portion}, ${Math.round(
          item.calories,
        )} calories${added > 0 ? `, ${added} already on this meal` : ''}`}
        // The row is one element to a screen reader, so the minus inside it
        // cannot be reached on its own; it is offered as an action instead.
        accessibilityActions={
          added > 0
            ? [{ name: 'remove', label: `One fewer ${item.name}` }]
            : undefined
        }
        onAccessibilityAction={onAction}
      >
        <Card radius="lg" padding="md">
          <HStack align="center" gap="md">
            <FoodGlyph
              imageUrl={item.imageUrl}
              emoji={item.emoji}
              size={DISC}
            />

            <VStack flex={1} gap="xxs">
              <AppText variant="bodyStrong" numberOfLines={1}>
                {item.name}
              </AppText>
              <AppText
                variant="miniMicro"
                color="textSecondary"
                numberOfLines={1}
              >
                {`${item.portion} · ${macros}`}
              </AppText>
            </VStack>

            <AppText variant="micro" style={{ color: colors.success }}>
              {`${formatGrouped(Math.round(item.calories))} kcal`}
            </AppText>

            <FoodCountStepper
              count={added}
              name={item.name}
              onAdd={add}
              onRemove={remove}
            />
          </HStack>
        </Card>
      </Pressable>
    );
  },
);

FoodLibraryRow.displayName = 'FoodLibraryRow';
