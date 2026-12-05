import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { HistoryHeader } from '../../components/history/HistoryHeader';
import { HStack, VStack } from '../../components/layout/Stack';
import { AppImage } from '../../components/media/AppImage';
import { Icon } from '../../components/media/Icon';
import { Pressable } from '../../components/form/Pressable';
import {
  ALL_FILTER,
  departmentsOf,
  MORE_DEPARTMENT,
  presentationOf,
  shopCategoriesOf,
  type ShopDepartmentPresentation,
} from '../../components/shop/categories';
import { ShopSearchBar } from '../../components/shop/ShopSearchBar';
import { AppText } from '../../components/ui/AppText';
import { Card } from '../../components/ui/Card';
import { IconBadge } from '../../components/ui/IconBadge';
import { LoadState } from '../../components/ui/LoadState';
import { Screen } from '../../components/ui/Screen';
import { useCoinBalance } from '../../stores/coinsStore';
import {
  useShopCategories,
  useShopDepartments,
  useShopStore,
} from '../../stores/shopStore';
import { radius, spacing, useTheme } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import type { ShopCategorySummary } from '../../types/models';
import type { RootStackScreenProps } from '../../types/navigation';
import { withAlpha } from '../../utils/color';

/** The rail down the left: wide enough for "Sports" under its disc, no wider. */
const RAIL_WIDTH = moderateScale(84);
const RAIL_ART = moderateScale(44);
/** A subcategory tile's art: three across what is left beside the rail. */
const TILE_ART = moderateScale(56);

const rewards = (count: number) =>
  `${count} ${count === 1 ? 'reward' : 'rewards'}`;

interface RailProps {
  department: ShopDepartmentPresentation;
  selected: boolean;
  onPress: (value: string) => void;
}

/** One department down the side: its photo or glyph, its name. */
const RailItem = memo(({ department, selected, onPress }: RailProps) => {
  const { colors, isDark } = useTheme();
  const tint = colors[department.tint];
  const press = useCallback(
    () => onPress(department.value),
    [department.value, onPress],
  );

  return (
    <Pressable
      onPress={press}
      feedback="opacity"
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={`${department.label}, ${rewards(department.count)}`}
    >
      <VStack
        align="center"
        gap="xs"
        py="md"
        px="xs"
        style={[
          styles.railItem,
          selected && {
            backgroundColor: colors.card,
            borderLeftColor: colors.brandAccent,
          },
        ]}
      >
        {department.imageUrl ? (
          <AppImage
            uri={department.imageUrl}
            width={RAIL_ART}
            height={RAIL_ART}
            radius="pill"
            resizeMode="cover"
            fallback={
              <IconBadge icon={department.icon} tint={tint} size={RAIL_ART} />
            }
          />
        ) : (
          <View
            style={[
              styles.railDisc,
              {
                backgroundColor: withAlpha(
                  tint,
                  selected ? (isDark ? 0.3 : 0.18) : isDark ? 0.14 : 0.08,
                ),
              },
            ]}
          >
            <Icon as={department.icon} size="md" tint={tint} />
          </View>
        )}
        <AppText
          variant="micro"
          center
          numberOfLines={2}
          style={{
            color: selected ? colors.brandAccent : colors.textSecondary,
          }}
        >
          {department.label}
        </AppText>
      </VStack>
    </Pressable>
  );
});

RailItem.displayName = 'ShopCategoriesRailItem';

interface TileProps {
  label: string;
  count: number;
  shelf: ShopCategorySummary;
  subcategory: string | null;
  onPress: (category: string, subcategory: string | null) => void;
}

/** One subcategory of a shelf, as a tile: the shelf's photo or glyph, the name, the count. */
const SubcategoryTile = memo(
  ({ label, count, shelf, subcategory, onPress }: TileProps) => {
    const { colors, isDark } = useTheme();
    const presentation = presentationOf(shelf.category, [shelf]);
    const tint = colors[presentation.tint];
    const press = useCallback(
      () => onPress(shelf.category, subcategory),
      [onPress, shelf.category, subcategory],
    );

    return (
      <Pressable
        onPress={press}
        feedback="scale"
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${rewards(count)}`}
        style={styles.tile}
      >
        <VStack align="center" gap="xs">
          {shelf.imageUrl ? (
            <AppImage
              uri={shelf.imageUrl}
              width={TILE_ART}
              height={TILE_ART}
              radius="lg"
              resizeMode="cover"
            />
          ) : (
            <View
              style={[
                styles.tileArt,
                { backgroundColor: withAlpha(tint, isDark ? 0.16 : 0.09) },
              ]}
            >
              <Icon as={presentation.icon} size="md" tint={tint} />
            </View>
          )}
          <AppText variant="micro" center numberOfLines={2}>
            {label}
          </AppText>
          <AppText variant="miniMicro" color="textTertiary" center>
            {count}
          </AppText>
        </VStack>
      </Pressable>
    );
  },
);

SubcategoryTile.displayName = 'ShopCategoriesSubcategoryTile';

/**
 * "All categories" (D-127): the shop's tree on one page, the way a sports
 * retailer's app lays it out — who it is for (Men, Women, Kids) or the
 * sport down the side, and beside it each of that department's shelves
 * with its subcategories as tiles.
 *
 * Every level opens the catalogue on exactly what was tapped: the
 * department's "View all" on everything under it, a shelf's heading on the
 * shelf, a tile on one subcategory of it. The counts are the server's, of
 * where things are *listed*, so each number is what the page behind it
 * shows.
 *
 * It reads the tree the shop tab already synced rather than fetching its
 * own: the tab is the only way here, and a second copy of the same answer
 * could disagree with the first for a minute.
 */
export const ShopCategoriesScreen = () => {
  const navigation = useNavigation();
  const route = useRoute<RootStackScreenProps<'ShopCategories'>['route']>();
  const { colors } = useTheme();
  const balance = useCoinBalance();
  const summaries = useShopCategories();
  const rawDepartments = useShopDepartments();
  const syncedAt = useShopStore(s => s.syncedAt);
  const isSyncing = useShopStore(s => s.isSyncing);
  const syncError = useShopStore(s => s.syncError);
  const hydrate = useShopStore(s => s.hydrateFromServer);
  const refreshIfStale = useShopStore(s => s.refreshIfStale);

  useEffect(() => {
    refreshIfStale();
  }, [refreshIfStale]);

  /**
   * The departments — or, from a server without them, one made-up group of
   * every shelf, so the page still lists the shop rather than nothing.
   */
  const departments = useMemo<readonly ShopDepartmentPresentation[]>(() => {
    const real = departmentsOf(rawDepartments, summaries);
    if (real.length > 0) return real;
    const shelves = (summaries ?? []).filter(shelf => shelf.count > 0);
    if (shelves.length === 0) return [];
    return [
      {
        ...ALL_FILTER,
        imageUrl: null,
        count: shelves.reduce((sum, shelf) => sum + shelf.count, 0),
        categories: shelves,
      },
    ];
  }, [rawDepartments, summaries]);

  const [chosen, setChosen] = useState<string | null>(
    route.params?.department ?? null,
  );
  const current =
    departments.find(entry => entry.value === chosen) ?? departments[0] ?? null;

  const onPressBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigation.navigate('Main', { screen: 'Shop' });
  }, [navigation]);
  const onOpenSearch = useCallback(
    () => navigation.navigate('ShopSearch'),
    [navigation],
  );
  const onOpenDepartment = useCallback(() => {
    if (!current || current.value === MORE_DEPARTMENT) return;
    if (current.value === ALL_FILTER.value) {
      navigation.navigate('ShopBrowse', { title: 'All rewards' });
      return;
    }
    navigation.navigate('ShopBrowse', { department: current.value });
  }, [current, navigation]);
  const onOpenPlace = useCallback(
    (category: string, subcategory: string | null) =>
      navigation.navigate('ShopBrowse', {
        category,
        ...(subcategory ? { subcategory } : {}),
      }),
    [navigation],
  );

  const shelves = useMemo(
    () =>
      current
        ? current.categories.map((shelf, index) => ({
            shelf,
            label: shopCategoriesOf(current.categories)[index].label,
          }))
        : [],
    [current],
  );

  return (
    <Screen edges={['top']}>
      <VStack gap="md" style={styles.top}>
        <HistoryHeader
          coins={balance}
          onPressBack={onPressBack}
          title="All Categories"
          subtitle="Shop by who it is for, or by sport"
        />
        <ShopSearchBar onPress={onOpenSearch} />
      </VStack>

      {current === null ? (
        <LoadState
          loading={syncedAt === null || isSyncing || syncError === null}
          title="Couldn't load the shop"
          message={syncError}
          onRetry={hydrate}
        />
      ) : (
        <HStack flex={1} align="stretch" style={styles.body}>
          <ScrollView
            style={[styles.rail, { backgroundColor: colors.muted }]}
            showsVerticalScrollIndicator={false}
          >
            {departments.map(department => (
              <RailItem
                key={department.value}
                department={department}
                selected={department.value === current.value}
                onPress={setChosen}
              />
            ))}
          </ScrollView>

          <ScrollView
            style={styles.panel}
            contentContainerStyle={styles.panelContent}
            showsVerticalScrollIndicator={false}
          >
            <Card radius="lg" padding="md">
              <Pressable
                onPress={onOpenDepartment}
                feedback="opacity"
                disabled={current.value === MORE_DEPARTMENT}
                accessibilityRole="button"
                accessibilityLabel={`View all of ${current.label}, ${rewards(
                  current.count,
                )}`}
              >
                <HStack align="center" justify="between" gap="sm">
                  <VStack gap="xxs" flex={1}>
                    <AppText variant="h3" numberOfLines={1}>
                      {current.label}
                    </AppText>
                    <AppText variant="micro" color="textSecondary">
                      {rewards(current.count)}
                    </AppText>
                  </VStack>
                  {current.value !== MORE_DEPARTMENT ? (
                    <HStack align="center" gap="xxs">
                      <AppText variant="micro" color="primary">
                        View all
                      </AppText>
                      <Icon as={ChevronRight} size="sm" tint={colors.primary} />
                    </HStack>
                  ) : null}
                </HStack>
              </Pressable>
            </Card>

            {shelves.map(({ shelf, label }) => (
              <VStack key={shelf.category} gap="sm">
                <Pressable
                  onPress={() => onOpenPlace(shelf.category, null)}
                  feedback="opacity"
                  accessibilityRole="link"
                  accessibilityLabel={`${label}, ${rewards(shelf.count)}`}
                >
                  <HStack align="center" justify="between" gap="sm">
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {label}
                    </AppText>
                    <HStack align="center" gap="xxs">
                      <AppText variant="micro" color="textSecondary">
                        {shelf.count}
                      </AppText>
                      <Icon
                        as={ChevronRight}
                        size="sm"
                        tint={colors.textTertiary}
                      />
                    </HStack>
                  </HStack>
                </Pressable>

                <View style={styles.tiles}>
                  {shelf.subcategories.length > 0 ? (
                    shelf.subcategories.map(sub => (
                      <SubcategoryTile
                        key={sub.name}
                        label={sub.name}
                        count={sub.count}
                        shelf={shelf}
                        subcategory={sub.name}
                        onPress={onOpenPlace}
                      />
                    ))
                  ) : (
                    // A shelf with no finer grain is still one tap away.
                    <SubcategoryTile
                      label={`All ${label}`}
                      count={shelf.count}
                      shelf={shelf}
                      subcategory={null}
                      onPress={onOpenPlace}
                    />
                  )}
                </View>
              </VStack>
            ))}
          </ScrollView>
        </HStack>
      )}
    </Screen>
  );
};

const styles = StyleSheet.create({
  top: { paddingBottom: spacing.md },
  // The rail runs to the screen's left edge, out of the page's gutter.
  body: { marginHorizontal: -spacing.base },
  rail: { width: RAIL_WIDTH, flexGrow: 0 },
  railItem: {
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
  },
  railDisc: {
    width: RAIL_ART,
    height: RAIL_ART,
    borderRadius: RAIL_ART / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panel: { flex: 1 },
  panelContent: {
    padding: spacing.md,
    paddingBottom: spacing.xxxl,
    gap: spacing.lg,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: spacing.md,
  },
  tile: { width: '33.33%', paddingHorizontal: spacing.xxs },
  tileArt: {
    width: TILE_ART,
    height: TILE_ART,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
