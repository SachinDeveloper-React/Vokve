/**
 * The app-open pop-up (RULES M14): one window or a carousel, each page
 * counted as seen once when it is on screen, the tap followed after the
 * window has gone, the cross waiting the seconds it was given, "don't show
 * again" taking its page away — and the launch asked once, shown only when
 * the member is still on Home, its pictures fetched before it opens.
 *
 * @format
 */

import React from 'react';
import { Image, Text as RNText } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { textOf } from './helpers/text';
import { LaunchPopupModal } from '../src/components/popup/LaunchPopupModal';
import { readyToShow, resetLaunchPopups, useLaunchPopups } from '../src/hooks/useLaunchPopups';
import { ThemeProvider } from '../src/theme';
import type { LaunchPopup } from '../src/types/models';

jest.mock('../src/services/api/endpoints', () => ({
  ...jest.requireActual('../src/services/api/endpoints'),
  contentApi: {
    popups: jest.fn(),
    popupAction: jest.fn(async () => ({ ok: true })),
  },
}));

const { contentApi } = jest.requireMock('../src/services/api/endpoints') as {
  contentApi: { popups: jest.Mock; popupAction: jest.Mock };
};

const metrics = {
  frame: { x: 0, y: 0, width: 400, height: 800 },
  insets: { top: 20, left: 0, right: 0, bottom: 0 },
};

const base: LaunchPopup = {
  id: 'pop_1',
  layout: 'image',
  imageUrl: 'https://cdn.example.com/promo/diwali.jpg',
  aspect: '4:5',
  title: null,
  message: null,
  ctaLabel: 'Shop now',
  dismissLabel: null,
  accent: 'gold',
  emoji: null,
  sponsor: 'Sponsored · Acme',
  link: 'shop',
  coupon: null,
  delaySeconds: 1,
  closeAfterSeconds: 0,
  backdropCloses: true,
  allowNeverAgain: false,
  test: false,
};

const handlers = () => ({
  onView: jest.fn(),
  onTap: jest.fn(),
  onClose: jest.fn(),
  onNever: jest.fn(),
  onDone: jest.fn(),
});

const wrap = (node: React.ReactNode) => (
  <SafeAreaProvider initialMetrics={metrics}>
    <ThemeProvider>{node}</ThemeProvider>
  </SafeAreaProvider>
);

async function show(popups: LaunchPopup[], calls: ReturnType<typeof handlers>, autoAdvanceSeconds = 0) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(wrap(<LaunchPopupModal popups={popups} autoAdvanceSeconds={autoAdvanceSeconds} {...calls} />));
  });
  return tree;
}

const press = async (tree: ReactTestRenderer.ReactTestRenderer, id: string) => {
  const node = tree.root.findAll(found => found.props.testID === id && typeof found.props.onPress === 'function')[0];
  if (!node) throw new Error(`nothing pressable called ${id}`);
  await ReactTestRenderer.act(async () => {
    node.props.onPress();
  });
};

const advance = async (ms: number) => {
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

beforeEach(() => {
  jest.useFakeTimers();
  contentApi.popups.mockReset();
  contentApi.popupAction.mockClear();
  resetLaunchPopups();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('LaunchPopupModal', () => {
  it('shows one picture ad, says it is sponsored, counts it seen once, and follows the tap after it has gone', async () => {
    const calls = handlers();
    const tree = await show([base], calls);
    const text = textOf(tree, RNText);
    expect(text).toContain('Sponsored · Acme');
    expect(text).toContain('Shop now');
    expect(calls.onView).toHaveBeenCalledTimes(1);
    expect(calls.onView).toHaveBeenCalledWith(base);

    await press(tree, 'launch-popup-cta');
    expect(calls.onTap).toHaveBeenCalledWith(base);
    // The caller follows the link only once the window has gone.
    expect(calls.onDone).not.toHaveBeenCalled();
    await advance(400);
    expect(calls.onDone).toHaveBeenCalledTimes(1);
    expect(calls.onClose).not.toHaveBeenCalled();
  });

  it('makes the cross wait the seconds it was given, and the back button and backdrop with it', async () => {
    const calls = handlers();
    const tree = await show([{ ...base, closeAfterSeconds: 3 }], calls);
    expect(textOf(tree, RNText)).toContain('3');
    await press(tree, 'launch-popup-close');
    await press(tree, 'launch-popup-backdrop');
    expect(calls.onClose).not.toHaveBeenCalled();

    await advance(3000);
    await press(tree, 'launch-popup-close');
    expect(calls.onClose).toHaveBeenCalledWith(expect.objectContaining({ id: 'pop_1' }));
    await advance(400);
    expect(calls.onDone).toHaveBeenCalledTimes(1);
  });

  it('turns several into a carousel that moves on by itself, each page counted when it is on screen', async () => {
    const calls = handlers();
    const second: LaunchPopup = {
      ...base,
      id: 'pop_2',
      layout: 'card',
      imageUrl: null,
      title: 'Hi Asha, 20% off',
      message: 'Use FEST20 in the shop.',
      coupon: { code: 'FEST20', title: '20% off' },
      sponsor: null,
      dismissLabel: 'Not now',
      allowNeverAgain: true,
    };
    const tree = await show([base, second], calls, 5);
    expect(calls.onView).toHaveBeenCalledTimes(1);
    expect(textOf(tree, RNText)).toContain('FEST20');

    await advance(5000);
    expect(calls.onView).toHaveBeenCalledTimes(2);
    expect(calls.onView).toHaveBeenLastCalledWith(second);

    // "Don't show this again" takes that page away and leaves the other.
    await press(tree, 'launch-popup-never-pop_2');
    expect(calls.onNever).toHaveBeenCalledWith(second);
    expect(calls.onDone).not.toHaveBeenCalled();
    expect(tree.root.findAll(node => node.props.testID === 'launch-popup-never-pop_2')).toHaveLength(0);
  });

  it('closes from a card’s own “Not now”, and ends when its last page is turned down', async () => {
    const calls = handlers();
    const card: LaunchPopup = { ...base, layout: 'card', title: 'New in the shop', dismissLabel: 'Not now', allowNeverAgain: true };
    const tree = await show([card], calls);
    await press(tree, 'launch-popup-later-pop_1');
    expect(calls.onClose).toHaveBeenCalledWith(card);

    const again = handlers();
    const second = await show([card], again);
    await press(second, 'launch-popup-never-pop_1');
    await advance(400);
    expect(again.onNever).toHaveBeenCalledWith(card);
    expect(again.onDone).toHaveBeenCalledTimes(1);
  });
});

describe('readyToShow', () => {
  it('drops a picture ad whose picture will not load and an unknown layout, and keeps a card without its picture', async () => {
    const prefetch = jest.spyOn(Image, 'prefetch').mockImplementation(async (url: string) => !url.includes('broken'));
    const ready = await readyToShow([
      { ...base, id: 'ok' },
      { ...base, id: 'broken-ad', imageUrl: 'https://cdn.example.com/broken.jpg' },
      { ...base, id: 'card', layout: 'card', title: 'Hi', imageUrl: 'https://cdn.example.com/broken.jpg' },
      { ...base, id: 'future', layout: 'video' },
      { ...base, id: 'no-picture', imageUrl: null },
    ]);
    expect(ready.map(popup => popup.id)).toEqual(['ok', 'card']);
    expect(ready[1].imageUrl).toBeNull();
    prefetch.mockRestore();
  });
});

describe('useLaunchPopups', () => {
  const answer = (popups: LaunchPopup[]) => ({ mode: 'carousel', autoAdvanceSeconds: 5, resumeAfterMinutes: 30, popups });
  let latest: ReturnType<typeof useLaunchPopups> | null = null;
  const Probe = ({ enabled, canShow, userId = 'usr_1' }: { enabled: boolean; canShow: () => boolean; userId?: string }) => {
    latest = useLaunchPopups({ userId, enabled, canShow });
    return null;
  };
  const flush = async () => {
    await ReactTestRenderer.act(async () => {
      for (let i = 0; i < 30; i += 1) await Promise.resolve();
    });
  };

  beforeEach(() => {
    latest = null;
    jest.spyOn(Image, 'prefetch').mockResolvedValue(true);
  });
  afterEach(() => jest.restoreAllMocks());

  it('asks once per launch when it may, and opens after the delay only if the member is still on Home', async () => {
    contentApi.popups.mockResolvedValue(answer([{ ...base, delaySeconds: 2 }]));
    let onHome = true;
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<Probe enabled={false} canShow={() => onHome} />);
    });
    expect(contentApi.popups).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => {
      tree.update(<Probe enabled canShow={() => onHome} />);
    });
    await flush();
    expect(contentApi.popups).toHaveBeenCalledWith('launch');
    expect(latest?.shown).toBeNull();
    await advance(2000);
    await flush();
    expect(latest?.shown?.popups.map(popup => popup.id)).toEqual(['pop_1']);

    // Closed, and the same launch never asks again.
    await ReactTestRenderer.act(async () => latest?.done());
    await ReactTestRenderer.act(async () => {
      tree.update(<Probe enabled={false} canShow={() => onHome} />);
    });
    await ReactTestRenderer.act(async () => {
      tree.update(<Probe enabled canShow={() => onHome} />);
    });
    await flush();
    expect(contentApi.popups).toHaveBeenCalledTimes(1);

    // Another member signing in on this launch is their own launch — and
    // if they have already left Home when the delay is up, nothing opens.
    onHome = false;
    await ReactTestRenderer.act(async () => {
      tree.update(<Probe enabled canShow={() => onHome} userId="usr_2" />);
    });
    await flush();
    await advance(2000);
    await flush();
    expect(contentApi.popups).toHaveBeenCalledTimes(2);
    expect(latest?.shown).toBeNull();
  });

  it('opens nothing when the server has nothing, or cannot be reached', async () => {
    contentApi.popups.mockResolvedValueOnce(answer([]));
    await ReactTestRenderer.act(async () => {
      ReactTestRenderer.create(<Probe enabled canShow={() => true} />);
    });
    await flush();
    await advance(2000);
    expect(latest?.shown).toBeNull();

    resetLaunchPopups();
    contentApi.popups.mockRejectedValueOnce(new Error('offline'));
    await ReactTestRenderer.act(async () => {
      ReactTestRenderer.create(<Probe enabled canShow={() => true} userId="usr_3" />);
    });
    await flush();
    await advance(2000);
    expect(latest?.shown).toBeNull();
  });
});
