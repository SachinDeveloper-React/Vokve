import React, { memo } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { spacing } from '../../theme';
import { VStack } from '../layout/Stack';
import { ShopSectionHeader } from '../shop/ShopSectionHeader';
import { AppText } from '../ui/AppText';

interface Props {
  /** The server's heading for this block (RULES P23). */
  title: string;
  /** One line under the heading — why these, in the member's own figures. */
  subtitle?: string | null;
  /** Adds "View All" beside the heading. */
  onPressViewAll?: () => void;
  children: React.ReactNode;
}

/**
 * A titled, sideways-scrolling row of cards on Home — the shape every
 * recommendation shelf takes, so the products and the food read as one
 * family and the next card always peeks in from the edge.
 *
 * Pulled out to the screen's edges, as the shop's featured shelf is, so the
 * cards scroll past the gutter instead of being clipped inside it.
 */
export const HomeShelf = memo(
  ({ title, subtitle, onPressViewAll, children }: Props) => (
    <VStack gap="md">
      <VStack gap="xxs">
        <ShopSectionHeader title={title} onPressViewAll={onPressViewAll} />
        {subtitle ? (
          <AppText variant="caption" color="textSecondary" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </VStack>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        style={styles.bleed}
      >
        {children}
      </ScrollView>
    </VStack>
  ),
);

HomeShelf.displayName = 'HomeShelf';

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -spacing.base },
  row: {
    gap: spacing.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
  },
});
