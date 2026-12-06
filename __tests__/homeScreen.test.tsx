/**
 * Home is where the rest of the app is reached from, so what is checked here
 * is the wiring: that the shortcut row and the bell lead to the screens they
 * name rather than to a tab that happens to contain something similar.
 *
 * @format
 */

import React from 'react';
import { ToastProvider } from '../src/components/feedback';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Platform, Text as RNText } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { mockSnapshot } from 'react-native-step-tracker-pro/jest';
import { HomeScreen } from '../src/screens/main/HomeScreen';
import { useHydrationStore } from '../src/stores/hydrationStore';
import { useStepsStore } from '../src/stores/stepsStore';
import { useStreakStore } from '../src/stores/streakStore';
import { ThemeProvider } from '../src/theme';
import { textOf } from './helpers/text';
import { waterDay } from './helpers/hydration';
import { addDays, formatWeekdayShort, todayIso } from '../src/utils/date';
import { useMealDraftStore } from '../src/stores/mealDraftStore';
import { clearServerReads } from '../src/hooks/useServerRead';

const mockNavigate = jest.fn();

// Only `useNavigation` is replaced: the theme layer imports `DefaultTheme`
// from this same module, and a blanket mock takes that down with it.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

// The day's motivation line is the server's; these tests are about the
// wiring, so it is left on its way rather than fetched for real.
//
// The blocks that read for themselves — the layout, the two recommendation
// shelves, the challenges and the board — are left on their way too unless
// a test answers them: a block that has not heard back draws nothing, and
// Home draws the shipped layout until the server says otherwise.
jest.mock('../src/services/api/endpoints', () => {
  const actual = jest.requireActual('../src/services/api/endpoints');
  const pending = () => jest.fn(() => new Promise(() => {}));
  return {
    ...actual,
    contentApi: {
      tip: pending(),
      referralCards: pending(),
      // No campaign for this member: a banner draws nothing (RULES M13).
      campaignBanners: pending(),
      campaignBannerAction: jest.fn(async () => ({ ok: true })),
      homeLayout: pending(),
    },
    shopApi: { ...actual.shopApi, suggestions: pending() },
    nutritionApi: { ...actual.nutritionApi, suggestions: pending() },
    challengeApi: { ...actual.challengeApi, board: pending() },
    leaderboardApi: { ...actual.leaderboardApi, board: pending() },
  };
});

const { contentApi, shopApi, nutritionApi, challengeApi, leaderboardApi } =
  jest.requireMock('../src/services/api/endpoints') as {
    contentApi: {
      tip: jest.Mock;
      referralCards: jest.Mock;
      homeLayout: jest.Mock;
    };
    shopApi: { suggestions: jest.Mock };
    nutritionApi: { suggestions: jest.Mock };
    challengeApi: { board: jest.Mock };
    leaderboardApi: { board: jest.Mock };
  };

const metrics = {
  frame: { x: 0, y: 0, width: 400, height: 800 },
  insets: { top: 20, left: 0, right: 0, bottom: 0 },
};

let mounted: ReactTestRenderer.ReactTestRenderer | null = null;

const INITIAL_STEPS = useStepsStore.getState();

beforeEach(() => {
  mockNavigate.mockClear();
  useStepsStore.setState(INITIAL_STEPS, true);
  useStreakStore.getState().reset();
  useMealDraftStore.getState().clear();
  clearServerReads();
});

const labelsOf = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root
    .findAll(n => typeof n.props?.accessibilityLabel === 'string')
    .map(n => n.props.accessibilityLabel as string);

afterEach(async () => {
  const tree = mounted;
  mounted = null;
  if (tree) {
    await ReactTestRenderer.act(() => {
      tree.unmount();
    });
  }
});

const render = async () => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <ToastProvider>
            <HomeScreen />
          </ToastProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
  });
  mounted = tree;
  return tree;
};

const pressableFor = (
  tree: ReactTestRenderer.ReactTestRenderer,
  prefix: string,
) => {
  const node = tree.root
    .findAll(
      n =>
        typeof n.props?.accessibilityLabel === 'string' &&
        (n.props.accessibilityLabel as string).startsWith(prefix),
    )
    .find(n => typeof n.props.onPress === 'function');

  if (!node) throw new Error(`No pressable labelled "${prefix}…"`);
  return node;
};

const press = (tree: ReactTestRenderer.ReactTestRenderer, prefix: string) => {
  const node = pressableFor(tree, prefix);
  ReactTestRenderer.act(() => node.props.onPress());
};

/**
 * The chevron's own box inside a shortcut tile. Host nodes only: `<View>` is
 * a composite over a host `View`, so an unfiltered search counts it twice.
 */
const chevronMarkOf = (
  tree: ReactTestRenderer.ReactTestRenderer,
  prefix: string,
) =>
  pressableFor(tree, prefix).findAll(
    n => typeof n.type === 'string' && n.props?.pointerEvents === 'none',
  );

const flatten = (style: unknown): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  const visit = (s: unknown) => {
    if (Array.isArray(s)) return s.forEach(visit);
    if (s && typeof s === 'object') Object.assign(out, s);
  };
  visit(style);
  return out;
};

/** The four tiles of the shortcut row, by the prefix each is labelled with. */
const SHORTCUTS = [
  'Challenges &',
  'Nutrition &',
  'Health check up',
  'Streaks',
] as const;

describe('HomeScreen', () => {
  test('the challenges shortcut opens the board as a route of its own', async () => {
    press(await render(), 'Challenges &');

    expect(mockNavigate).toHaveBeenCalledWith('Challenges');
  });

  test('the hydration card opens the hydration screen', async () => {
    press(await render(), 'Hydration,');

    expect(mockNavigate).toHaveBeenCalledWith('Hydration');
  });

  test("the step card's Edit Goal opens the step goal screen", async () => {
    press(await render(), 'Edit daily step goal');

    expect(mockNavigate).toHaveBeenCalledWith('StepGoal');
  });

  test('the analysis tile opens the steps analytics', async () => {
    press(await render(), 'Analysis');

    expect(mockNavigate).toHaveBeenCalledWith('Analytics');
  });

  test('the health shortcut opens the checkup', async () => {
    press(await render(), 'Health check up');

    expect(mockNavigate).toHaveBeenCalledWith('HealthCheckup');
  });

  test('the nutrition shortcut opens the nutrition screen', async () => {
    press(await render(), 'Nutrition &');

    expect(mockNavigate).toHaveBeenCalledWith('Nutrition');
  });

  test('the bell opens the notification centre', async () => {
    press(await render(), 'Notifications');

    expect(mockNavigate).toHaveBeenCalledWith('Notifications');
  });

  test('the streak shortcut opens the streak as a route of its own', async () => {
    press(await render(), 'Streaks');

    expect(mockNavigate).toHaveBeenCalledWith('Streak');
  });

  test('the invite card is the one the server put on this screen, and it opens Referral', async () => {
    // Every word is the server's: the screen names the placement and draws
    // whatever comes back for it, so a campaign is a panel edit.
    contentApi.referralCards.mockResolvedValueOnce({
      cards: {
        home: {
          id: 'home-invite-diwali',
          screen: 'home',
          title: 'Double up this Diwali',
          message: 'Bring a friend and take 40 coins each.',
          ctaLabel: 'Share now',
          accent: 'gold',
          position: 'middle',
          emoji: '\u{1FA94}',
          inviterCoins: 40,
          inviteeCoins: 40,
        },
      },
    });

    const tree = await render();
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    expect(textOf(tree, RNText)).toContain('Double up this Diwali');
    expect(textOf(tree, RNText)).toContain('Share now');
    // Once only: the screen offers three anchors and the card names one, so
    // three banners would mean the position was being ignored.
    expect(textOf(tree, RNText).split('Double up this Diwali')).toHaveLength(2);

    press(tree, 'Double up this Diwali');
    expect(mockNavigate).toHaveBeenCalledWith('Referral');
  });

  test('a screen the operator has written no card for draws none', async () => {
    contentApi.referralCards.mockResolvedValueOnce({ cards: {} });

    const tree = await render();
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('Referral');
    expect(textOf(tree, RNText)).not.toContain('Invite');
  });

  test('every shortcut tile wears a chevron, so the row reads as four doors', async () => {
    const tree = await render();

    for (const label of SHORTCUTS) {
      const tile = pressableFor(tree, label);
      // One, not two: a tile that collected a second would be a tile whose
      // own content had started drawing arrows of its own.
      expect(tile.findAllByType(ChevronRight)).toHaveLength(1);
    }
  });

  test('the chevron is decoration — the whole tile stays one tap target', async () => {
    const mark = chevronMarkOf(await render(), 'Challenges &');

    expect(mark).toHaveLength(1);
    expect(mark[0].findAllByType(ChevronRight)).toHaveLength(1);
  });

  test('the chevron sits in the top right, clear of the labels', async () => {
    const style = flatten(chevronMarkOf(await render(), 'Streaks')[0].props.style);

    expect(style.position).toBe('absolute');
    // Hung from the top and the right, so it stays out of the two label
    // lines however they wrap. Not stretched: a box pinned top *and* bottom
    // would centre the glyph back down onto the text.
    expect(typeof style.top).toBe('number');
    expect(typeof style.right).toBe('number');
    expect(style.bottom).toBeUndefined();
    expect(style.left).toBeUndefined();
  });

  test('the dashboard cannot log past the day’s ceiling either', async () => {
    // The gap this closes: the water screen checked the limits and this card
    // called the store directly, so a user could tap a litre over and over
    // from the dashboard and never be asked (RULES Y1b).
    await ReactTestRenderer.act(async () => {
      useHydrationStore.setState({
        day: waterDay(
          [
            {
              id: 'huge',
              ml: 9900,
              at: new Date(Date.now() - 6 * 3_600_000).toISOString(),
            },
          ],
          todayIso(),
        ),
        syncedAt: new Date().toISOString(),
      });
    });
    const tree = await render();

    press(tree, 'Add 200 millilitres');

    expect(textOf(tree, RNText)).toContain('the most Vokve records in a day');
    expect(useHydrationStore.getState().outbox).toHaveLength(0);
  });

  test('and asks about a fast one, from the dashboard as from the water screen', async () => {
    await ReactTestRenderer.act(async () => {
      useHydrationStore.setState({
        // 1.2 L already, all of it in the last few minutes.
        day: waterDay(
          [
            {
              id: 'fast',
              ml: 1200,
              at: new Date(Date.now() - 300_000).toISOString(),
            },
          ],
          todayIso(),
        ),
        syncedAt: new Date().toISOString(),
      });
    });
    const tree = await render();

    press(tree, 'Add 500 millilitres');

    expect(textOf(tree, RNText)).toContain('That is fast');
    // Nothing logged behind the question.
    expect(useHydrationStore.getState().outbox).toHaveLength(0);
  });

  test("the streak shortcut carries the server's run, and a dash before it has said", async () => {
    expect(labelsOf(await render())).toContain('Streaks —');

    useStreakStore.setState({
      summary: {
        today: todayIso(),
        currentStreak: 12,
        longestStreak: {
          length: 12,
          start: addDays(todayIso(), -11),
          end: todayIso(),
        },
        completedDays: [],
        protectedDays: [],
        freezesAvailable: 1,
        maxFreezes: 3,
        todayCovered: true,
        todayFrozen: false,
        canRestore: false,
        restoreGap: [],
        restoreCostCoins: 50,
        restoreWindowDays: 7,
        milestones: [],
        nextMilestone: null,
        howToEarn: 'Walk 10,000 steps in a day.',
      },
      syncedAt: new Date().toISOString(),
    });
    expect(labelsOf(await render())).toContain('Streaks 12 Days');
  });

  test('a phone not counting yet is asked to, and the prompt opens step tracking', async () => {
    useStepsStore.setState({ supported: true, trackingState: 'idle' });

    press(await render(), 'Start counting your steps');

    expect(mockNavigate).toHaveBeenCalledWith('StepTracking');
  });

  test('a day pressed in the 7-day chart opens Analysis on that day', async () => {
    useStepsStore.setState({ supported: true, trackingState: 'running' });
    const yesterday = addDays(todayIso(), -1);

    press(await render(), `${formatWeekdayShort(yesterday)}, `);

    expect(mockNavigate).toHaveBeenCalledWith('Analytics', { date: yesterday });
  });

  test('a Redmi that has not been sent to Autostart yet is asked from the dashboard', async () => {
    useStepsStore.setState({
      supported: true,
      trackingState: 'running',
      today: mockSnapshot({ state: 'running', steps: 120 }),
      recoveriesAcknowledged: 0,
      autostartOpened: false,
      background: {
        manufacturer: 'Xiaomi',
        brand: 'Redmi',
        aggressiveOem: true,
        batteryOptimizationEnabled: false,
        directPromptAvailable: false,
        autoStartSettingsAvailable: true,
        autoStartTarget: null,
        backgroundStartNeedsExemption: true,
      },
    });

    press(await render(), 'Step counting needs a look');

    expect(mockNavigate).toHaveBeenCalledWith('StepTracking');
  });

  describe('steps counted while Vokve was closed (D-133)', () => {
    const tecno = {
      manufacturer: 'tecno',
      brand: 'tecno',
      aggressiveOem: true,
      directPromptAvailable: true,
      autoStartSettingsAvailable: true,
      autoStartTarget: null,
      backgroundStartNeedsExemption: false,
    };
    let os: { restore: () => void } | null = null;

    beforeEach(() => {
      os = jest.replaceProperty(Platform, 'OS', 'android');
    });

    afterEach(() => {
      os?.restore();
    });

    test('are named under the step card, with the way to stop it', async () => {
      useStepsStore.setState({
        supported: true,
        trackingState: 'running',
        today: mockSnapshot({ state: 'running', steps: 828, recoveredSteps: 249 }),
        autostartOpened: false,
        background: { ...tecno, batteryOptimizationEnabled: true },
      });

      const tree = await render();
      expect(textOf(tree, RNText)).toContain(
        "249 steps were counted while Vokve was closed — they don't earn coins.",
      );

      press(tree, '249 steps were counted while Vokve was closed');
      expect(mockNavigate).toHaveBeenCalledWith('BackgroundPermission');
    });

    test('with nothing left to allow, the line only explains', async () => {
      useStepsStore.setState({
        supported: true,
        trackingState: 'running',
        today: mockSnapshot({ state: 'running', steps: 828, recoveredSteps: 249 }),
        autostartOpened: true,
        background: { ...tecno, batteryOptimizationEnabled: false },
      });

      const tree = await render();
      expect(textOf(tree, RNText)).toContain('249 steps were counted while Vokve was closed');
      expect(textOf(tree, RNText)).not.toContain('Let Vokve run in the background');
    });

    test('a handful after a reboot is not worth a line', async () => {
      useStepsStore.setState({
        supported: true,
        trackingState: 'running',
        today: mockSnapshot({ state: 'running', steps: 828, recoveredSteps: 12 }),
      });

      expect(textOf(await render(), RNText)).not.toContain('while Vokve was closed');
    });
  });

  test('the step cards show the verified part of the server’s day, not the phone’s own count', async () => {
    useStepsStore.setState({
      supported: true,
      trackingState: 'running',
      // The phone has counted further than the server has heard about yet.
      today: mockSnapshot({ state: 'running', steps: 9999 }),
      serverWeek: [
        {
          date: addDays(todayIso(), -1),
          steps: 8765,
          verifiedSteps: 8765,
          distanceKm: 6,
          activeMinutes: 60,
          caloriesBurned: 300,
          workoutsCompleted: 0,
          source: 'device',
          verified: true,
        },
        {
          date: todayIso(),
          steps: 4321,
          verifiedSteps: 4000,
          distanceKm: 3.1,
          activeMinutes: 37,
          caloriesBurned: 180,
          workoutsCompleted: 0,
          source: 'device',
          verified: true,
        },
      ],
    });

    const text = textOf(await render(), RNText);

    // 4,000 of today's 4,321 passed the server's checks, so 4,000 is the
    // figure, and the distance, the minutes and the calories are cut to the
    // same share — 4,321 steps' walking is not what was verified.
    expect(text).toContain('4,000');
    expect(text).not.toContain('4,321');
    expect(text).not.toContain('9,999');
    expect(text).toContain('2.9 km');
    expect(text).toContain('34 min');
    expect(text).toContain('167 kcal');
    // Yesterday was verified end to end, so the chart shows all of it.
    expect(text).toContain('8,765');
    expect(text).not.toContain('Start counting your steps');
  });

  test('a day the server verified none of shows no steps, not the count it refused', async () => {
    useStepsStore.setState({
      supported: true,
      trackingState: 'running',
      today: mockSnapshot({ state: 'running', steps: 11_199 }),
      serverWeek: [
        {
          date: todayIso(),
          steps: 11_199,
          verifiedSteps: 0,
          distanceKm: 8.4,
          activeMinutes: 96,
          caloriesBurned: 420,
          workoutsCompleted: 0,
          source: 'device',
          verified: false,
        },
      ],
    });

    const text = textOf(await render(), RNText);

    // Not even a few steps at a time: the live tail is cut by the share the
    // server verified, which on a held day is none of it.
    expect(text).not.toContain('11,199');
    expect(text).not.toContain('8.4 km');
    expect(text).toContain('0 / 10,000');
  });

  test('the figure climbs with the walk, from the server\u2019s number up', async () => {
    const today = todayIso();
    useStepsStore.setState({
      supported: true,
      trackingState: 'running',
      // The server took 3,000 from this phone and verified all of it; the
      // phone has counted 20 more since.
      synced: { [today]: { steps: 3000, recoveredSteps: 0, suspectSteps: 0, at: Date.now() } },
      today: mockSnapshot({ state: 'running', steps: 3020 }),
      serverWeek: [
        {
          date: today,
          steps: 3000,
          verifiedSteps: 3000,
          distanceKm: 2.1,
          activeMinutes: 25,
          caloriesBurned: 120,
          workoutsCompleted: 0,
          source: 'device',
          verified: true,
        },
      ],
    });

    expect(textOf(await render(), RNText)).toContain('3,020');
  });

  test('a phone without step counting gets no prompt to turn it on', async () => {
    useStepsStore.setState({ supported: false });

    expect(textOf(await render(), RNText)).not.toContain(
      'Start counting your steps',
    );
  });
});

/**
 * Waits out the idle moment the self-reading blocks defer their reads to
 * (`whenIdle` falls back to a macrotask here) and the mocked answers after.
 */
const settle = async () => {
  for (let i = 0; i < 3; i += 1) {
    await ReactTestRenderer.act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
      await Promise.resolve();
    });
  }
};

const PICK = {
  itemId: 'yoga-mat',
  title: 'Yoga Mat',
  emoji: '\u{1F9D8}',
  imageUrl: null,
  price: 99900,
  coinPrice: 999,
  category: 'gym',
  affordable: false,
  reason: 'On offer right now',
};

const PANEER = {
  id: 'paneer-tikka',
  name: 'Paneer Tikka',
  portion: '6 pieces',
  emoji: '\u{1F9C0}',
  dietTypes: ['vegetarian'],
  imageUrl: null,
  calories: 260,
  proteinG: 18,
  carbsG: 8,
  fatsG: 16,
  fiberG: 2,
};

describe('Home, laid out by the server (RULES P23)', () => {
  test('draws the blocks in the order the server sends, and only those', async () => {
    contentApi.homeLayout.mockResolvedValueOnce({
      sections: [
        { id: 'hydration', title: null },
        { id: 'quickActions', title: null },
        // A block a later server adds: skipped, not drawn blank.
        { id: 'stories', title: 'Stories' },
      ],
    });

    const tree = await render();
    await settle();
    const labels = labelsOf(tree);

    const water = labels.findIndex(label => label.startsWith('Hydration,'));
    const shortcuts = labels.findIndex(label => label.startsWith('Challenges &'));
    expect(water).toBeGreaterThanOrEqual(0);
    expect(shortcuts).toBeGreaterThan(water);
    // The step card was left out of the layout, so it is not on Home.
    expect(labels.some(label => label.startsWith('Edit daily step goal'))).toBe(false);
    expect(textOf(tree, RNText)).not.toContain('Stories');
  });

  test('until the server answers, Home is the shipped layout', async () => {
    const tree = await render();
    const labels = labelsOf(tree);

    expect(labels.some(label => label.startsWith('Edit daily step goal'))).toBe(true);
    expect(labels.some(label => label.startsWith('Hydration,'))).toBe(true);
  });

  test('the recommended products carry the server’s heading and open the product', async () => {
    shopApi.suggestions.mockResolvedValue({ data: [PICK] });
    contentApi.homeLayout.mockResolvedValueOnce({
      sections: [{ id: 'products', title: 'Spend your coins' }],
    });

    const tree = await render();
    await settle();
    const text = textOf(tree, RNText);

    expect(text).toContain('Spend your coins');
    expect(text).toContain('Yoga Mat');
    expect(text).toContain('On offer right now');

    press(tree, 'Yoga Mat,');
    expect(mockNavigate).toHaveBeenCalledWith('ProductDetail', { id: 'yoga-mat' });

    press(tree, 'View all Spend your coins');
    expect(mockNavigate).toHaveBeenCalledWith('Main', { screen: 'Shop' });
    shopApi.suggestions.mockReset();
    shopApi.suggestions.mockImplementation(() => new Promise(() => {}));
  });

  test('no picks, no shelf', async () => {
    shopApi.suggestions.mockResolvedValue({ data: [] });

    const tree = await render();
    await settle();

    expect(textOf(tree, RNText)).not.toContain('Recommended products');
    shopApi.suggestions.mockReset();
    shopApi.suggestions.mockImplementation(() => new Promise(() => {}));
  });

  test('a recommended food goes to Add Meal for today, already on the plate', async () => {
    nutritionApi.suggestions.mockResolvedValue({
      date: todayIso(),
      remaining: { calories: 900, proteinG: 42, carbsG: 80, fatsG: 20 },
      note: null,
      data: [
        { food: PANEER, gap: 'protein', reason: '42g of protein still to go today' },
      ],
    });

    const tree = await render();
    await settle();
    const text = textOf(tree, RNText);

    expect(text).toContain('Recommended food');
    expect(text).toContain('42g of protein still to go today');
    expect(text).toContain('18g protein');

    press(tree, 'Add Paneer Tikka');
    expect(useMealDraftStore.getState().foods.map(food => food.name)).toEqual([
      'Paneer Tikka',
    ]);
    expect(mockNavigate).toHaveBeenCalledWith('AddMeal', { date: todayIso() });
    nutritionApi.suggestions.mockReset();
    nutritionApi.suggestions.mockImplementation(() => new Promise(() => {}));
  });

  test('the running challenges come first by what is left, and open in full', async () => {
    challengeApi.board.mockResolvedValue([
      {
        id: 'done',
        title: 'Early bird',
        description: '',
        emoji: '\u{1F305}',
        metric: 'steps',
        cadence: 'daily',
        goal: 2000,
        progress: 2000,
        rewardCoins: 0,
        rewardPaid: false,
        rewardsBadge: true,
        startsAt: null,
        endsOn: todayIso(),
        completedAt: new Date().toISOString(),
      },
      {
        id: 'ten-k',
        title: '10K a day',
        description: 'Walk 10,000 steps today',
        emoji: '\u{1F45F}',
        metric: 'steps',
        cadence: 'daily',
        goal: 10000,
        progress: 4200,
        rewardCoins: 0,
        rewardPaid: false,
        rewardsBadge: true,
        startsAt: null,
        endsOn: todayIso(),
        completedAt: null,
      },
      {
        id: 'later',
        title: 'Next month',
        description: '',
        emoji: '\u{1F4C5}',
        metric: 'steps',
        cadence: 'monthly',
        goal: 300000,
        progress: 0,
        rewardCoins: 0,
        rewardPaid: false,
        rewardsBadge: false,
        startsAt: addDays(todayIso(), 10),
        endsOn: null,
        completedAt: null,
      },
    ]);

    const tree = await render();
    await settle();
    const text = textOf(tree, RNText);

    expect(text).toContain('Your challenges');
    // Still to finish before already done; not yet open is not running.
    expect(text.indexOf('10K a day')).toBeLessThan(text.indexOf('Early bird'));
    expect(text).not.toContain('Next month');

    press(tree, '10K a day.');
    expect(mockNavigate).toHaveBeenCalledWith('ChallengeDetail', {
      id: 'ten-k',
      date: todayIso(),
    });
    challengeApi.board.mockReset();
    challengeApi.board.mockImplementation(() => new Promise(() => {}));
  });

  test("the member's place this week opens the board", async () => {
    leaderboardApi.board.mockResolvedValue({
      period: { start: todayIso(), end: todayIso() },
      entries: [],
      offset: 0,
      limit: 5,
      total: 40,
      hasMore: true,
      me: { rank: 3, score: 52000, coins: 50, percentile: 95 },
      ranked: 40,
    });

    const tree = await render();
    await settle();

    expect(textOf(tree, RNText)).toContain('This week’s leaderboard');
    press(tree, 'Your place this week: 3 of 40');
    expect(mockNavigate).toHaveBeenCalledWith('LeaderboardBoard');
    leaderboardApi.board.mockReset();
    leaderboardApi.board.mockImplementation(() => new Promise(() => {}));
  });
});
