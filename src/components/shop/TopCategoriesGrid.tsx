import React, { memo } from 'react';
import type { LucideIcon } from 'lucide-react-native';
import { useTheme } from '../../theme';
import { Grid } from '../layout/Grid';
import { VStack } from '../layout/Stack';
import type { CategoryTint } from './categories';
import { ShopCategoryTile } from './ShopCategoryTile';
import { ShopSectionHeader } from './ShopSectionHeader';

/** One tile: a shelf, or a department (D-127). */
export interface ShopTile {
  value: string;
  label: string;
  icon: LucideIcon;
  tint: CategoryTint;
  count: number;
  imageUrl?: string | null;
}

interface Props {
  title: string;
  tiles: readonly ShopTile[];
  onPressTile: (value: string) => void;
  /** "See All" by the title; left out, there is none. */
  onPressViewAll?: () => void;
}

/**
 * A titled grid of tiles, each with a live count.
 *
 * The shop front draws two kinds through it: the departments (Men, Women,
 * Kids, Sports) when nothing is chosen, and the chosen department's shelves
 * once one is — the same grid one level further down the tree.
 *
 * Two columns on a phone, four on anything wider. Four across a 375pt screen
 * leaves each tile under 60pt inside, which breaks "Accessories" in the
 * middle of the word. A tile with nothing behind it is not drawn: a door
 * that opens on an empty page is one the shopper learns not to trust.
 */
export const TopCategoriesGrid = memo(
  ({ title, tiles, onPressTile, onPressViewAll }: Props) => {
    const { colors } = useTheme();
    const shown = tiles.filter(tile => tile.count > 0);
    if (shown.length === 0) return null;

    return (
      <VStack gap="md">
        <ShopSectionHeader title={title} onPressViewAll={onPressViewAll} />

        <Grid columns={{ compact: 2, medium: 4 }} gap="md">
          {shown.map(tile => (
            <ShopCategoryTile
              key={tile.value}
              category={tile.value}
              label={tile.label}
              icon={tile.icon}
              tint={colors[tile.tint]}
              count={tile.count}
              imageUrl={tile.imageUrl ?? null}
              onPress={onPressTile}
            />
          ))}
        </Grid>
      </VStack>
    );
  },
);

TopCategoriesGrid.displayName = 'TopCategoriesGrid';
