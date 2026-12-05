import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { EmailVerificationBanner } from '../../components/account/EmailVerificationBanner';
import { DailyOffersCard } from '../../components/shop/DailyOffersCard';
import { FeaturedRewardsRow } from '../../components/shop/FeaturedRewardsRow';
import { ShopAssuranceStrip } from '../../components/shop/ShopAssuranceStrip';
import {
  ShopCategoryFilter,
  type ShopFilter,
} from '../../components/shop/ShopCategoryFilter';
import { PickedForYouRow } from '../../components/shop/PickedForYouRow';
import { ShopCoinsBanner } from '../../components/shop/ShopCoinsBanner';
import { ShopHeader } from '../../components/shop/ShopHeader';
import { ShopSearchBar } from '../../components/shop/ShopSearchBar';
import { SponsoredCarousel } from '../../components/shop/SponsoredAd';
import { useOpenShopLink } from '../../components/shop/useOpenShopLink';
import {
  TopCategoriesGrid,
  type ShopTile,
} from '../../components/shop/TopCategoriesGrid';
import {
  MORE_DEPARTMENT,
  departmentsOf,
  shopCategoriesOf,
} from '../../components/shop/categories';
import { WishlistGoalsCard } from '../../components/shop/WishlistGoalsCard';
import { LoadState } from '../../components/ui/LoadState';
import { CampaignBanner } from '../../components/campaign/CampaignBanner';
import { ReferralPromoCard } from '../../components/referral/ReferralPromoCard';
import { Screen } from '../../components/ui/Screen';
import { useServerRead } from '../../hooks/useServerRead';
import { useShopAds } from '../../hooks/useShopAds';
import { shopApi } from '../../services/api/endpoints';
import { useReferralCard } from '../../hooks/useContent';
import { useAfterTransition } from '../../hooks/useAfterTransition';
import { useAuthStatus, useCurrentUser } from '../../stores/authStore';
import { useCartCount } from '../../stores/cartStore';
import { useCoinBalance } from '../../stores/coinsStore';
import {
  usePaymentMode,
  useShopCategories,
  useShopDepartments,
  useShopItems,
  useShopStore,
} from '../../stores/shopStore';
import {
  useWishlistCount,
  useWishlistItems,
  useWishlistStore,
} from '../../stores/wishlistStore';
import { useTheme, useThemedStyles, type ThemeShape } from '../../theme';
import type { PaymentMode, ShopCategory, ShopItem } from '../../types/models';
import { whenIdle, type Idle } from '../../utils/idle';

const makeStyles = ({ spacing }: ThemeShape) =>
  StyleSheet.create({
    content: { paddingBottom: spacing.xxxl, gap: spacing.base },
  });

const SHOP_FRONT_ADS = { placement: 'shop' } as const;

/** The line under the shop's name: what paying here means (RULES R11). */
const SUBTITLE: Record<PaymentMode, string> = {
  coins: 'Redeem your coins for gear you will use',
  money: 'Gear up for every workout',
  mixed: 'Gear up — pay with money, coins, or both',
};

/**
 * The shop's front: a search field, the featured shelf, the category tiles,
 * the deals card — each a door to a page that pages from the server.
 *
 * A `ScrollView` of sections rather than a recycling list: only the shelf
 * scrolls, sideways, and it holds the featured rows of a catalogue the
 * store already has. Everything longer than that lives on the browse
 * screen, which is a list and knows how to load more.
 *
 * The filter row narrows the shelf in place, for a user browsing here; the
 * tiles lower down open the category's own page, for one who wants all of
 * it. Both are the same shelves — whatever the server is carrying — drawn
 * twice.
 *
 * **The tab changes before any of this happens.** Everything below the
 * chips is the expensive half — a shelf of cards with their art, the
 * category tiles, the offers — and mounting it in the same frame as the tab
 * press is what made the Shop tab feel stuck on Android: the press lands,
 * the bar waits for this screen's first commit, and nothing moves until it
 * is done. So the cheap half paints first and the rest is gated on
 * `useAfterTransition`; the catalogue sync waits for the same moment,
 * rather than competing with the transition for the thread it is running on.
 */
export const ShopScreen = () => {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const navigation = useNavigation();

  /**
   * The invite card for this screen, as the server wrote it — null where the
   * operator has not put one here, and then nothing is drawn.
   */
  const referralCard = useReferralCard('shop');
  const onOpenReferral = useCallback(
    () => navigation.navigate('Referral'),
    [navigation],
  );
  const user = useCurrentUser();
  const balance = useCoinBalance();
  const isSignedIn = useAuthStatus() === 'authenticated';

  const shopItems = useShopItems();
  const categories = useShopCategories();
  const rawDepartments = useShopDepartments();
  // Men, Women, Kids, Sports (D-127) — or nothing, from a server without
  // departments, and then the shop is drawn flat by shelf as it always was.
  const departments = useMemo(
    () => departmentsOf(rawDepartments, categories),
    [categories, rawDepartments],
  );
  const byDepartment = departments.length > 0;
  const isCatalogueSyncing = useShopStore(s => s.isSyncing);
  const catalogueSyncedAt = useShopStore(s => s.syncedAt);
  const catalogueError = useShopStore(s => s.syncError);
  const hydrateCatalogue = useShopStore(s => s.hydrateFromServer);
  const refreshCatalogueIfStale = useShopStore(s => s.refreshIfStale);

  const cartCount = useCartCount();
  const paymentMode = usePaymentMode();
  const wishlistCount = useWishlistCount();
  const savedItems = useWishlistItems();

  const [filter, setFilter] = useState<ShopFilter>('all');
  const ready = useAfterTransition();
  // Sponsored products between the rows (D-130): asked for with the rest of
  // the heavy half, not on the frame the tab press lands on, and read again
  // with the shop.
  const ads = useShopAds(ready ? SHOP_FRONT_ADS : null, catalogueSyncedAt);
  const onPressAd = useOpenShopLink();

  // The catalogue is stock-aware, so the tab refreshes on focus — stale-checked,
  // and only with a session, like the wallet.
  //
  // After the interaction, never inside it: the sync parses a hundred items
  // and sets the store, and doing that while the tab is still animating puts
  // both on the same thread with the bar waiting. Re-armed on every focus,
  // because coming back to the tab is a transition too.
  useEffect(() => {
    if (!isSignedIn) {
      return undefined;
    }
    let idle: Idle | null = null;
    const refresh = () => {
      idle?.cancel();
      idle = whenIdle(() => {
        idle = null;
        refreshCatalogueIfStale();
        useWishlistStore.getState().refreshItemsIfStale();
      });
    };
    refresh();
    const stopListening = navigation.addListener('focus', refresh);
    return () => {
      idle?.cancel();
      stopListening();
    };
  }, [isSignedIn, navigation, refreshCatalogueIfStale]);

  // The shelf: featured items first, then the rest, under the chosen chip.
  // A department chip keeps what is listed anywhere under it — the server
  // says which departments each item is in, so no second read is needed.
  const featured = useMemo(() => {
    const unplaced = new Set(
      departments
        .find(entry => entry.value === MORE_DEPARTMENT)
        ?.categories.map(shelf => shelf.category) ?? [],
    );
    const pool =
      filter === 'all'
        ? shopItems
        : filter === 'deals'
        ? shopItems.filter(item => item.isDeal)
        : !byDepartment
        ? shopItems.filter(item => item.category === filter)
        : filter === MORE_DEPARTMENT
        ? shopItems.filter(item => unplaced.has(item.category))
        : shopItems.filter(item => item.departments.includes(filter));
    return [...pool].sort((a, b) => Number(b.featured) - Number(a.featured));
  }, [byDepartment, departments, filter, shopItems]);

  /** The department the chips are on, when they are on one. */
  const department = byDepartment
    ? departments.find(entry => entry.value === filter) ?? null
    : null;

  const onOpenAccount = useCallback(
    () => navigation.navigate('Main', { screen: 'Account' }),
    [navigation],
  );
  const onOpenCart = useCallback(
    () => navigation.navigate('Cart'),
    [navigation],
  );
  const onOpenWishlist = useCallback(
    () => navigation.navigate('Wishlist'),
    [navigation],
  );
  const onOpenItem = useCallback(
    (item: ShopItem) => navigation.navigate('ProductDetail', { id: item.id }),
    [navigation],
  );

  /**
   * The member's own shelf (RULES R19). Keyed on the coin balance, because
   * affordability is half of what decides the order — a shelf that still
   * greyed out a reward after the coins for it landed would be answering
   * a question they had already closed.
   */
  const picks = useServerRead(
    // Null until the tab transition has finished, so this read is not in
    // the commit the press lands on. That frame is deliberately cheap —
    // the shelf, the tiles and a hundred-item parse all used to land in
    // it and the bar waited on them — and a recommendation is the least
    // urgent thing on the screen.
    ready ? `shop:suggestions:${Math.floor(balance)}` : null,
    () => shopApi.suggestions(),
  );
  const onOpenSuggestion = useCallback(
    (id: string) => navigation.navigate('ProductDetail', { id }),
    [navigation],
  );
  const onOpenSearch = useCallback(
    () => navigation.navigate('ShopSearch'),
    [navigation],
  );
  const onOpenAll = useCallback(
    () => navigation.navigate('ShopBrowse', { title: 'All rewards' }),
    [navigation],
  );
  const onOpenDeals = useCallback(
    () => navigation.navigate('ShopBrowse', { deals: true }),
    [navigation],
  );
  const onOpenCategory = useCallback(
    (category: ShopCategory) => navigation.navigate('ShopBrowse', { category }),
    [navigation],
  );
  /** The tree, opened on one department — or on the first, without one. */
  const onOpenTree = useCallback(
    (value?: string) =>
      navigation.navigate(
        'ShopCategories',
        value ? { department: value } : undefined,
      ),
    [navigation],
  );
  const onOpenDepartmentTree = useCallback(
    () => onOpenTree(department?.value),
    [department, onOpenTree],
  );

  // "View All" on the shelf opens whatever the chips are showing, in full.
  const onViewAllShelf = useCallback(() => {
    if (filter === 'all') {
      onOpenAll();
    } else if (filter === 'deals') {
      onOpenDeals();
    } else if (!byDepartment) {
      onOpenCategory(filter);
    } else if (filter === MORE_DEPARTMENT) {
      onOpenTree(MORE_DEPARTMENT);
    } else {
      navigation.navigate('ShopBrowse', { department: filter });
    }
  }, [
    byDepartment,
    filter,
    navigation,
    onOpenAll,
    onOpenCategory,
    onOpenDeals,
    onOpenTree,
  ]);

  /**
   * The grid under the offers, one level below the chips: the departments
   * while nothing is chosen, the chosen department's shelves once one is,
   * and — from a server without departments — the shelves as before.
   */
  const grid = useMemo((): {
    title: string;
    tiles: ShopTile[];
    onPress: (value: string) => void;
    onViewAll?: () => void;
  } => {
    if (!byDepartment) {
      const counted = shopCategoriesOf(categories);
      return {
        title: 'Top Categories',
        tiles: counted.map(entry => ({
          ...entry,
          count:
            categories?.find(summary => summary.category === entry.value)
              ?.count ??
            shopItems.filter(item => item.category === entry.value).length,
          imageUrl:
            categories?.find(summary => summary.category === entry.value)
              ?.imageUrl ?? null,
        })),
        onPress: onOpenCategory,
      };
    }
    if (department) {
      const presented = shopCategoriesOf(department.categories);
      return {
        title: `Shop ${department.label}`,
        tiles: department.categories.map((shelf, index) => ({
          ...presented[index],
          count: shelf.count,
          imageUrl: shelf.imageUrl,
        })),
        onPress: onOpenCategory,
        onViewAll: onOpenDepartmentTree,
      };
    }
    return {
      title: 'Shop by Category',
      tiles: departments.map(entry => ({ ...entry })),
      onPress: onOpenTree,
      onViewAll: () => onOpenTree(),
    };
  }, [
    byDepartment,
    categories,
    department,
    departments,
    onOpenCategory,
    onOpenDepartmentTree,
    onOpenTree,
    shopItems,
  ]);

  return (
    <Screen edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isCatalogueSyncing && catalogueSyncedAt !== null}
            onRefresh={hydrateCatalogue}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <ShopHeader
          name={user?.name}
          avatarUri={user?.avatarUrl}
          cartCount={cartCount}
          wishlistCount={wishlistCount}
          onPressCart={onOpenCart}
          onPressWishlist={onOpenWishlist}
          onPressAvatar={onOpenAccount}
          subtitle={SUBTITLE[paymentMode]}
        />

        <ShopSearchBar onPress={onOpenSearch} />

        <EmailVerificationBanner reason="place orders" />
        <ShopCoinsBanner balance={balance} onPressBestRewards={onOpenAll} />

        {/* Under the balance: "you have this", then "and this is how far
            it goes towards what you saved" (RULES R20). Two rows at most —
            the shelf is what this tab is for. */}
        <WishlistGoalsCard
          items={savedItems}
          balance={balance}
          limit={2}
          onPressItem={onOpenSuggestion}
          onPressViewAll={onOpenWishlist}
        />

        {/* The operator's campaign for this member, when there is one (RULES M13). */}
        <CampaignBanner placement="shop" />

        <ReferralPromoCard
          card={referralCard}
          at="top"
          onPress={onOpenReferral}
        />

        <ShopCategoryFilter
          value={filter}
          onChange={setFilter}
          categories={categories}
          departments={departments}
        />

        {!ready || catalogueSyncedAt === null ? (
          <LoadState
            loading={!ready || isCatalogueSyncing || catalogueError === null}
            title="Couldn't load the shop"
            message={catalogueError}
            onRetry={hydrateCatalogue}
          />
        ) : (
          <>
            <FeaturedRewardsRow
              items={featured}
              onPressItem={onOpenItem}
              onPressViewAll={onViewAllShelf}
            />

            {ads && ads.ads.length > 0 ? (
              <SponsoredCarousel
                ads={ads.ads}
                label={ads.label}
                seconds={ads.seconds}
                onPress={onPressAd}
              />
            ) : null}

            {/* Under the featured shelf: that one is what the shop is
                proud of, this one is what it thinks *they* want, and the
                second only reads as a recommendation once the first has
                established what the shop sells. */}
            <PickedForYouRow
              suggestions={picks.data?.data ?? []}
              onPressItem={onOpenSuggestion}
            />

            <DailyOffersCard onPressDailyOffers={onOpenDeals} />

            <TopCategoriesGrid
              title={grid.title}
              tiles={grid.tiles}
              onPressTile={grid.onPress}
              onPressViewAll={grid.onViewAll}
            />
          </>
        )}

        <ReferralPromoCard
          card={referralCard}
          at="middle"
          onPress={onOpenReferral}
        />

        <ShopAssuranceStrip />
        <ReferralPromoCard card={referralCard} onPress={onOpenReferral} />
      </ScrollView>
    </Screen>
  );
};
