import React, { memo, useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, spacing, typography, useTheme } from '../../theme';
import type { ShopSuggestion } from '../../types/models';
import { formatCoins } from '../../utils/format';
import { Box } from '../layout/Box';
import { VStack } from '../layout/Stack';
import { AppImage } from '../media/AppImage';
import { Emoji } from '../media/Emoji';
import { Pressable } from '../form/Pressable';
import { SHOP_ITEM_CARD_WIDTH } from '../shop/ShopItemCard';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { CoinAmount } from '../wallet/CoinAmount';

/** Square and edge to edge, the shop card's own photo well (D-127). */
const ART = SHOP_ITEM_CARD_WIDTH;

interface Props {
  suggestion: ShopSuggestion;
  onPress: (itemId: string) => void;
}

/**
 * One product the shop picked for this member (RULES R19), as a Home card:
 * the photo, the name, the coins and the reason it is here.
 *
 * The shop's own card width and art well, so Home's shelf and the shop's
 * featured shelf line up card for card. No "Add" button: a picked item may
 * need a size, and the place a size is chosen is the product's page, which
 * the whole card opens.
 *
 * The price is muted when the wallet does not cover it, rather than the
 * card hidden — the server sorts by affordability and never filters on it,
 * and the card keeps that promise.
 */
export const ProductPickCard = memo(({ suggestion, onPress }: Props) => {
  const { colors } = useTheme();
  const press = useCallback(
    () => onPress(suggestion.itemId),
    [onPress, suggestion.itemId],
  );

  return (
    <Pressable
      onPress={press}
      feedback="scale"
      accessibilityRole="button"
      accessibilityLabel={`${suggestion.title}, ${formatCoins(
        suggestion.coinPrice,
      )} coins. ${suggestion.reason}`}
    >
      <Card radius="lg" padding="md" style={styles.card}>
        <VStack gap="sm">
          <View style={styles.bleed}>
            <AppImage
              uri={suggestion.imageUrl}
              width={ART}
              height={ART}
              radius="none"
              resizeMode="cover"
              fallback={
                <Box bg="muted" style={styles.art}>
                  <Emoji size="xl" label={suggestion.title}>
                    {suggestion.emoji ?? '🎁'}
                  </Emoji>
                </Box>
              }
            />
          </View>

          <VStack gap="xs">
            <AppText
              variant="bodyStrong"
              numberOfLines={2}
              style={styles.title}
            >
              {suggestion.title}
            </AppText>
            <CoinAmount
              amount={suggestion.coinPrice}
              size="md"
              tint={
                suggestion.affordable ? colors.brandAccent : colors.textTertiary
              }
              withUnit
            />
            <AppText
              variant="miniMicro"
              color="textTertiary"
              numberOfLines={2}
              style={styles.reason}
            >
              {suggestion.reason}
            </AppText>
          </VStack>
        </VStack>
      </Card>
    </Pressable>
  );
});

ProductPickCard.displayName = 'ProductPickCard';

const styles = StyleSheet.create({
  card: { width: SHOP_ITEM_CARD_WIDTH, overflow: 'hidden' },
  art: {
    width: ART,
    height: ART,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The card's padding pulled back around the photo, so it runs to the edges.
  bleed: {
    marginTop: -spacing.md,
    marginHorizontal: -spacing.md,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    overflow: 'hidden',
  },
  // Two-line floors, so a one-line name or reason does not pull the card
  // shorter than its neighbours.
  title: { minHeight: typography.bodyStrong.lineHeight * 2 },
  reason: { minHeight: typography.miniMicro.lineHeight * 2 },
});
