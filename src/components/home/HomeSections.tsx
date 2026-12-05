import React, { memo, useMemo } from 'react';
import { useAfterTransition } from '../../hooks/useAfterTransition';
import { useServerRead } from '../../hooks/useServerRead';
import {
  challengeApi,
  leaderboardApi,
  nutritionApi,
  shopApi,
} from '../../services/api/endpoints';
import { useCoinBalance } from '../../stores/coinsStore';
import { useNutritionStore } from '../../stores/nutritionStore';
import type { Challenge, FoodSuggestion } from '../../types/models';
import { ActiveChallengesCard } from '../challenges/ActiveChallengesCard';
import { Pressable } from '../form/Pressable';
import { VStack } from '../layout/Stack';
import { MyPlaceCard } from '../leaderboard/MyPlaceCard';
import { ShopSectionHeader } from '../shop/ShopSectionHeader';
import { FoodPickCard } from './FoodPickCard';
import { HomeShelf } from './HomeShelf';
import { ProductPickCard } from './ProductPickCard';

/**
 * Home's blocks that are a server read of their own (RULES P23): the two
 * recommendation shelves, the running challenges and the member's place on
 * the board.
 *
 * Each block reads for itself, so a block the operator has switched off
 * costs no request — the screen never mounts it. Each read waits for the
 * screen's first frame (`useAfterTransition`), because Home is the screen
 * the app opens on and none of these is what the member opened it for. And
 * each is keyed exactly as the screen it comes from keys it — the shop's
 * picks, the nutrition day's suggestions, the challenge board, the board's
 * top five — so Home and that screen share one cached answer.
 *
 * A block with nothing to show draws nothing. Unlike the Nutrition screen,
 * where "the day is done" is worth saying, Home has no room for a shelf
 * explaining why it is empty.
 */

interface Common {
  /** The server's heading (RULES P23). */
  title: string;
  /** Bumped by a pull on Home: read again, keeping what is on screen meanwhile. */
  refreshKey: number;
}

/** How many of the board's places the leaderboard card under the prizes asks for — shared with it. */
const BOARD_PLACES = 5;

/** The most running challenges Home shows; "View All" is the board. */
const CHALLENGES_ON_HOME = 2;

// ─── Recommended products (RULES R19) ────────────────────────────────────────

export const HomeProductsSection = memo(
  ({
    title,
    refreshKey,
    onPressItem,
    onPressViewAll,
  }: Common & {
    onPressItem: (itemId: string) => void;
    onPressViewAll: () => void;
  }) => {
    const ready = useAfterTransition();
    const balance = useCoinBalance();
    // The shop tab's own key: affordability is half of the order, so the
    // shelf is asked again when the balance moves.
    const picks = useServerRead(
      ready ? `shop:suggestions:${Math.floor(balance)}` : null,
      () => shopApi.suggestions(),
      refreshKey,
    );
    const items = picks.data?.data ?? [];
    if (items.length === 0) return null;

    return (
      <HomeShelf title={title} onPressViewAll={onPressViewAll}>
        {items.map(suggestion => (
          <ProductPickCard
            key={suggestion.itemId}
            suggestion={suggestion}
            onPress={onPressItem}
          />
        ))}
      </HomeShelf>
    );
  },
);

HomeProductsSection.displayName = 'HomeProductsSection';

// ─── Recommended food (RULES N12) ────────────────────────────────────────────

export const HomeFoodsSection = memo(
  ({
    title,
    refreshKey,
    date,
    onPressFood,
    onPressViewAll,
  }: Common & {
    /** The member's today — the day the suggestions are measured against. */
    date: string;
    onPressFood: (suggestion: FoodSuggestion) => void;
    onPressViewAll: () => void;
  }) => {
    const ready = useAfterTransition();
    // A meal logged anywhere changes the gap, so the shelf follows the
    // diary as the Nutrition screen's does.
    const confirmedAt = useNutritionStore(s => s.confirmedAt);
    const suggestions = useServerRead(
      ready ? `nutrition:suggestions:${date}` : null,
      () => nutritionApi.suggestions(date),
      `${confirmedAt ?? ''}:${refreshKey}`,
    );
    const rows = suggestions.data?.data ?? [];
    if (rows.length === 0) return null;

    return (
      <HomeShelf
        title={title}
        // The server answers one gap at a time, so its reason is one line
        // over the shelf rather than a copy on every card.
        subtitle={rows[0]?.reason ?? null}
        onPressViewAll={onPressViewAll}
      >
        {rows.map(suggestion => (
          <FoodPickCard
            key={suggestion.food.id}
            suggestion={suggestion}
            onPress={onPressFood}
          />
        ))}
      </HomeShelf>
    );
  },
);

HomeFoodsSection.displayName = 'HomeFoodsSection';

// ─── Your challenges ─────────────────────────────────────────────────────────

/**
 * Still to finish first — those are the bars a walk today can move — then
 * the ones already done this period, nearest to its end first.
 */
const byWhatIsLeft = (a: Challenge, b: Challenge) => {
  const done = Number(a.completedAt !== null) - Number(b.completedAt !== null);
  if (done !== 0) return done;
  return (a.endsOn ?? '').localeCompare(b.endsOn ?? '');
};

export const HomeChallengesSection = memo(
  ({
    title,
    refreshKey,
    date,
    onPressChallenge,
    onPressViewAll,
  }: Common & {
    date: string;
    onPressChallenge: (id: string) => void;
    onPressViewAll: () => void;
  }) => {
    const ready = useAfterTransition();
    const board = useServerRead(
      ready ? `challenges:${date}` : null,
      () => challengeApi.board(date),
      refreshKey,
    );
    const running = useMemo(
      () =>
        (board.data ?? [])
          .filter(challenge => challenge.startsAt === null)
          .sort(byWhatIsLeft),
      [board.data],
    );
    if (running.length === 0) return null;

    return (
      <ActiveChallengesCard
        title={title}
        challenges={running}
        max={CHALLENGES_ON_HOME}
        onPressChallenge={onPressChallenge}
        onPressViewAll={onPressViewAll}
      />
    );
  },
);

HomeChallengesSection.displayName = 'HomeChallengesSection';

// ─── This week's leaderboard ─────────────────────────────────────────────────

export const HomeLeaderboardSection = memo(
  ({
    title,
    refreshKey,
    onPress,
  }: Common & {
    onPress: () => void;
  }) => {
    const ready = useAfterTransition();
    const board = useServerRead(
      ready ? `leaderboard:board:${BOARD_PLACES}` : null,
      () => leaderboardApi.board({ limit: BOARD_PLACES }),
      refreshKey,
    );
    if (!board.data) return null;
    const { me, ranked } = board.data;

    return (
      <VStack gap="md">
        <ShopSectionHeader title={title} onPressViewAll={onPress} />
        <Pressable
          onPress={onPress}
          feedback="scale"
          accessibilityRole="button"
          accessibilityLabel={
            me
              ? `Your place this week: ${me.rank} of ${ranked}. Open the leaderboard`
              : 'Not on the board yet this week. Open the leaderboard'
          }
        >
          <MyPlaceCard me={me} ranked={ranked} />
        </Pressable>
      </VStack>
    );
  },
);

HomeLeaderboardSection.displayName = 'HomeLeaderboardSection';
