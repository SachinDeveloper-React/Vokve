import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronRight,
  CircleCheck,
  Heart,
  Info,
  ListChecks,
  Lock,
  Ruler,
  Star,
} from 'lucide-react-native';
import { BottomSheet } from '../../components/disclosure/BottomSheet';
import { useToast } from '../../components/feedback/Toast';
import { Pressable } from '../../components/form/Pressable';
import { Divider } from '../../components/layout/Divider';
import { HStack, VStack } from '../../components/layout/Stack';
import { Icon } from '../../components/media/Icon';
import { DeliveryDetailsCard } from '../../components/product/DeliveryDetailsCard';
import { ProductPriceBlock } from '../../components/product/ProductPriceBlock';
import { ProductQuestionsSection } from '../../components/product/ProductQuestionsSection';
import { ProductReviewsSection } from '../../components/product/ProductReviewsSection';
import { ProductShelf } from '../../components/product/ProductShelf';
import { BannerCarousel } from '../../components/shop/BannerCarousel';
import { CoinProgressCard } from '../../components/shop/CoinProgressCard';
import { ColorSwatchPicker } from '../../components/shop/ColorSwatchPicker';
import { PayAmount } from '../../components/shop/PayAmount';
import { PriceBreakdown } from '../../components/shop/PriceBreakdown';
import { ProductFeatureList } from '../../components/shop/ProductFeatureList';
import { ProductGallery } from '../../components/shop/ProductGallery';
import { type ProductInfoRow } from '../../components/shop/ProductInfoCard';
import { SPEC_ICONS } from '../../components/shop/productIcons';
import { ShopPageHeader } from '../../components/shop/ShopPageHeader';
import { RatingStars } from '../../components/shop/RatingStars';
import { SizePicker } from '../../components/shop/SizePicker';
import { SponsoredCarousel } from '../../components/shop/SponsoredAd';
import { useNotEnoughCoins } from '../../components/shop/useNotEnoughCoins';
import { useOpenShopLink } from '../../components/shop/useOpenShopLink';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Screen } from '../../components/ui/Screen';
import { useTabBarSpace } from '../../components/navigation/FloatingTabBar';
import { CoinAmount } from '../../components/wallet/CoinAmount';
import { useProductRelated } from '../../hooks/useProductPage';
import { checkoutApi, shopApi } from '../../services/api/endpoints';
import { useAddressesStore } from '../../stores/addressesStore';
import { useCoinBalance } from '../../stores/coinsStore';
import {
  usePaymentMode,
  useShopCategories,
  useShopDepartments,
  useShopItem,
  useShopStore,
} from '../../stores/shopStore';
import { trailOf } from '../../components/shop/categories';
import {
  fontWeight,
  spacing,
  useTheme,
  useThemedStyles,
  type ThemeShape,
} from '../../theme';
import { useIsWishlisted, useWishlistStore } from '../../stores/wishlistStore';
import type {
  ProductDelivery,
  ProductPageSection,
  ProductRelated,
  Quote,
  ShopItem,
} from '../../types/models';
import type {
  RootStackParamList,
  RootStackScreenProps,
} from '../../types/navigation';
import { itemCoinGoal, itemGoalStatus } from '../../utils/coinGoal';
import { withAlpha } from '../../utils/color';
import { formatCoins, formatMoney } from '../../utils/format';

const makeStyles = ({ spacing: space, colors }: ThemeShape) =>
  StyleSheet.create({
    content: { paddingBottom: space.xl, gap: space.xl },
    ribbon: {
      alignSelf: 'flex-start',
      paddingVertical: space.xs,
      paddingHorizontal: space.md,
      borderRadius: 999,
      backgroundColor: withAlpha(colors.brandAccent, 0.16),
    },
    brand: { color: colors.brandAccent },
    empty: { paddingVertical: space.xl },
    /** Bleeds through the screen's gutter so the rule runs edge to edge. */
    bar: {
      marginHorizontal: -space.base,
      paddingHorizontal: space.base,
      paddingTop: space.md,
      backgroundColor: colors.background,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.base,
    },
    payLabel: { fontWeight: fontWeight.semibold },
  });

/**
 * The till's figures for one of these, as the price breakdown takes them —
 * the "Price details" part and the sheet behind "You Pay" show the same.
 */
const breakdownOf = (quote: Quote) => ({
  currency: quote.currency,
  mrpTotal: quote.mrpTotal,
  discount: quote.discount,
  subtotal: quote.subtotal,
  shipping: quote.shipping,
  coinsApplied: quote.coinsApplied,
  coinsValue: quote.coinsValue,
  payable: quote.payable,
  coupon: quote.coupon,
  inCoins: quote.inCoins,
});

/** A description longer than this opens folded, with "Read more". */
const DESCRIPTION_FOLD = 180;

/** Headings for a part the server sent without one. */
const DEFAULT_TITLES: Record<string, string> = {
  delivery: 'Delivery details',
  details: 'Product highlights',
  priceDetails: 'Price details',
  similar: 'Similar products',
  reviews: 'Ratings & reviews',
  questions: 'Questions & answers',
  moreForYou: 'More products for you',
  recommended: 'Recommended for you',
  recentlyViewed: 'Recently viewed',
};

/**
 * One item in full, laid out the way a shop app lays a product out (RULES
 * R21): the photos first, full width, to swipe and open full screen; then
 * the name, the stars, the price with what is off it, and the colour and
 * size to choose. Under that come the parts the panel arranges — offer
 * banners, delivery details, the product's highlights, the price
 * breakdown, similar products, sponsored products, reviews, questions,
 * promotion banners, more products for you, recommended and recently
 * viewed — in its order, under its headings, each one left out when it has
 * nothing to show. The rest of what the catalogue says about the product —
 * specifications, warranty, the maker — is a tap away on "All details"
 * (D-130).
 *
 * The page reads the shelf's copy at once and asks the server for a fresh
 * one on arrival — stock changes by the hour, and a deep link lands here
 * with no copy at all. The price reads the way the shop takes payment: in
 * coins in a coins-only shop, in rupees in a money-only one, and in rupees
 * with the coins that may go towards it in a mixed one (RULES R11). "You
 * Pay" is the till's own quote for one of this item at the most coins
 * allowed, shipping included, so the figure here is the figure the
 * checkout opens with; the app never sums its own split. "Redeem Now"
 * takes exactly this line on — to the shipping page, then the till,
 * where the coins can still be changed — and leaves the basket as it was,
 * unless the wallet is short of what the order must take, which is said
 * here instead.
 */
export const ProductDetailScreen = () => {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // The tab bar lies over this screen, so its own bottom bar leaves room for
  // it rather than sitting under the glass.
  const tabBarSpace = useTabBarSpace();
  const bottomRoom = Math.max(tabBarSpace, insets.bottom, spacing.base);
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RootStackScreenProps<'ProductDetail'>['route']>();
  const { id } = route.params;
  // Layout, banners and the shelves under the item — and the open itself,
  // for "Recently viewed".
  const { related, sections } = useProductRelated(id);

  const cached = useShopItem(id);
  const upsertItem = useShopStore(s => s.upsertItem);
  const shopMode = usePaymentMode();
  const balance = useCoinBalance();
  const wholeCoins = Math.floor(balance);

  const [fetched, setFetched] = useState<ShopItem | null>(null);
  const [isLoading, setLoading] = useState(cached === null);
  const item = fetched ?? cached;
  // How *this* item is bought (RULES R11): its own mode, or the shop's
  // while the item itself has not arrived.
  const mode = item?.paymentMode ?? shopMode;

  // Where the item is filed in the shop's tree (D-127) — "Men › Clothing ›
  // T-shirts" — so a member can step back up to the rest of that shelf.
  const summaries = useShopCategories();
  const departments = useShopDepartments();
  const trail = useMemo(
    () =>
      item
        ? [
            ...trailOf(item.category, summaries, departments),
            ...(item.subcategory ? [item.subcategory] : []),
          ]
        : [],
    [item, summaries, departments],
  );
  const onOpenShelf = useCallback(() => {
    if (!item) return;
    navigation.navigate('ShopBrowse', {
      category: item.category,
      subcategory: item.subcategory ?? undefined,
    });
  }, [item, navigation]);

  const [color, setColor] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [sizeError, setSizeError] = useState<string | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [descriptionOpen, setDescriptionOpen] = useState(false);

  // Delivery details (D-130) for the member's default address — the one
  // "Change" swaps, so a new choice reads again here on the way back.
  const addresses = useAddressesStore(s => s.addresses);
  const addressesSynced = useAddressesStore(s => s.syncedAt !== null);
  const hydrateAddresses = useAddressesStore(s => s.hydrateFromServer);
  const addressId =
    addresses.find(entry => entry.isDefault)?.id ?? addresses[0]?.id ?? null;
  const showsDelivery = sections.some(section => section.id === 'delivery');
  const [delivery, setDelivery] = useState<ProductDelivery | null>(null);
  const [isDeliveryLoading, setDeliveryLoading] = useState(true);
  useEffect(() => {
    if (showsDelivery && !addressesSynced) hydrateAddresses();
  }, [addressesSynced, hydrateAddresses, showsDelivery]);
  useEffect(() => {
    if (!showsDelivery) return undefined;
    let cancelled = false;
    setDeliveryLoading(true);
    shopApi
      .delivery(id, addressId ?? undefined)
      .then(result => {
        if (!cancelled) setDelivery(result);
      })
      .catch(() => {
        if (!cancelled) setDelivery(null);
      })
      .finally(() => {
        if (!cancelled) setDeliveryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [addressId, id, showsDelivery]);
  const onChangeAddress = useCallback(
    () => navigation.navigate('Addresses', { select: true }),
    [navigation],
  );
  const onAddAddress = useCallback(
    () => navigation.navigate('AddressForm'),
    [navigation],
  );
  const onOpenAllDetails = useCallback(
    () => navigation.navigate('ProductAllDetails', { id }),
    [id, navigation],
  );

  // How close the wallet is to this item (RULES R20) — the same figure the
  // wishlist and Home draw, so a member who tapped through from a bar sees
  // that bar again here.
  const goal = item ? itemCoinGoal(item, balance) : null;
  const goalStatus = goal && item ? itemGoalStatus(goal, item.inStock) : null;
  const isSaved = useIsWishlisted(id);
  const toggleSaved = useWishlistStore(s => s.toggle);
  const toast = useToast();
  const onTrackGoal = useCallback(async () => {
    if (!item) return;
    try {
      await toggleSaved(item);
      toast.show({
        title: 'Saved to wishlist',
        message: 'Your progress towards it is on Home now.',
        tone: 'success',
        durationMs: 2200,
      });
    } catch (error) {
      toast.show({
        title: "Couldn't save it",
        message: (error as Error).message,
        tone: 'warning',
      });
    }
  }, [item, toast, toggleSaved]);

  // Fresh stock, and the whole item for a deep link.
  useEffect(() => {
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
  }, [id, upsertItem]);

  // The first colour is picked to begin with, as the swatches show it; a
  // colour no longer offered after a refresh falls back to the first again.
  const colorNames = item?.colors.map(c => c.name).join('|') ?? '';
  useEffect(() => {
    if (!item || item.colors.length === 0) {
      setColor(null);
      return;
    }
    setColor(current =>
      current && item.colors.some(c => c.name === current)
        ? current
        : item.colors[0].name,
    );
    // Keyed on the names so a refetch of the same item does not reset it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorNames]);

  // The till's figure for one unit. A sized item is quoted at its first
  // size until one is picked — the price is the same in every size, and
  // the server will not quote a sized line without one.
  const quoteSize =
    item && item.sizes.length > 0 ? size ?? item.sizes[0] : null;
  const ready = item !== null && (item.colors.length === 0 || color !== null);
  useEffect(() => {
    if (!item || !ready) return;
    let cancelled = false;
    checkoutApi
      .quote([{ itemId: item.id, quantity: 1, size: quoteSize, color }], 'max')
      .then(result => {
        if (!cancelled) setQuote(result);
      })
      .catch(() => {
        if (!cancelled) setQuote(null);
      });
    return () => {
      cancelled = true;
    };
    // The price and stock that matter are re-read with the item itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, item?.price, ready, quoteSize, color, wholeCoins]);

  const onPressBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigation.navigate('Main', { screen: 'Shop' });
  }, [navigation]);

  const onPressWallet = useCallback(
    () => navigation.navigate('Main', { screen: 'Wallet' }),
    [navigation],
  );

  const onChangeSize = useCallback((value: string) => {
    setSize(value);
    setSizeError(null);
  }, []);

  const onRedeem = useCallback(() => {
    if (!item) return;
    if (item.sizes.length > 0 && !size) {
      setSizeError('Pick a size first.');
      return;
    }
    navigation.navigate('ShippingAddress', {
      lines: [{ itemId: item.id, quantity: 1, size, color }],
    });
  }, [color, item, navigation, size]);

  // Another product from a shelf opens over this one, so Back returns here.
  const onOpenItem = useCallback(
    (next: ShopItem) => navigation.push('ProductDetail', { id: next.id }),
    [navigation],
  );
  const onPressRating = useCallback(() => {
    if (!item) return;
    if (item.rating.count > 0)
      navigation.navigate('Reviews', { itemId: item.id });
    else navigation.navigate('WriteReview', { itemId: item.id });
  }, [item, navigation]);

  // A banner's or an ad's link (RULES R21): a product, a shelf, a page on
  // the web, a screen — never this same product over itself.
  const onPressBanner = useOpenShopLink(id);

  const short = (quote?.coinsShort ?? 0) > 0;
  // The ⓘ beside "You Pay" opens the same breakdown as "Price details".
  const [isFareOpen, setFareOpen] = useState(false);
  const openFare = useCallback(() => setFareOpen(true), []);
  const closeFare = useCallback(() => setFareOpen(false), []);
  // The button stays tappable while the wallet is short, and says why. An
  // item not yet saved is offered a place in the wishlist, where its bar
  // shows on Home; one already saved points at the ways to earn.
  const notEnoughCoins = useNotEnoughCoins();
  const onShortTap = useCallback(() => {
    notEnoughCoins(
      quote?.coinsShort ?? 0,
      isSaved ? undefined : { label: 'Save it', onPress: onTrackGoal },
    );
  }, [isSaved, notEnoughCoins, onTrackGoal, quote?.coinsShort]);

  const facts = useMemo<ProductInfoRow[]>(() => {
    if (!item) return [];
    const rows = item.highlights.map(spec => ({
      icon: SPEC_ICONS[spec.icon],
      label: spec.label,
      value: spec.value,
    }));
    if (item.sizes.length > 0) {
      rows.push({
        icon: Ruler,
        label: 'Sizes Available',
        value: item.sizes.join(', '),
      });
    }
    return rows;
  }, [item]);

  // What delivery costs, from the till's own quote for one of these.
  const chargeLabel = !quote
    ? null
    : quote.inCoins
    ? quote.inCoins.shipping === 0
      ? 'Free delivery'
      : `${formatCoins(quote.inCoins.shipping)} coins delivery`
    : quote.shipping === 0
    ? 'Free delivery'
    : `${formatMoney(quote.shipping, quote.currency)} delivery`;

  const longDescription = (item?.description?.length ?? 0) > DESCRIPTION_FOLD;
  const details = (shown: ShopItem, title: string) => (
    <VStack gap="xl">
      {/* The highlights, and the way to everything else (D-130). */}
      <VStack gap="md">
        <AppText variant="h3">{title}</AppText>
        <Card radius="xl" padding="base">
          <VStack gap="md">
            {facts.map(fact => (
              <HStack key={fact.label} gap="sm" align="start">
                <Icon as={fact.icon} size="sm" color="textSecondary" />
                <VStack flex={1}>
                  <AppText variant="caption">{fact.label}</AppText>
                  <AppText variant="caption" color="textSecondary">
                    {fact.value}
                  </AppText>
                </VStack>
              </HStack>
            ))}
            {shown.description ? (
              <VStack gap="xxs">
                <AppText
                  variant="caption"
                  color="textSecondary"
                  numberOfLines={
                    longDescription && !descriptionOpen ? 4 : undefined
                  }
                >
                  {shown.description}
                </AppText>
                {longDescription ? (
                  <Pressable
                    onPress={() => setDescriptionOpen(open => !open)}
                    feedback="opacity"
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={
                      descriptionOpen
                        ? 'Show less of the description'
                        : 'Read the whole description'
                    }
                  >
                    <AppText variant="micro" color="primary">
                      {descriptionOpen ? 'Show less' : 'Read more'}
                    </AppText>
                  </Pressable>
                ) : null}
              </VStack>
            ) : null}
            {facts.length > 0 || shown.description ? <Divider /> : null}
            <Pressable
              onPress={onOpenAllDetails}
              feedback="opacity"
              accessibilityRole="button"
              accessibilityLabel="All details: specifications, warranty and manufacturer info"
            >
              <HStack align="center" gap="sm">
                <Icon as={ListChecks} size="md" color="primary" />
                <VStack flex={1}>
                  <AppText variant="bodyStrong">All details</AppText>
                  <AppText variant="micro" color="textSecondary">
                    Specifications, warranty, manufacturer info
                  </AppText>
                </VStack>
                <Icon as={ChevronRight} size="sm" color="textTertiary" />
              </HStack>
            </Pressable>
          </VStack>
        </Card>
      </VStack>

      {goal && goalStatus ? (
        <CoinProgressCard
          title="Your Coins"
          goal={goal}
          status={goalStatus}
          footer={
            isSaved ? (
              <HStack align="center" gap="xs">
                <Icon
                  as={Heart}
                  size="xs"
                  tint={colors.destructive}
                  fill={colors.destructive}
                />
                <AppText variant="micro" color="textSecondary">
                  In your wishlist — tracked on your Home screen
                </AppText>
              </HStack>
            ) : !goal.reached ? (
              <Pressable
                onPress={onTrackGoal}
                feedback="opacity"
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Save to wishlist and track your progress on Home"
              >
                <HStack align="center" gap="xs">
                  <Icon as={Heart} size="xs" tint={colors.brandAccent} />
                  <AppText variant="micro" style={styles.brand}>
                    Save it to track your progress on Home
                  </AppText>
                </HStack>
              </Pressable>
            ) : null
          }
        />
      ) : null}

      {shown.features.length > 0 ? (
        <VStack gap="md">
          <AppText variant="h3">Key Features</AppText>
          <ProductFeatureList features={shown.features} />
        </VStack>
      ) : null}
    </VStack>
  );

  /** One part of the page the panel laid out; null for one with nothing to show, or one this build does not draw. */
  const renderSection = (
    section: ProductPageSection,
    shown: ShopItem,
    more: ProductRelated | null,
  ): React.ReactNode => {
    const title = section.title ?? DEFAULT_TITLES[section.id] ?? '';
    switch (section.id) {
      case 'details':
        return details(shown, title);
      case 'delivery':
        return (
          <DeliveryDetailsCard
            title={title}
            delivery={delivery}
            isLoading={isDeliveryLoading}
            chargeLabel={chargeLabel}
            onChangeAddress={onChangeAddress}
            onAddAddress={onAddAddress}
          />
        );
      case 'priceDetails':
        // The till's own figures for one of these (D-130): list price,
        // what is off it, delivery, the total — nothing added up here.
        return quote ? (
          <VStack gap="md">
            <AppText variant="h3">{title}</AppText>
            <Card radius="xl" padding="base">
              <PriceBreakdown
                figures={breakdownOf(quote)}
                itemsLabel="Selling price"
                payableLabel={quote.inCoins ? 'Total' : 'To pay'}
                showSaving
              />
            </Card>
          </VStack>
        ) : null;
      case 'ads':
        return more && more.ads.length > 0 ? (
          <SponsoredCarousel
            ads={more.ads}
            label={more.adLabel}
            seconds={more.bannerSeconds}
            onPress={onPressBanner}
          />
        ) : null;
      case 'offers':
        return more ? (
          <BannerCarousel
            banners={more.offers}
            seconds={more.bannerSeconds}
            onPress={onPressBanner}
            label="Offers"
          />
        ) : null;
      case 'promotions':
        return more ? (
          <BannerCarousel
            banners={more.promotions}
            seconds={more.bannerSeconds}
            onPress={onPressBanner}
            label="Promotions"
          />
        ) : null;
      case 'similar':
      case 'moreForYou':
      case 'recommended':
      case 'recentlyViewed':
        return more ? (
          <ProductShelf
            title={title}
            items={more[section.id]}
            onPressItem={onOpenItem}
          />
        ) : null;
      case 'reviews':
        return (
          <ProductReviewsSection
            item={shown}
            title={title}
            shown={more?.reviewsShown ?? 2}
          />
        );
      case 'questions':
        return (
          <ProductQuestionsSection
            item={shown}
            title={title}
            shown={more?.questionsShown ?? 3}
          />
        );
      default:
        return null;
    }
  };

  return (
    <Screen edges={['top']}>
      <ShopPageHeader
        title="Product Details"
        subtitle="Redeem your favorite products"
        balance={balance}
        onPressBack={onPressBack}
        onPressBalance={onPressWallet}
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
              actionLabel={isLoading ? undefined : 'Back to the shop'}
              onAction={isLoading ? undefined : onPressBack}
            />
          </Card>
        ) : (
          <>
            <ProductGallery item={item} />

            <VStack gap="sm">
              {trail.length > 0 ? (
                // Where it lives — "Men › Clothing › T-shirts" — and a way
                // to the rest of that shelf (D-127).
                <Pressable
                  onPress={onOpenShelf}
                  feedback="opacity"
                  accessibilityRole="link"
                  accessibilityLabel={`More from ${trail.join(', ')}`}
                >
                  <HStack align="center" gap="xxs">
                    <AppText variant="micro" color="primary" numberOfLines={1}>
                      {trail.join(' › ')}
                    </AppText>
                    <Icon as={ChevronRight} size="xs" color="primary" />
                  </HStack>
                </Pressable>
              ) : null}
              <AppText variant="h2">{item.title}</AppText>
              <HStack align="center" gap="sm" wrap>
                <Pressable
                  onPress={onPressRating}
                  feedback="opacity"
                  hitSlop={6}
                  accessibilityRole="link"
                  accessibilityLabel={
                    item.rating.count > 0
                      ? `Rated ${item.rating.average.toFixed(1)} from ${
                          item.rating.count
                        } reviews. See reviews`
                      : 'No reviews yet. Write the first review'
                  }
                >
                  <HStack align="center" gap="xs">
                    {item.rating.count > 0 ? (
                      <RatingStars
                        value={item.rating.average}
                        count={item.rating.count}
                        size="sm"
                      />
                    ) : (
                      <AppText variant="micro" color="primary">
                        No reviews yet · Write one
                      </AppText>
                    )}
                  </HStack>
                </Pressable>
                {item.ribbon ? (
                  <HStack align="center" gap="xs" style={styles.ribbon}>
                    <Icon as={Star} size="xs" tint={colors.brandAccent} />
                    <AppText variant="micro" style={styles.brand}>
                      {item.ribbon}
                    </AppText>
                  </HStack>
                ) : null}
              </HStack>

              <ProductPriceBlock item={item} mode={mode} />
            </VStack>

            {item.colors.length > 0 ? (
              <VStack gap="md">
                <HStack align="center" justify="between">
                  <AppText variant="h3">Select Color</AppText>
                  {color ? (
                    <AppText variant="micro" color="textTertiary">
                      {color}
                    </AppText>
                  ) : null}
                </HStack>
                <ColorSwatchPicker
                  colors={item.colors}
                  value={color}
                  onChange={setColor}
                />
              </VStack>
            ) : null}

            {item.sizes.length > 0 ? (
              <VStack gap="md">
                <HStack align="center" justify="between">
                  <AppText variant="h3">Select Size</AppText>
                  {size ? (
                    <AppText variant="micro" color="textTertiary">
                      {size}
                    </AppText>
                  ) : null}
                </HStack>
                <SizePicker
                  sizes={item.sizes}
                  value={size}
                  onChange={onChangeSize}
                  error={sizeError}
                  showLabel={false}
                />
              </VStack>
            ) : null}

            {sections.map(section => (
              <React.Fragment key={section.id}>
                {renderSection(section, item, related)}
              </React.Fragment>
            ))}
          </>
        )}
      </ScrollView>

      {item ? (
        <View style={[styles.bar, { paddingBottom: bottomRoom }]}>
          <VStack flex={1} gap="xxs">
            {quote ? (
              <Pressable
                onPress={openFare}
                feedback="opacity"
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="You Pay. See the price breakup"
              >
                <HStack align="center" gap="xxs">
                  <AppText
                    variant="caption"
                    color="textSecondary"
                    style={styles.payLabel}
                  >
                    You Pay
                  </AppText>
                  <Icon as={Info} size="xs" tint={colors.textSecondary} />
                </HStack>
              </Pressable>
            ) : (
              <AppText
                variant="caption"
                color="textSecondary"
                style={styles.payLabel}
              >
                You Pay
              </AppText>
            )}
            {quote ? (
              <PayAmount quote={quote} size="md" />
            ) : mode === 'coins' ? (
              <CoinAmount
                amount={item.coinPrice}
                size="md"
                tint={colors.brandAccent}
                withUnit
              />
            ) : (
              <AppText variant="h3" style={styles.brand}>
                {formatMoney(item.price, item.currency)}
              </AppText>
            )}
            {quote && quote.coinsShort > 0 ? (
              <AppText variant="micro" color="warning">
                {`You need ${formatCoins(quote.coinsShort)} more coins`}
              </AppText>
            ) : quote && quote.shipping > 0 ? (
              <AppText variant="micro" color="textTertiary">
                {quote.inCoins
                  ? `incl. ${formatCoins(
                      quote.inCoins.shipping,
                    )} coins delivery`
                  : `incl. ${formatMoney(
                      quote.shipping,
                      quote.currency,
                    )} delivery`}
              </AppText>
            ) : null}
          </VStack>

          <VStack flex={1} gap="xs">
            <Button
              label={
                !item.inStock
                  ? 'Sold out'
                  : short
                  ? 'Not enough coins'
                  : 'Redeem Now'
              }
              variant="brand"
              fullWidth
              disabled={!item.inStock}
              unavailable={item.inStock && short}
              icon={
                item.inStock && short ? (
                  <Icon as={Lock} size="sm" tint={colors.textSecondary} />
                ) : undefined
              }
              accessibilityHint={
                item.inStock && short && quote
                  ? `You need ${formatCoins(quote.coinsShort)} more coins`
                  : undefined
              }
              onPress={short ? onShortTap : onRedeem}
            />
            <HStack align="center" justify="center" gap="xxs">
              <Icon as={CircleCheck} size="xs" color="success" />
              <AppText variant="micro" color="success">
                {mode === 'money'
                  ? '100% Secure Checkout'
                  : '100% Secure Redemption'}
              </AppText>
            </HStack>
          </VStack>
        </View>
      ) : null}

      <BottomSheet
        visible={isFareOpen && quote !== null}
        onClose={closeFare}
        title={DEFAULT_TITLES.priceDetails}
      >
        {quote ? (
          <VStack pb="base">
            <PriceBreakdown
              figures={breakdownOf(quote)}
              itemsLabel="Selling price"
              payableLabel={quote.inCoins ? 'Total' : 'To pay'}
              showSaving
            />
          </VStack>
        ) : null}
      </BottomSheet>
    </Screen>
  );
};
