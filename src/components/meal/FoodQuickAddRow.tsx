import React, { memo, useCallback } from 'react';
import {
  ScrollView,
  StyleSheet,
  type AccessibilityActionEvent,
} from 'react-native';
import { ChevronRight, LayoutGrid } from 'lucide-react-native';
import { radius, spacing, useTheme } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import type { FoodItem } from '../../types/models';
import { draftFoodKey } from '../../stores/mealDraftStore';
import { HStack, VStack } from '../layout/Stack';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';
import { Pressable } from '../form/Pressable';
import { FoodCountStepper } from './FoodCountStepper';
import { FoodGlyph } from './FoodGlyph';

/**
 * A tile's own width, whatever the number of tiles. Wide enough for the
 * photograph, a name of a dozen letters and the − 2 + under it; four and a
 * bit fit across a phone, and the bit says the row scrolls.
 */
const TILE = moderateScale(80);
const PHOTO = moderateScale(44);

interface TileProps {
  item: FoodItem;
  /** Helpings of it already on the meal. */
  count: number;
  onAdd: (item: FoodItem) => void;
  onRemove: (item: FoodItem) => void;
}

const QuickAddTile = memo(({ item, count, onAdd, onRemove }: TileProps) => {
  const { colors } = useTheme();
  const add = useCallback(() => onAdd(item), [item, onAdd]);
  const remove = useCallback(() => onRemove(item), [item, onRemove]);
  const onAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === 'remove') remove();
    },
    [remove],
  );

  return (
    <Pressable
      onPress={add}
      feedback="grow"
      accessibilityRole="button"
      accessibilityLabel={`Add ${item.name}, ${item.calories} calories${
        count > 0 ? `, ${count} already on this meal` : ''
      }`}
      // The tile is one element to a screen reader, so the minus inside it
      // cannot be reached on its own; it is offered as an action instead.
      accessibilityActions={
        count > 0
          ? [{ name: 'remove', label: `One fewer ${item.name}` }]
          : undefined
      }
      onAccessibilityAction={onAction}
      style={styles.press}
    >
      <VStack
        align="center"
        gap="xs"
        py="md"
        px="xs"
        style={[
          styles.tile,
          { borderColor: count > 0 ? colors.primary : colors.border },
        ]}
      >
        <FoodGlyph
          imageUrl={item.imageUrl}
          emoji={item.emoji}
          size={PHOTO}
          emojiSize="md"
        />

        <AppText
          variant="miniMicro"
          center
          numberOfLines={1}
          style={styles.name}
        >
          {item.name}
        </AppText>

        <AppText
          variant="miniMicro"
          center
          numberOfLines={1}
          style={{ color: colors.success }}
        >
          {`${Math.round(item.calories)} kcal`}
        </AppText>

        <FoodCountStepper
          size="sm"
          count={count}
          name={item.name}
          onAdd={add}
          onRemove={remove}
        />
      </VStack>
    </Pressable>
  );
});

QuickAddTile.displayName = 'QuickAddTile';

interface Props {
  items: FoodItem[];
  /** Helpings of each food on the meal, by `draftFoodKey`. */
  counts: ReadonlyMap<string, number>;
  onAdd: (item: FoodItem) => void;
  /** Takes one helping back off — the answer to a tile tapped twice. */
  onRemove: (item: FoodItem) => void;
  /** The tile at the end of the row — the whole library. */
  onPressMore: () => void;
  /** The link beside the heading, which goes to the same place. */
  onPressViewAll: () => void;
}

/**
 * The foods most likely to be logged, and the way to the rest.
 *
 * Named for food rather than called `QuickAddRow`: hydration has a row of that
 * name for millilitres, and one component library cannot hold two.
 *
 * One tap each, with no quantity to choose: the portion on the tile is the
 * one the figures describe, and a sheet asking "how much?" for a banana is the
 * friction that stops people logging breakfast at all. Anything unusual goes
 * through the search above.
 *
 * The row scrolls sideways with every tile at one width, because how many
 * there are is the operator's (each food's Quick Add switch in the CRM), not
 * this screen's. Tiles that shared one fixed row shrank to make room — with
 * eight of them a tile was narrower than its own photograph, and the photos
 * spilled over their neighbours.
 *
 * Once a food is on the meal its tile says how many, with a minus beside the
 * count, so a double tap is undone where it happened.
 *
 * "View all" and the "More" tile both open the library. Two ways to the same
 * screen because they answer two different impulses: one is reading the
 * heading and wanting the rest, the other is reaching the end of the tiles
 * and wanting one more.
 */
export const FoodQuickAddRow = memo(
  ({ items, counts, onAdd, onRemove, onPressMore, onPressViewAll }: Props) => {
    const { colors } = useTheme();

    return (
      <VStack gap="sm">
        <HStack align="center" gap="sm">
          <AppText variant="h3">Quick Add</AppText>

          <HStack flex={1} align="center" justify="end">
            <Pressable
              onPress={onPressViewAll}
              feedback="opacity"
              accessibilityRole="button"
              accessibilityLabel="View all foods"
            >
              <HStack align="center" gap="xxs">
                <AppText variant="micro" color="primary">
                  View all
                </AppText>
                <Icon as={ChevronRight} size="xs" color="primary" />
              </HStack>
            </Pressable>
          </HStack>
        </HStack>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.scroller}
          contentContainerStyle={styles.strip}
        >
          {items.map(item => (
            <QuickAddTile
              key={item.id}
              item={item}
              count={counts.get(draftFoodKey(item)) ?? 0}
              onAdd={onAdd}
              onRemove={onRemove}
            />
          ))}

          <Pressable
            onPress={onPressMore}
            feedback="grow"
            accessibilityRole="button"
            accessibilityLabel="More foods"
            style={styles.press}
          >
            <VStack
              align="center"
              justify="center"
              gap="xs"
              py="md"
              px="xs"
              style={[styles.tile, { borderColor: colors.border }]}
            >
              <Icon as={LayoutGrid} size="md" color="text" />
              <AppText
                variant="miniMicro"
                center
                numberOfLines={1}
                style={styles.name}
              >
                More
              </AppText>
            </VStack>
          </Pressable>
        </ScrollView>
      </VStack>
    );
  },
);

FoodQuickAddRow.displayName = 'FoodQuickAddRow';

const styles = StyleSheet.create({
  /**
   * Out to the screen's edges, so tiles scroll in from under the edge rather
   * than being cut at the padding — the padding is the Add Meal screen's
   * (`Screen`, `spacing.base`), given back inside so the first tile still
   * lines up with the heading.
   */
  scroller: { marginHorizontal: -spacing.base },
  strip: {
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    // Room for a held tile to grow into without the scroll view clipping it.
    paddingVertical: spacing.xs,
  },
  press: { width: TILE },
  tile: {
    flex: 1,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  name: { fontWeight: '600' },
});
