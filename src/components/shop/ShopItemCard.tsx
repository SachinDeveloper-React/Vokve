import React, { memo, useCallback, useState } from 'react';
import {
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { ShoppingCart } from 'lucide-react-native';
import { useCoinBalance } from '../../stores/coinsStore';
import { radius, spacing, typography, useTheme } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import type { ShopItem } from '../../types/models';
import { itemCoinGoal, itemGoalStatus } from '../../utils/coinGoal';
import { withAlpha } from '../../utils/color';
import { Box } from '../layout/Box';
import { HStack, VStack } from '../layout/Stack';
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
 * A shelf card's width: two and a bit across a phone, so the third peeks in
 * from the edge and says the row scrolls. Every card in a row is this wide
 * whatever its title, so the row scrolls in even steps.
 */
export const SHOP_ITEM_CARD_WIDTH = moderateScale(158);

/**
 * The photo is square and runs to the card's edges (D-127), the way a
 * sports retailer's shelf is laid out: product photos are square (RULES
 * R18), and a square well shows the whole of one where the old landscape
 * strip cut the top and bottom off every shoe and bottle.
 */
const RAIL_ART = SHOP_ITEM_CARD_WIDTH;

/**
 * The square a grid cell will be before it has measured itself: half the
 * screen inside the page's gutters, less the cell's own padding. The grids
 * that use `fill` are all laid out that way, so the first frame is already
 * the right size and the measurement only corrects a screen that is not.
 */
function estimateGridArt(windowWidth: number): number {
  return Math.floor((windowWidth - spacing.base * 2) / 2 - spacing.xs * 2);
}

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
export const ShopItemCard = memo(
  ({ item, onPress, fill = false, showGoal = false }: Props) => {
    const { colors, isDark } = useTheme();
    const { width: windowWidth } = useWindowDimensions();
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

    // A grid cell's square is its own width, which only the layout knows.
    const [measured, setMeasured] = useState<number | null>(null);
    const onLayout = useCallback(
      (event: LayoutChangeEvent) => {
        if (!fill) return;
        const next = Math.floor(event.nativeEvent.layout.width);
        setMeasured(current => (current === next ? current : next));
      },
      [fill],
    );
    const art = fill ? measured ?? estimateGridArt(windowWidth) : RAIL_ART;

    return (
      <Card
        radius="lg"
        padding="md"
        onLayout={onLayout}
        style={[styles.card, fill ? styles.fill : styles.rail]}
      >
        {/* The whole card opens the item — photo, name, stars and price —
            not the photo alone (D-130); only the heart and the button
            below do something else. */}
        <Pressable
          onPress={handlePress}
          feedback="opacity"
          accessibilityRole="button"
          accessibilityLabel={`${item.title}, view details`}
          style={styles.open}
        >
          <View style={[styles.art, { width: art, height: art }]}>
            {item.images.length > 0 ? (
              // The cover photo, the same one the item's page opens on. The
              // emoji stays as the fallback for a photo that fails to load.
              <AppImage
                uri={item.images[0]}
                width={art}
                height={art}
                radius="none"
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
                style={[styles.emojiWell, { width: art, height: art }]}
              >
                <Emoji size="xl" label={item.title}>
                  {item.emoji}
                </Emoji>
              </Box>
            )}

            {!item.inStock ? (
              // Sold out stays on the shelf, washed over rather than hidden:
              // somebody saving up for it needs to be able to find it.
              <View
                style={[
                  styles.soldOut,
                  {
                    backgroundColor: withAlpha(
                      colors.card,
                      isDark ? 0.55 : 0.6,
                    ),
                  },
                ]}
              >
                <Box px="sm" py="xxs" radius="pill" bg="muted">
                  <AppText variant="miniMicro" color="textSecondary">
                    Sold out
                  </AppText>
                </Box>
              </View>
            ) : null}

            {item.badge ? (
              <View style={styles.badge}>
                <ShopItemBadge badge={item.badge} />
              </View>
            ) : null}
          </View>

          <VStack gap="xxs" flex={1} style={styles.body}>
            {item.subcategory ? (
              // What kind of thing it is, the line a retailer's card leads with.
              <AppText
                variant="miniMicro"
                color="textTertiary"
                numberOfLines={1}
              >
                {item.subcategory.toUpperCase()}
              </AppText>
            ) : null}
            <AppText variant="body" numberOfLines={2} style={styles.title}>
              {item.title}
            </AppText>
            <RatingStars
              value={item.rating.average}
              count={item.rating.count}
              emptyLabel="No reviews yet"
            />
            <VStack gap="xxs" flex={1} justify="end" style={styles.price}>
              {mode === 'coins' ? (
                // A coins-only item prices in coins: the rupees would be a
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
          </VStack>
        </Pressable>

        {/* After the card's body, so it sits on top and keeps its own tap. */}
        <View style={styles.heart}>
          <WishlistButton item={item} size="sm" raised />
        </View>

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
      </Card>
    );
  },
);

ShopItemCard.displayName = 'ShopItemCard';

/**
 * What the primitives have no tokens for: the photo running to the card's
 * edges (the card's own padding pulled back around it), the two-line floor
 * under the title so a one-line name does not pull its price out of line
 * with its neighbours, and the wash over a sold-out photo.
 */
const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  rail: { width: SHOP_ITEM_CARD_WIDTH },
  fill: { flex: 1 },
  open: { flex: 1 },
  art: {
    marginTop: -spacing.md,
    marginHorizontal: -spacing.md,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    overflow: 'hidden',
  },
  emojiWell: { alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: spacing.sm, left: spacing.sm },
  heart: { position: 'absolute', top: spacing.sm, right: spacing.sm },
  soldOut: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { paddingTop: spacing.sm, paddingBottom: spacing.sm },
  title: { minHeight: typography.body.lineHeight * 2 },
  price: { paddingTop: spacing.xxs },
});
