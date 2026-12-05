import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  Ban,
  Factory,
  Globe,
  Package,
  Palette,
  RotateCcw,
  Ruler,
  Scale,
  Ship,
  Store,
  Tag,
} from 'lucide-react-native';
import { HistoryHeader } from '../../components/history/HistoryHeader';
import { VStack } from '../../components/layout/Stack';
import { ProductFeatureList } from '../../components/shop/ProductFeatureList';
import {
  ProductInfoCard,
  type ProductInfoRow,
} from '../../components/shop/ProductInfoCard';
import { SPEC_ICONS } from '../../components/shop/productIcons';
import { AppText } from '../../components/ui/AppText';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Screen } from '../../components/ui/Screen';
import { shopApi } from '../../services/api/endpoints';
import { useCoinBalance } from '../../stores/coinsStore';
import { useShopItem, useShopStore } from '../../stores/shopStore';
import { useThemedStyles, type ThemeShape } from '../../theme';
import type { ShopItem } from '../../types/models';
import type { RootStackScreenProps } from '../../types/navigation';

const makeStyles = ({ spacing }: ThemeShape) =>
  StyleSheet.create({
    content: { paddingBottom: spacing.xxxl, gap: spacing.xl },
    empty: { paddingVertical: spacing.xl },
  });

/** The maker's facts in the order a label prints them. */
const MAKER_ROWS: {
  key: keyof NonNullable<ShopItem['manufacturerInfo']>;
  label: string;
  icon: ProductInfoRow['icon'];
}[] = [
  { key: 'genericName', label: 'Generic name', icon: Tag },
  { key: 'netQuantity', label: 'Net quantity', icon: Scale },
  { key: 'countryOfOrigin', label: 'Country of origin', icon: Globe },
  { key: 'manufacturer', label: 'Manufactured by', icon: Factory },
  { key: 'packer', label: 'Packed by', icon: Package },
  { key: 'importer', label: 'Imported by', icon: Ship },
];

const Section = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <VStack gap="md">
    <AppText variant="h3">{title}</AppText>
    {children}
  </VStack>
);

/**
 * "All details" of a product (D-130): everything the catalogue says about
 * it, under the headings a shop app files them under — the specifications,
 * the full description, the features, the warranty, who made it, and who
 * sells it and whether it can go back. The product page keeps only its
 * highlights; this is where the rest is read.
 *
 * Every line is the panel's, from the item as the server sent it; a part
 * with nothing filled in is left out rather than drawn empty.
 */
export const ProductAllDetailsScreen = () => {
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation();
  const route = useRoute<RootStackScreenProps<'ProductAllDetails'>['route']>();
  const { id } = route.params;
  const balance = useCoinBalance();
  const cached = useShopItem(id);
  const upsertItem = useShopStore(s => s.upsertItem);
  const [fetched, setFetched] = useState<ShopItem | null>(null);
  const [isLoading, setLoading] = useState(cached === null);
  const item = fetched ?? cached;

  // The product page has just read it; a deep link here has not.
  useEffect(() => {
    if (cached) return undefined;
    let cancelled = false;
    shopApi
      .item(id)
      .then(result => {
        if (cancelled) return;
        setFetched(result);
        upsertItem(result);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Read once for the id; the cache filling in later needs no second read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, upsertItem]);

  const onPressBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigation.navigate('ProductDetail', { id });
  }, [id, navigation]);

  const specRows = useMemo<ProductInfoRow[]>(() => {
    if (!item) return [];
    const rows: ProductInfoRow[] = [...item.highlights, ...item.specs].map(
      spec => ({
        icon: SPEC_ICONS[spec.icon],
        label: spec.label,
        value: spec.value,
      }),
    );
    if (item.sizes.length > 0) {
      rows.push({ icon: Ruler, label: 'Sizes', value: item.sizes.join(', ') });
    }
    if (item.colors.length > 0) {
      rows.push({
        icon: Palette,
        label: 'Colours',
        value: item.colors.map(c => c.name).join(', '),
      });
    }
    // A label said twice — in the highlights and the specs — once.
    const seen = new Set<string>();
    return rows.filter(row => {
      const key = `${row.label}|${row.value}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [item]);

  const makerRows = useMemo<ProductInfoRow[]>(() => {
    const info = item?.manufacturerInfo;
    if (!info) return [];
    return MAKER_ROWS.flatMap(row => {
      const value = info[row.key];
      return value ? [{ icon: row.icon, label: row.label, value }] : [];
    });
  }, [item]);

  const sellerRows = useMemo<ProductInfoRow[]>(() => {
    if (!item) return [];
    const rows: ProductInfoRow[] = [];
    if (item.seller) {
      rows.push({ icon: Store, label: 'Sold by', value: item.seller });
    }
    if (item.returnDays !== null) {
      rows.push(
        item.returnDays > 0
          ? {
              icon: RotateCcw,
              label: 'Returns',
              value: `Within ${item.returnDays} days of delivery`,
            }
          : { icon: Ban, label: 'Returns', value: 'Not returnable' },
      );
    }
    return rows;
  }, [item]);

  return (
    <Screen edges={['top']}>
      <HistoryHeader
        coins={balance}
        onPressBack={onPressBack}
        title="All details"
        subtitle={item?.title ?? ' '}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {!item ? (
          <Card radius="xl" style={styles.empty}>
            <EmptyState
              title={isLoading ? 'Loading' : "Couldn't find that item"}
              message={
                isLoading ? 'One moment.' : 'It may have been taken off sale.'
              }
            />
          </Card>
        ) : (
          <>
            {specRows.length > 0 ? (
              <Section title="Specifications">
                <ProductInfoCard rows={specRows} />
              </Section>
            ) : null}

            {item.description ? (
              <Section title="Description">
                <Card radius="xl" padding="base">
                  <AppText variant="caption" color="textSecondary">
                    {item.description}
                  </AppText>
                </Card>
              </Section>
            ) : null}

            {item.features.length > 0 ? (
              <Section title="Key features">
                <ProductFeatureList features={item.features} />
              </Section>
            ) : null}

            {item.warranty ? (
              <Section title="Warranty">
                <Card radius="xl" padding="base">
                  <VStack gap="xs">
                    <AppText variant="bodyStrong">
                      {item.warranty.summary}
                    </AppText>
                    {item.warranty.details ? (
                      <AppText variant="caption" color="textSecondary">
                        {item.warranty.details}
                      </AppText>
                    ) : null}
                  </VStack>
                </Card>
              </Section>
            ) : null}

            {makerRows.length > 0 ? (
              <Section title="Manufacturer info">
                <ProductInfoCard rows={makerRows} />
              </Section>
            ) : null}

            {sellerRows.length > 0 ? (
              <Section title="Seller & returns">
                <ProductInfoCard rows={sellerRows} />
              </Section>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
};
