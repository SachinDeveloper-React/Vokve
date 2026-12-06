/**
 * The background-counting ask over the app (D-132): on every launch and on
 * a return after a while, until the phone allows it — only while counting
 * is on, and never on the launch whose set-up has just asked.
 *
 * @format
 */

import React from 'react';
import { AppState, Platform } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import {
  BACKGROUND_ASK_AFTER_AWAY_MS,
  useBackgroundAsk,
} from '../src/hooks/useBackgroundAsk';
import { useStepsStore } from '../src/stores/stepsStore';

jest.mock('../src/services/steps', () => ({
  backgroundAsk: jest.fn(),
  backgroundAskedThisLaunch: jest.fn(),
}));

const steps = jest.requireMock('../src/services/steps') as Record<
  string,
  jest.Mock
>;

const navigate = jest.fn();
const route = { name: 'Main' };
const navigationRef = {
  isReady: () => true,
  getCurrentRoute: () => route,
  navigate,
} as never;

let listener: ((state: string) => void) | null = null;
let os: { restore: () => void } | null = null;
let mounted: ReactTestRenderer.ReactTestRenderer | null = null;

const Probe = ({ enabled }: { enabled: boolean }) => {
  useBackgroundAsk(navigationRef, enabled);
  return null;
};

const mount = async (enabled = true) => {
  await ReactTestRenderer.act(async () => {
    mounted = ReactTestRenderer.create(<Probe enabled={enabled} />);
  });
};

const appState = async (state: string) => {
  await ReactTestRenderer.act(async () => {
    listener?.(state);
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  route.name = 'Main';
  os = jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _event: string,
    handler: (state: string) => void,
  ) => {
    listener = handler;
    return { remove: jest.fn() };
  }) as never);
  steps.backgroundAsk.mockResolvedValue('battery');
  steps.backgroundAskedThisLaunch.mockReturnValue(false);
  useStepsStore.setState({ trackingWanted: true });
});

afterEach(async () => {
  const tree = mounted;
  mounted = null;
  if (tree) {
    await ReactTestRenderer.act(() => {
      tree.unmount();
    });
  }
  os?.restore();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('asks on launch while the phone still needs it', async () => {
  await mount();
  expect(navigate).toHaveBeenCalledWith('BackgroundPermission');
});

test('says nothing when the phone allows it, counting is off, or the set-up just asked', async () => {
  steps.backgroundAsk.mockResolvedValue(null);
  await mount();
  expect(navigate).not.toHaveBeenCalled();
  mounted?.unmount();

  steps.backgroundAsk.mockResolvedValue('battery');
  useStepsStore.setState({ trackingWanted: false });
  await mount();
  expect(navigate).not.toHaveBeenCalled();
  mounted?.unmount();

  useStepsStore.setState({ trackingWanted: true });
  steps.backgroundAskedThisLaunch.mockReturnValue(true);
  await mount();
  expect(navigate).not.toHaveBeenCalled();
});

test('asks again on a return after a while, not after a trip to the dialog', async () => {
  jest.useFakeTimers({ now: 1_000_000, doNotFake: ['nextTick', 'setImmediate'] });
  steps.backgroundAskedThisLaunch.mockReturnValue(true);
  await mount();

  await appState('background');
  jest.setSystemTime(1_000_000 + 60_000);
  await appState('active');
  expect(navigate).not.toHaveBeenCalled();

  await appState('background');
  jest.setSystemTime(1_000_000 + 60_000 + BACKGROUND_ASK_AFTER_AWAY_MS);
  await appState('active');
  expect(navigate).toHaveBeenCalledWith('BackgroundPermission');
});

test('is not stacked on itself, and is not used on iOS', async () => {
  route.name = 'BackgroundPermission';
  await mount();
  expect(navigate).not.toHaveBeenCalled();
  mounted?.unmount();

  route.name = 'Main';
  steps.backgroundAsk.mockClear();
  os?.restore();
  os = jest.replaceProperty(Platform, 'OS', 'ios');
  await mount();
  expect(steps.backgroundAsk).not.toHaveBeenCalled();
});
