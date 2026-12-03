import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { HomeHeader } from '../../components/home/HomeHeader';
import { QuickActionsRow } from '../../components/home/QuickActionsRow';
import { ActivityMetricsRow } from '../../components/fitness/ActivityMetricsRow';
import { HydrationCard } from '../../components/fitness/HydrationCard';
import { WaterGuardSheet } from '../../components/hydration/WaterGuardSheet';
import { StepGoalCard } from '../../components/fitness/StepGoalCard';
import { WeeklyStepsChart } from '../../components/fitness/WeeklyStepsChart';
import { StepTrackingPromptCard } from '../../components/steps/StepTrackingPromptCard';
import { CampaignBanner } from '../../components/campaign/CampaignBanner';
import { ReferralPromoCard } from '../../components/referral/ReferralPromoCard';
import { WishlistGoalsCard } from '../../components/shop/WishlistGoalsCard';
import { Screen } from '../../components/ui/Screen';
import { useReferralCard, useTip } from '../../hooks/useContent';
import { useLogWater } from '../../hooks/useLogWater';
import { useRefreshOnFocus } from '../../hooks/useRefreshOnFocus';
import { syncStepsNow } from '../../services/steps';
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

const makeStyles = ({ spacing }: ThemeShape) =>
  StyleSheet.create({
    content: { paddingBottom: spacing.xxxl, gap: spacing.md },
  });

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
  const [refreshing, setRefreshing] = useState(false);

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

  const onOpenProduct = useCallback(
    (id: string) => navigation.navigate('ProductDetail', { id }),
    [navigation],
  );

  const onOpenWishlist = useCallback(
    () => navigation.navigate('Wishlist'),
    [navigation],
  );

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

        <StepGoalCard
          steps={today.shown}
          goal={stepGoal}
          onEditGoal={onEditGoal}
        />

        <ActivityMetricsRow
          distanceKm={today.distanceKm}
          activeMinutes={today.activeMinutes}
          caloriesBurned={today.caloriesBurned}
          onPressAnalysis={onOpenAnalytics}
        />

        {/* Steps make coins, and this is what the coins are for: the
            bar that moved since the last walk. Nothing is drawn until
            something saved takes coins. */}
        <WishlistGoalsCard
          items={savedItems}
          balance={balance}
          onPressItem={onOpenProduct}
          onPressViewAll={onOpenWishlist}
        />

        <WeeklyStepsChart
          data={week}
          goal={stepGoal}
          onPressDay={onOpenAnalyticsDay}
        />

        <ReferralPromoCard
          card={referralCard}
          at="middle"
          onPress={onOpenReferral}
        />

        <QuickActionsRow
          streakDays={currentStreak}
          onPressChallenges={onOpenChallenges}
          onPressNutrition={onOpenNutrition}
          onPressHealth={onOpenHealth}
          onPressStreaks={onOpenStreak}
        />

        <HydrationCard
          consumedMl={consumedMl}
          goalMl={waterGoalMl}
          onAdd={water.logWater}
          onPressDetails={onOpenHydration}
        />

        {motivation ? <MotivationCard quote={motivation.text} /> : null}
        <ReferralPromoCard card={referralCard} onPress={onOpenReferral} />
      </ScrollView>

      <WaterGuardSheet guard={water} />
    </Screen>
  );
};
