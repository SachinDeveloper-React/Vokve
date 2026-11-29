import React, { memo, useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { ShoppingCart } from 'lucide-react-native';
import { useCoinBalance } from '../../stores/coinsStore';
import { spacing, typography, useTheme } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import type { ShopItem } from '../../types/models';
import { itemCoinGoal, itemGoalStatus } from '../../utils/coinGoal';
import { Box } from '../layout/Box';
import { HStack, VStack } from '../layout/Stack';
import { ZStack } from '../layout/ZStack';
import { AppImage } from '../media/AppImage';
import { Emoji } from '../media/Emoji';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Pressable } from '../form/Pressable';
import { CoinAmount } from '../wallet/CoinAmount';
import { CoinGoalMeter } from './CoinGoalMeter';
import { Price } from './Price';
import { RatingStars } from './RatingStars';
import { ShopItemBadge } from './ShopItemBadge';
import { WishlistButton } from './WishlistButton';
import { useAddToCart } from './useAddToCart';

/**
 * Fixed so every card in the featured row is the same width whatever its
 * title, and so the row scrolls in even steps. Wide enough for a two-word
 * name and a button; narrow enough that the next card peeks in from the edge,
 * which is what tells a user the row scrolls.
 */
export const SHOP_ITEM_CARD_WIDTH = moderateScale(156);

/** The art well: the card's width inside its padding, and a fixed height so every card in a row lines up. */
const ART_WIDTH = SHOP_ITEM_CARD_WIDTH - spacing.md * 2;
const ART_HEIGHT = moderateScale(96);

interface Props {
  item: ShopItem;
  /** Opens the item — the card's body, and the "Add" of a sized item. */
  onPress: (item: ShopItem) => void;
  /**
   * Take the width given rather than the row's fixed one — for a grid
   * column on the browse and search pages, where the column decides.
   */
  fill?: boolean;
  /**
   * Draws how close the wallet is to this item under its price (RULES
   * R20) — for the wishlist, where every card is something being saved for.
   */
  showGoal?: boolean;
}

/**
 * The goal bar on its own component, so only the cards that draw one
 * re-render when the balance moves — not every card on every shelf.
 */
const ItemGoal = memo(({ item }: { item: ShopItem }) => {
  const balance = useCoinBalance();
  const goal = itemCoinGoal(item, balance);
  if (!goal) return null;
  return (
    <CoinGoalMeter
      goal={goal}
      status={itemGoalStatus(goal, item.inStock)}
      variant="compact"
    />
  );
});

ItemGoal.displayName = 'ItemGoal';

/**
 * One item on a shelf: art, price against list price, its stars, a heart,
 * and a way into the basket.
 *
 * The card's body leads to the item; only the small "Add" puts it in the
 * basket, and a sized item does not even do that from here — a tee with
 * no size is not a thing that can be packed, so the tap opens the page
 * where the sizes are; the same goes for a colour. The price reads the way
 * the shop takes payment — coins, rupees, or rupees with the coins that
 * may go towards them, which is what a user of a mixed shop is scrolling
 * for.
 *
 * Sold-out items stay on the shelf with their art dimmed rather than
 * disappearing: a user saving up for one needs to be able to see it.
 */
export const ShopItemCard = memo(({ item, onPress, fill = false, showGoal = false }: Props) => {
  const { colors } = useTheme();
  // How *this* item is bought, not how the shop is (RULES R11).
  const mode = item.paymentMode;
  const addToCart = useAddToCart();
  const handlePress = useCallback(() => onPress(item), [item, onPress]);
  // A size or a colour is chosen on the item's page, so the button goes there.
  const needsChoice = item.sizes.length > 0 || item.colors.length > 0;
  const handleAdd = useCallback(() => {
    if (needsChoice) {
      onPress(item);
      return;
    }
    addToCart(item);
  }, [addToCart, item, needsChoice, onPress]);

  return (
    <Card radius="xl" padding="md" style={fill ? styles.fill : styles.card}>
      <VStack gap="sm" flex={1}>
        <Pressable
          onPress={handlePress}
          feedback="opacity"
          accessibilityRole="button"
          accessibilityLabel={`${item.title}, view details`}
        >
          <ZStack anchor="bottomLeft" style={!item.inStock && styles.soldOut}>
            {item.images.length > 0 ? (
              // The cover photo, the same one the item's page opens on. The
              // emoji stays as the fallback for a photo that fails to load.
              <AppImage
                uri={item.images[0]}
                width={fill ? '100%' : ART_WIDTH}
                height={ART_HEIGHT}
                radius="lg"
                resizeMode="cover"
                fallback={
                  <Emoji size="xl" label={item.title}>
                    {item.emoji}
                  </Emoji>
                }
              />
            ) : (
              <Box
                bg="muted"
                radius="lg"
                style={fill ? styles.artFill : styles.art}
              >
                <Emoji size="xl" label={item.title}>
                  {item.emoji}
                </Emoji>
              </Box>
            )}

            {item.badge ? (
              <Box p="sm">
                <ShopItemBadge badge={item.badge} />
              </Box>
            ) : null}
          </ZStack>
        </Pressable>

        <View style={styles.heart}>
          <WishlistButton item={item} size="sm" raised />
        </View>

        <VStack gap="xs" flex={1}>
          <AppText variant="bodyStrong" numberOfLines={2} style={styles.title}>
            {item.title}
          </AppText>
          <RatingStars
            value={item.rating.average}
            count={item.rating.count}
            emptyLabel="No reviews yet"
          />
          {mode === 'coins' ? (
            // A coins-only shop prices in coins: the rupees would be a
            // figure nobody pays.
            <CoinAmount
              amount={item.coinPrice}
              size="md"
              tint={colors.brandAccent}
              withUnit
            />
          ) : (
            <Price
              price={item.price}
              mrp={item.mrp}
              currency={item.currency}
              size="sm"
            />
          )}
          {mode === 'mixed' && item.coinsMax > 0 ? (
            <HStack align="center" gap="xxs">
              <AppText variant="micro" color="textSecondary">
                up to
              </AppText>
              <CoinAmount amount={item.coinsMax} size="sm" />
            </HStack>
          ) : null}
          {showGoal ? <ItemGoal item={item} /> : null}
        </VStack>

        <Button
          label={
            item.inStock
              ? item.sizes.length > 0
                ? 'Choose size'
                : item.colors.length > 0
                ? 'Choose colour'
                : 'Add'
              : 'Sold out'
          }
          size="xs"
          variant={item.inStock ? 'brand' : 'secondary'}
          fullWidth
          disabled={!item.inStock}
          icon={
            item.inStock && !needsChoice ? (
              <Icon
                as={ShoppingCart}
                size="xs"
                tint={colors.primaryForeground}
              />
            ) : undefined
          }
          onPress={handleAdd}
        />
      </VStack>
    </Card>
  );
});

ShopItemCard.displayName = 'ShopItemCard';

/**
 * Three measurements the primitives have no tokens for: the card's fixed
 * width, the art well's height, and a two-line floor under the title so a
 * one-line name does not pull its price up out of line with its neighbours.
 */
const styles = StyleSheet.create({
  card: { width: SHOP_ITEM_CARD_WIDTH },
  fill: { flex: 1 },
  art: {
    width: ART_WIDTH,
    height: ART_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artFill: {
    alignSelf: 'stretch',
    height: ART_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heart: { position: 'absolute', top: spacing.xs, right: spacing.xs },
  title: { minHeight: typography.bodyStrong.lineHeight * 2 },
  soldOut: { opacity: 0.5 },
});
