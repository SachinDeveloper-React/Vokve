import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { CircleCheck, CircleAlert } from 'lucide-react-native';
import { useTheme, useThemedStyles, type ThemeShape } from '../../theme';
import type { PaymentMode, ShopItem } from '../../types/models';
import { withAlpha } from '../../utils/color';
import { formatCoins, formatMoney } from '../../utils/format';
import { HStack, VStack } from '../layout/Stack';
import { Icon } from '../media/Icon';
import { discountPercent, mrpCoins, savedPaise } from '../shop/discount';
import { AppText } from '../ui/AppText';
import { CoinAmount } from '../wallet/CoinAmount';

interface Props {
  item: ShopItem;
  /** How this item is bought (RULES R11). */
  mode: PaymentMode;
}

const makeStyles = ({ colors, spacing, radius }: ThemeShape) =>
  StyleSheet.create({
    brand: { color: colors.brandAccent },
    unit: { fontWeight: '600' },
    struck: { textDecorationLine: 'line-through' },
    off: {
      paddingVertical: 2,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      backgroundColor: withAlpha(colors.success, 0.14),
    },
    offText: { color: colors.success, fontWeight: '700' },
  });

/**
 * The price, the way the shop takes payment for this item — coins, rupees,
 * or rupees with the coins that may go towards them — and, when the list
 * price is higher, that price struck through, how much is off and what it
 * saves. In a coins shop the saving is in coins too: a struck "₹1,199"
 * beside "3,196 coins" would be comparing two different things.
 */
export const ProductPriceBlock = memo(({ item, mode }: Props) => {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const off = discountPercent(item);
  const listCoins = mrpCoins(item);

  const chip =
    off > 0 ? (
      <View style={styles.off}>
        <AppText variant="micro" style={styles.offText}>
          {`${off}% off`}
        </AppText>
      </View>
    ) : null;

  return (
    <VStack gap="xs">
      {mode === 'coins' ? (
        <>
          <HStack align="center" gap="sm" wrap>
            <HStack align="baseline" gap="xxs">
              <CoinAmount
                amount={item.coinPrice}
                size="lg"
                tint={colors.brandAccent}
              />
              <AppText variant="micro" style={[styles.brand, styles.unit]}>
                coins
              </AppText>
            </HStack>
            {listCoins !== null ? (
              <AppText
                variant="caption"
                color="textTertiary"
                style={styles.struck}
              >
                {formatCoins(listCoins)}
              </AppText>
            ) : null}
            {chip}
          </HStack>
          {listCoins !== null ? (
            <AppText variant="micro" color="success">
              {`You save ${formatCoins(listCoins - item.coinPrice)} coins`}
            </AppText>
          ) : null}
        </>
      ) : (
        <>
          <HStack align="center" gap="sm" wrap>
            <AppText variant="h1" style={styles.brand}>
              {formatMoney(item.price, item.currency)}
            </AppText>
            {off > 0 && item.mrp !== null ? (
              <AppText
                variant="caption"
                color="textTertiary"
                style={styles.struck}
              >
                {formatMoney(item.mrp, item.currency)}
              </AppText>
            ) : null}
            {chip}
          </HStack>
          {off > 0 ? (
            <AppText variant="micro" color="success">
              {`You save ${formatMoney(savedPaise(item), item.currency)}`}
            </AppText>
          ) : null}
          {mode === 'mixed' && item.coinsMax > 0 ? (
            <HStack align="center" gap="xxs" wrap>
              <AppText variant="micro" color="textSecondary">
                {item.coinsMin === 0
                  ? 'Use up to'
                  : item.coinsMin >= item.coinsMax
                  ? 'Takes'
                  : `Use ${formatCoins(item.coinsMin)} to`}
              </AppText>
              <CoinAmount
                amount={item.coinsMax}
                size="sm"
                tint={colors.brandAccent}
                withUnit
              />
            </HStack>
          ) : null}
        </>
      )}

      <HStack align="center" gap="xxs">
        <Icon
          as={item.inStock ? CircleCheck : CircleAlert}
          size="xs"
          color={item.inStock ? 'success' : 'warning'}
        />
        <AppText variant="micro" color={item.inStock ? 'success' : 'warning'}>
          {item.inStock
            ? 'In stock'
            : 'Sold out — save it to hear when it is back'}
        </AppText>
      </HStack>
    </VStack>
  );
});

ProductPriceBlock.displayName = 'ProductPriceBlock';
