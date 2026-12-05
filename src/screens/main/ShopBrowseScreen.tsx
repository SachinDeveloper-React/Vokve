import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  OptionSheet,
  type SheetOption,
} from '../../components/disclosure/OptionSheet';
import { HistoryHeader } from '../../components/history/HistoryHeader';
import { VStack } from '../../components/layout/Stack';
import {
  presentationOf,
  shopCategoriesOf,
  trailOf,
} from '../../components/shop/categories';
import {
  SORT_LABEL,
  ShopBrowseToolbar,
  type BrowseChip,
} from '../../components/shop/ShopBrowseToolbar';
import {
  NO_FILTERS,
  ShopFilterSheet,
  countFilters,
  type ShopFilters,
} from '../../components/shop/ShopFilterSheet';
import { ShopItemCard } from '../../components/shop/ShopItemCard';
import {
  GridAd,
  withAds,
  type ShopGridRow,
} from '../../components/shop/SponsoredAd';
import { useOpenShopLink } from '../../components/shop/useOpenShopLink';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Screen } from '../../components/ui/Screen';
import { useCatalogue } from '../../hooks/useCatalogue';
import { useShopAds } from '../../hooks/useShopAds';
import { useCoinBalance } from '../../stores/coinsStore';
import { useShopCategories, useShopDepartments } from '../../stores/shopStore';
import { useTheme, useThemedStyles, type ThemeShape } from '../../theme';
import type { ShopItem, ShopSort } from '../../types/models';
import type { RootStackScreenProps } from '../../types/navigation';

const makeStyles = ({ spacing }: ThemeShape) =>
  StyleSheet.create({
    content: { paddingBottom: spacing.xxxl },
    header: { gap: spacing.md, paddingBottom: spacing.md },
    /** Each cell takes half the width less the gutter; the gap is the gutter. */
    cell: { flex: 1, padding: spacing.xs },
    footer: {
      paddingVertical: spacing.lg,
      alignItems: 'center',
      gap: spacing.sm,
    },
    empty: { paddingVertical: spacing.xl },
  });

/** An ad takes the whole row of the two-across grid. */
const spanAds = (layout: { span?: number }, row: ShopGridRow) => {
  if (row.kind === 'ad') layout.span = 2;
};
const rowType = (row: ShopGridRow) => row.kind;

const SORTS: readonly ShopSort[] = [
  'popular',
  'rating',
  'price_asc',
  'price_desc',
  'newest',
];

/**
 * A page of the catalogue: one shelf, the deals, or everything — from the
 * server, two cards across, paged as the user scrolls, sorted how they ask,
 * narrowed to a subcategory or to what is in stock.
 *
 * The shop's own screen shows a shelf of what the store already holds; this
 * is where the rest of it lives, and it never reads the store for rows —
 * only for the shelf's subcategories, which the tiles' summary already
 * carries. Buying works exactly as it does on the shop: the same hook, the
 * same two sheets.
 */
export const ShopBrowseScreen = () => {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const navigation = useNavigation();
  const route = useRoute<RootStackScreenProps<'ShopBrowse'>['route']>();
  const balance = useCoinBalance();
  const summaries = useShopCategories();
  const departments = useShopDepartments();

  /**
   * A department page (D-127) narrows by its shelves; a shelf page by its
   * subcategories. One row of chips either way — the tree's next level
   * down — so the page is never two rows of chips deep.
   */
  const department = route.params?.category
    ? undefined
    : route.params?.department;
  const [shelf, setShelf] = useState<string | null>(null);
  const category = route.params?.category ?? shelf ?? undefined;
  const deals = route.params?.deals === true;

  const [subcategory, setSubcategory] = useState<string | null>(
    route.params?.subcategory ?? null,
  );
  const [sort, setSort] = useState<ShopSort>('popular');
  const [filters, setFilters] = useState<ShopFilters>(NO_FILTERS);
  const [isSortOpen, setSortOpen] = useState(false);
  const [isFiltersOpen, setFiltersOpen] = useState(false);
  const inStockOnly = Boolean(filters.inStock);

  const query = useMemo(
    () => ({
      department,
      category,
      deals: deals || filters.deals || undefined,
      subcategory: subcategory ?? undefined,
      sort,
      inStock: filters.inStock || undefined,
      minPrice: filters.minPrice,
      maxPrice: filters.maxPrice,
      minRating: filters.minRating,
    }),
    [category, deals, department, filters, sort, subcategory],
  );
  const adsQuery = useMemo(
    () => ({ placement: 'browse' as const, department, category }),
    [category, department],
  );
  const catalogue = useCatalogue(query);

  // The shelf's own label and glyph, as the server sent them: a page
  // opened on a shelf added last week has a title either way.
  const pageShelf = route.params?.category;
  const presentation = pageShelf ? presentationOf(pageShelf, summaries) : null;
  const departmentLabel = department
    ? departments?.find(entry => entry.department === department)?.label
    : undefined;
  const title =
    route.params?.title ??
    (deals
      ? "Today's deals"
      : departmentLabel ?? presentation?.label ?? 'All rewards');
  // Where this page sits — "Men › Clothing" — so two shelves both called
  // Clothing are never mistaken for each other.
  const trail = pageShelf ? trailOf(pageShelf, summaries, departments) : [];
  const counted =
    catalogue.total === null
      ? null
      : `${catalogue.total} ${catalogue.total === 1 ? 'reward' : 'rewards'}${
          inStockOnly ? ' in stock' : ''
        }`;
  const subtitle =
    [trail.length > 1 ? trail.join(' › ') : null, counted]
      .filter(Boolean)
      .join(' · ') || ' ';
  const chips = useMemo<BrowseChip[]>(() => {
    if (pageShelf) {
      return (
        summaries
          ?.find(entry => entry.category === pageShelf)
          ?.subcategories.map(sub => ({
            value: sub.name,
            label: sub.name,
            count: sub.count,
          })) ?? []
      );
    }
    if (department) {
      const under = (summaries ?? []).filter(
        entry => entry.department === department && entry.count > 0,
      );
      const labels = shopCategoriesOf(under);
      return under.map((entry, index) => ({
        value: entry.category,
        label: labels[index].label,
        count: entry.count,
      }));
    }
    return [];
  }, [department, pageShelf, summaries]);
  const chip = pageShelf ? subcategory : department ? shelf : null;
  const onChangeChip = useCallback(
    (value: string | null) => {
      if (pageShelf) setSubcategory(value);
      else setShelf(value);
    },
    [pageShelf],
  );

  const onPressBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigation.navigate('Main', { screen: 'Shop' });
  }, [navigation]);

  const openSort = useCallback(() => setSortOpen(true), []);
  const closeSort = useCallback(() => setSortOpen(false), []);
  const openFilters = useCallback(() => setFiltersOpen(true), []);
  const closeFilters = useCallback(() => setFiltersOpen(false), []);
  const toggleInStock = useCallback(
    () =>
      setFilters(current => ({
        ...current,
        inStock: current.inStock ? undefined : true,
      })),
    [],
  );
  const onOpenItem = useCallback(
    (item: ShopItem) => navigation.navigate('ProductDetail', { id: item.id }),
    [navigation],
  );
  /**
   * The sort list, with the one in force marked rather than greyed out. A
   * disabled row was how this used to say "you are already on this", and
   * disabled reads as "unavailable" — the one sort the user could not pick
   * looked like the one sort the shop would not give them.
   */
  const sortOptions = useMemo<SheetOption<ShopSort>[]>(
    () => SORTS.map(value => ({ value, label: SORT_LABEL[value] })),
    [],
  );

  // Sponsored products every few rows (D-130), across both columns.
  const ads = useShopAds(adsQuery);
  const onPressAd = useOpenShopLink();
  const rows = useMemo(
    () => withAds(catalogue.items, ads?.ads, ads?.every ?? 0),
    [ads, catalogue.items],
  );
  const adLabel = ads?.label ?? 'Sponsored';
  const renderItem = useCallback<ListRenderItem<ShopGridRow>>(
    ({ item: row }) =>
      row.kind === 'ad' ? (
        <GridAd ad={row.ad} label={adLabel} onPress={onPressAd} />
      ) : (
        <View style={styles.cell}>
          <ShopItemCard item={row.item} onPress={onOpenItem} fill />
        </View>
      ),
    [adLabel, onOpenItem, onPressAd, styles.cell],
  );
  const keyExtractor = useCallback((row: ShopGridRow) => row.key, []);

  const header = useMemo(
    () => (
      <View style={styles.header}>
        <HistoryHeader
          coins={balance}
          onPressBack={onPressBack}
          title={title}
          subtitle={subtitle}
        />
        <ShopBrowseToolbar
          chips={chips}
          chip={chip}
          onChangeChip={onChangeChip}
          sort={sort}
          onPressSort={openSort}
          inStockOnly={inStockOnly}
          onToggleInStock={toggleInStock}
          filterCount={countFilters(filters)}
          onPressFilters={openFilters}
        />
      </View>
    ),
    [
      balance,
      filters,
      inStockOnly,
      onPressBack,
      openFilters,
      openSort,
      sort,
      styles.header,
      chips,
      chip,
      onChangeChip,
      subtitle,
      title,
      toggleInStock,
    ],
  );

  const empty = useMemo(() => {
    if (catalogue.isLoading) {
      return (
        <View style={styles.empty}>
          <ActivityIndicator color={colors.primary} />
        </View>
      );
    }
    if (catalogue.error) {
      return (
        <Card radius="xl" style={styles.empty}>
          <EmptyState
            title="Couldn't load the shop"
            message={catalogue.error}
            actionLabel="Try again"
            onAction={catalogue.retry}
          />
        </Card>
      );
    }
    return (
      <Card radius="xl" style={styles.empty}>
        <EmptyState
          title="Nothing here right now"
          message={
            countFilters(filters) > 0
              ? 'Nothing matches those filters. Loosen one, or clear them all.'
              : 'Check back after the next drop.'
          }
          actionLabel={countFilters(filters) > 0 ? 'Clear filters' : undefined}
          onAction={
            countFilters(filters) > 0 ? () => setFilters(NO_FILTERS) : undefined
          }
        />
      </Card>
    );
  }, [
    catalogue.error,
    catalogue.isLoading,
    catalogue.retry,
    colors.primary,
    filters,
    styles.empty,
  ]);

  const footer = useMemo(() => {
    if (catalogue.isLoadingMore) {
      return (
        <View style={styles.footer}>
          <ActivityIndicator color={colors.primary} />
        </View>
      );
    }
    if (catalogue.error && catalogue.items.length > 0) {
      return (
        <VStack style={styles.footer}>
          <AppText variant="caption" color="textSecondary" center>
            {catalogue.error}
          </AppText>
          <Button
            label="Try again"
            variant="secondary"
            size="sm"
            onPress={catalogue.retry}
          />
        </VStack>
      );
    }
    return null;
  }, [
    catalogue.error,
    catalogue.isLoadingMore,
    catalogue.items.length,
    catalogue.retry,
    colors.primary,
    styles.footer,
  ]);

  return (
    <Screen edges={['top']}>
      <FlashList
        data={rows}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        numColumns={2}
        getItemType={rowType}
        overrideItemLayout={spanAds}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        onEndReached={catalogue.loadMore}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl
            refreshing={catalogue.isRefreshing}
            onRefresh={catalogue.refresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      />

      <OptionSheet
        visible={isSortOpen}
        onClose={closeSort}
        title="Sort by"
        options={sortOptions}
        value={sort}
        onSelect={setSort}
      />

      <ShopFilterSheet
        visible={isFiltersOpen}
        filters={filters}
        onApply={setFilters}
        onClose={closeFilters}
      />
    </Screen>
  );
};
