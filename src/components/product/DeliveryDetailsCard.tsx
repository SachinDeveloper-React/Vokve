import React, { memo } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import {
  Ban,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Store,
  Truck,
  type LucideIcon,
} from 'lucide-react-native';
import { useTheme, useThemedStyles, type ThemeShape } from '../../theme';
import type { ProductDelivery } from '../../types/models';
import { formatDayMonthYear } from '../../utils/format';
import { Divider } from '../layout/Divider';
import { HStack, VStack } from '../layout/Stack';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface Props {
  title: string;
  delivery: ProductDelivery | null;
  isLoading: boolean;
  /** The delivery charge from the till's quote — "Free delivery", "49 coins delivery"; null before it lands. */
  chargeLabel: string | null;
  onChangeAddress: () => void;
  onAddAddress: () => void;
}

const makeStyles = ({ spacing }: ThemeShape) =>
  StyleSheet.create({
    row: { paddingVertical: spacing.xs },
    loading: { paddingVertical: spacing.base },
  });

const Row = ({
  icon,
  tint,
  title,
  lines,
  trailing,
}: {
  icon: LucideIcon;
  tint?: string;
  title: string;
  lines: (string | null | undefined)[];
  trailing?: React.ReactNode;
}) => {
  const styles = useThemedStyles(makeStyles);
  const shown = lines.filter((line): line is string => Boolean(line));
  return (
    <HStack
      align="start"
      gap="md"
      style={styles.row}
      accessible={!trailing}
      accessibilityLabel={[title, ...shown].join('. ')}
    >
      <Icon as={icon} size="md" color="textSecondary" tint={tint} />
      <VStack flex={1} gap="xxs">
        <AppText variant="bodyStrong">{title}</AppText>
        {shown.map(line => (
          <AppText key={line} variant="caption" color="textSecondary">
            {line}
          </AppText>
        ))}
      </VStack>
      {trailing}
    </HStack>
  );
};

/**
 * "Delivery details" on a product page (D-130): where it would go — the
 * member's address, with a way to change it — when it would arrive there,
 * what delivery costs, who sells it, whether it can be sent back and what
 * warranty it carries.
 *
 * Every line is the server's: the date is the window an order to that
 * address would be placed with today, the charge is the till's own quote,
 * and the seller, returns and warranty are the product's. The app adds
 * nothing up.
 */
export const DeliveryDetailsCard = memo(
  ({
    title,
    delivery,
    isLoading,
    chargeLabel,
    onChangeAddress,
    onAddAddress,
  }: Props) => {
    const styles = useThemedStyles(makeStyles);
    const { colors } = useTheme();

    if (!delivery && !isLoading) return null;

    const address = delivery?.address ?? null;
    const window = delivery?.window ?? null;
    const returns = delivery?.returns ?? null;

    return (
      <VStack gap="md">
        <AppText variant="h3">{title}</AppText>
        <Card radius="xl" padding="base">
          {!delivery ? (
            <ActivityIndicator
              color={colors.primary}
              style={styles.loading}
              accessibilityLabel="Checking delivery"
            />
          ) : (
            <VStack gap="sm">
              {address ? (
                <Row
                  icon={MapPin}
                  title={`Deliver to ${address.name}, ${address.postalCode}`}
                  lines={[
                    [address.line1, address.line2, address.city]
                      .filter(Boolean)
                      .join(', '),
                  ]}
                  trailing={
                    <Button
                      label="Change"
                      size="xs"
                      variant="secondary"
                      onPress={onChangeAddress}
                      accessibilityLabel="Change the delivery address"
                    />
                  }
                />
              ) : (
                <Row
                  icon={MapPin}
                  title="Where should it go?"
                  lines={['Add an address to see when it would arrive.']}
                  trailing={
                    <Button
                      label="Add"
                      size="xs"
                      variant="secondary"
                      onPress={onAddAddress}
                      accessibilityLabel="Add a delivery address"
                    />
                  }
                />
              )}

              {window ? (
                <>
                  <Divider />
                  <Row
                    icon={Truck}
                    title={`Delivery by ${formatDayMonthYear(window.to)}`}
                    lines={[
                      chargeLabel,
                      delivery.zone ? `Delivering to ${delivery.zone}` : null,
                    ]}
                  />
                </>
              ) : chargeLabel ? (
                <>
                  <Divider />
                  <Row icon={Truck} title={chargeLabel} lines={[]} />
                </>
              ) : null}

              {delivery.seller ? (
                <>
                  <Divider />
                  <Row
                    icon={Store}
                    title={`Sold by ${delivery.seller.name}`}
                    lines={[delivery.seller.note]}
                  />
                </>
              ) : null}

              {returns ? (
                <>
                  <Divider />
                  <Row
                    icon={returns.days > 0 ? RotateCcw : Ban}
                    tint={returns.days > 0 ? undefined : colors.warning}
                    title={
                      returns.days > 0
                        ? `${returns.days}-day return`
                        : 'No return'
                    }
                    lines={[returns.note]}
                  />
                </>
              ) : null}

              {delivery.warranty ? (
                <>
                  <Divider />
                  <Row
                    icon={ShieldCheck}
                    tint={colors.success}
                    title={delivery.warranty.summary}
                    lines={[delivery.warranty.details]}
                  />
                </>
              ) : null}
            </VStack>
          )}
        </Card>
      </VStack>
    );
  },
);

DeliveryDetailsCard.displayName = 'DeliveryDetailsCard';
