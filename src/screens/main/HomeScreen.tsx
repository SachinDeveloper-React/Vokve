import React, { useCallback, useMemo, useState } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { HomeHeader } from '../../components/home/HomeHeader';
import { QuickActionsRow } from '../../components/home/QuickActionsRow';
import { ActivityMetricsRow } from '../../components/fitness/ActivityMetricsRow';
import { HydrationCard } from '../../components/fitness/HydrationCard';
import { WaterGuardSheet } from '../../components/hydration/WaterGuardSheet';
import { StepGoalCard } from '../../components/fitness/StepGoalCard';
import { WeeklyStepsChart } from '../../components/fitness/WeeklyStepsChart';
import { StepTrackingPromptCard } from '../../components/steps/StepTrackingPromptCard';
import { ClosedAppStepsNote } from '../../components/steps/ClosedAppStepsNote';
import { VStack } from '../../components/layout/Stack';
import { CampaignBanner } from '../../components/campaign/CampaignBanner';
import { ReferralPromoCard } from '../../components/referral/ReferralPromoCard';
import { WishlistGoalsCard } from '../../components/shop/WishlistGoalsCard';
import {
  HomeChallengesSection,
  HomeFoodsSection,
  HomeLeaderboardSection,
  HomeProductsSection,
} from '../../components/home/HomeSections';
import { Screen } from '../../components/ui/Screen';
import {
  useHomeLayout,
  useReferralCard,
  useTip,
  type DrawableHomeSection,
} from '../../hooks/useContent';
import { useLogWater } from '../../hooks/useLogWater';
import { useRefreshOnFocus } from '../../hooks/useRefreshOnFocus';
import { track } from '../../services/analytics';
import { syncStepsNow } from '../../services/steps';
import { useMealDraftStore } from '../../stores/mealDraftStore';
import {
  DEFAULT_APP_HOME_LAYOUT,
  type FoodSuggestion,
} from '../../types/models';
import { useTheme, useThemedStyles, type ThemeShape } from '../../theme';
import { useCurrentUser } from '../../stores/authStore';
import { useCoinBalance, useCoinsStore } from '../../stores/coinsStore';
import { useWishlistItems, useWishlistStore } from '../../stores/wishlistStore';
import { useHasUnreadNotifications } from '../../stores/notificationsStore';
import { useCurrentStreak, useStreakStore } from '../../stores/streakStore';
import {
  useDailyStepGoal,
  useDailyWaterGoalMl,
} from '../../stores/settingsStore';
import {
  useHydrationStore,
  useTodayHydration,
} from '../../stores/hydrationStore';
import {
  useBackgroundAskNeeded,
  useRecoveredToday,
  useServerWeek,
  useStepPrompt,
  useTodaySteps,
  verifiedStepsOf,
} from '../../stores/stepsStore';
import { addDays, formatWeekdayShort, todayIso } from '../../utils/date';
import { MotivationCard } from '../../components';

/**
 * The saved items and the balance behind the "Saving For" bars — only for
 * a member who has saved something, so Home costs nobody else a request.
 * Coins move on the server (a challenge paid, an order refunded) without
 * the app seeing it, and a bar that lags the wallet is the one thing this
 * card cannot afford.
 */
const refreshSavingFor = () => {
  const wishlist = useWishlistStore.getState();
  // Free with nothing saved — it only clears items left over from before.
  wishlist.refreshItemsIfStale();
  if (wishlist.ids.length > 0) {
    useCoinsStore.getState().refreshIfStale();
  }
};

/** The heading over a titled block: the server's, else the one it ships. */
const titleOf = (section: DrawableHomeSection): string =>
  section.title ??
  DEFAULT_APP_HOME_LAYOUT.sections.find(entry => entry.id === section.id)
    ?.title ??
  '';

const makeStyles = ({ spacing }: ThemeShape) =>
  StyleSheet.create({
    content: { paddingBottom: spacing.xxxl, gap: spacing.md },
  });

/**
 * Fewer steps than this handed over in one go are not worth a line: a
 * restart after a reboot or a low-memory kill hands over a few.
 */
const CLOSED_STEPS_NOTE_MIN = 20;

export const HomeScreen = () => {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const navigation = useNavigation();

  /**
   * The invite card for this screen, as the server wrote it — null where the
   * operator has not put one here, and then nothing is drawn.
   */
  const referralCard = useReferralCard('home');
  const onOpenReferral = useCallback(
    () => navigation.navigate('Referral'),
    [navigation],
  );
  const user = useCurrentUser();
  const currentStreak = useCurrentStreak();
  const hasUnreadNotifications = useHasUnreadNotifications();
  const stepGoal = useDailyStepGoal();
  const waterGoalMl = useDailyWaterGoalMl();
  const consumedMl = useTodayHydration();
  // The same guard the water screen uses (RULES Y1b). Not the store's raw
  // `add`: the dashboard is the other place a drink is logged from, and a
  // check that lived on the water screen would be one this card walked past.
  const water = useLogWater();
  const today = useTodaySteps();
  const serverWeek = useServerWeek();
  const stepPrompt = useStepPrompt();
  // The steps today's count leaves out because the phone had Vokve closed
  // (D-133), and whether there is still something to allow so it stops.
  const recoveredToday = useRecoveredToday();
  const backgroundAskNeeded = useBackgroundAskNeeded();
  const [refreshing, setRefreshing] = useState(false);
  // Bumped by a pull: the blocks that read for themselves read again.
  const [refreshKey, setRefreshKey] = useState(0);
  // Which blocks, in what order, under which headings — the operator's
  // (RULES P23).
  const layout = useHomeLayout();
  const todayDate = todayIso();

  const motivation = useTip('motivation');
  // What the member is saving for, against the coins they hold (RULES R20).
  const savedItems = useWishlistItems();
  const balance = useCoinBalance();

  useRefreshOnFocus(
    useStreakStore.getState().refreshIfStale,
    useHydrationStore.getState().refreshIfStale,
    refreshSavingFor,
  );

  // Every figure on the step cards is the server's, and only the part of it
  // the server verified (see `verifiedActivityOf`) — the chart cannot hold a
  // day's whole count while the card above it shows the verified part. The
  // last seven days, today last; a day the server has not answered for yet
  // reads as zero.
  const week = useMemo(() => {
    const byDate = new Map(
      serverWeek.map(day => [day.date, verifiedStepsOf(day)]),
    );
    const end = todayIso();
    return Array.from({ length: 7 }, (_, index) => {
      const date = addDays(end, index - 6);
      return {
        day: formatWeekdayShort(date),
        steps: byDate.get(date) ?? 0,
        date,
      };
    });
  }, [serverWeek]);

  // Pulling down sends what this phone has counted and reads the server's
  // answer back, the streak with it.
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setRefreshKey(key => key + 1);
    try {
      await Promise.all([
        syncStepsNow(),
        useStreakStore.getState().hydrateFromServer(),
        useHydrationStore.getState().hydrateFromServer(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, []);

  const onOpenAccount = useCallback(
    () => navigation.navigate('Main', { screen: 'Account' }),
    [navigation],
  );

  // A root route rather than one of the tab's: the bell is in every header, and
  // a notification centre parked inside a tab would leave that tab showing it
  // the next time the user tapped the tab itself.
  const onOpenNotifications = useCallback(
    () => navigation.navigate('Notifications'),
    [navigation],
  );

  const onOpenNutrition = useCallback(
    () => navigation.navigate('Nutrition'),
    [navigation],
  );

  const onOpenHealth = useCallback(
    () => navigation.navigate('HealthCheckup'),
    [navigation],
  );

  const onOpenAnalytics = useCallback(
    () => navigation.navigate('Analytics'),
    [navigation],
  );

  /** A day pressed in the 7-day chart: Analysis, opened on that day. */
  const onOpenAnalyticsDay = useCallback(
    (date: string) => navigation.navigate('Analytics', { date }),
    [navigation],
  );

  const onOpenHydration = useCallback(
    () => navigation.navigate('Hydration'),
    [navigation],
  );

  const onOpenChallenges = useCallback(
    () => navigation.navigate('Challenges'),
    [navigation],
  );

  const onOpenStreak = useCallback(
    () => navigation.navigate('Streak'),
    [navigation],
  );

  const onOpenStepTracking = useCallback(
    () => navigation.navigate('StepTracking'),
    [navigation],
  );

  const onEditGoal = useCallback(
    () => navigation.navigate('StepGoal'),
    [navigation],
  );

  const onFixBackground = useCallback(
    () => navigation.navigate('BackgroundPermission'),
    [navigation],
  );

  const onOpenProduct = useCallback(
    (id: string) => navigation.navigate('ProductDetail', { id }),
    [navigation],
  );

  const onOpenWishlist = useCallback(
    () => navigation.navigate('Wishlist'),
    [navigation],
  );

  /** A product off the recommended shelf — counted, so the panel can see the shelf work. */
  const onOpenPick = useCallback(
    (id: string) => {
      track('home_pick_opened', { section: 'products', id });
      navigation.navigate('ProductDetail', { id });
    },
    [navigation],
  );

  const onOpenShop = useCallback(
    () => navigation.navigate('Main', { screen: 'Shop' }),
    [navigation],
  );

  /**
   * A suggested food: carried to Add Meal to be finished there, as the
   * Nutrition screen's own list does — a meal is a slot and a portion, and
   * neither is a thing a card on Home knows.
   */
  const onPickFood = useCallback(
    (suggestion: FoodSuggestion) => {
      track('home_pick_opened', { section: 'foods', id: suggestion.food.id });
      useMealDraftStore.getState().add(suggestion.food);
      navigation.navigate('AddMeal', { date: todayDate });
    },
    [navigation, todayDate],
  );

  const onOpenChallenge = useCallback(
    (id: string) => navigation.navigate('ChallengeDetail', { id, date: todayDate }),
    [navigation, todayDate],
  );

  const onOpenLeaderboard = useCallback(
    () => navigation.navigate('LeaderboardBoard'),
    [navigation],
  );

  /** One block of the operator's layout, drawn. */
  const renderSection = (section: DrawableHomeSection) => {
    const title = titleOf(section);
    switch (section.id) {
      case 'stepGoal':
        return recoveredToday >= CLOSED_STEPS_NOTE_MIN ? (
          <VStack gap="sm">
            <StepGoalCard
              steps={today.shown}
              goal={stepGoal}
              onEditGoal={onEditGoal}
            />
            <ClosedAppStepsNote
              steps={recoveredToday}
              onFix={
                Platform.OS === 'android' && backgroundAskNeeded
                  ? onFixBackground
                  : undefined
              }
            />
          </VStack>
        ) : (
          <StepGoalCard
            steps={today.shown}
            goal={stepGoal}
            onEditGoal={onEditGoal}
          />
        );
      case 'activity':
        return (
          <ActivityMetricsRow
            distanceKm={today.distanceKm}
            activeMinutes={today.activeMinutes}
            caloriesBurned={today.caloriesBurned}
            onPressAnalysis={onOpenAnalytics}
          />
        );
      case 'savingFor':
        // Steps make coins, and this is what the coins are for: the bar
        // that moved since the last walk. Nothing is drawn until something
        // saved takes coins.
        return (
          <WishlistGoalsCard
            items={savedItems}
            balance={balance}
            onPressItem={onOpenProduct}
            onPressViewAll={onOpenWishlist}
          />
        );
      case 'weeklySteps':
        return (
          <WeeklyStepsChart
            data={week}
            goal={stepGoal}
            onPressDay={onOpenAnalyticsDay}
          />
        );
      case 'quickActions':
        return (
          <QuickActionsRow
            streakDays={currentStreak}
            onPressChallenges={onOpenChallenges}
            onPressNutrition={onOpenNutrition}
            onPressHealth={onOpenHealth}
            onPressStreaks={onOpenStreak}
          />
        );
      case 'challenges':
        return (
          <HomeChallengesSection
            title={title}
            refreshKey={refreshKey}
            date={todayDate}
            onPressChallenge={onOpenChallenge}
            onPressViewAll={onOpenChallenges}
          />
        );
      case 'foods':
        return (
          <HomeFoodsSection
            title={title}
            refreshKey={refreshKey}
            date={todayDate}
            onPressFood={onPickFood}
            onPressViewAll={onOpenNutrition}
          />
        );
      case 'hydration':
        return (
          <HydrationCard
            consumedMl={consumedMl}
            goalMl={waterGoalMl}
            onAdd={water.logWater}
            onPressDetails={onOpenHydration}
          />
        );
      case 'products':
        return (
          <HomeProductsSection
            title={title}
            refreshKey={refreshKey}
            onPressItem={onOpenPick}
            onPressViewAll={onOpenShop}
          />
        );
      case 'leaderboard':
        return (
          <HomeLeaderboardSection
            title={title}
            refreshKey={refreshKey}
            onPress={onOpenLeaderboard}
          />
        );
      case 'motivation':
        return motivation ? <MotivationCard quote={motivation.text} /> : null;
    }
  };

  // The invite card's "middle" anchor: halfway down whatever the operator
  // laid out, which on the shipped list is under the 7-day chart.
  const middleAt = Math.max(0, Math.ceil(layout.length / 2) - 1);

  return (
    <Screen edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <HomeHeader
          name={user?.name}
          avatarUri={user?.avatarUrl}
          hasUnreadNotifications={hasUnreadNotifications}
          onPressNotifications={onOpenNotifications}
          onPressAvatar={onOpenAccount}
        />

        {stepPrompt ? (
          <StepTrackingPromptCard
            variant={stepPrompt}
            onPress={onOpenStepTracking}
          />
        ) : null}

        {/* The operator's campaign for this member, when there is one (RULES M13). */}
        <CampaignBanner placement="home" />

        <ReferralPromoCard
          card={referralCard}
          at="top"
          onPress={onOpenReferral}
        />

        {layout.map((section, index) => (
          <React.Fragment key={section.id}>
            {renderSection(section)}
            {index === middleAt ? (
              <ReferralPromoCard
                card={referralCard}
                at="middle"
                onPress={onOpenReferral}
              />
            ) : null}
          </React.Fragment>
        ))}
        {layout.length === 0 ? (
          <ReferralPromoCard
            card={referralCard}
            at="middle"
            onPress={onOpenReferral}
          />
        ) : null}

        <ReferralPromoCard card={referralCard} onPress={onOpenReferral} />
      </ScrollView>

      <WaterGuardSheet guard={water} />
    </Screen>
  );
};
