/**
 * Which background setting a phone is still asked to lift
 * (`backgroundRiskOf`), and when the dashboard asks for it (`useStepPrompt`).
 *
 * A Redmi swiped out of Recents stops counting until the app is opened
 * again, and comes back only with Autostart on. The battery screen is
 * offered first, so the autostart one has to survive it.
 *
 * @format
 */

import type {
  BackgroundRestrictionStatus,
  TrackingHealth,
} from 'react-native-step-tracker-pro';
import { backgroundRiskOf } from '../src/stores/stepsStore';

const redmi = (
  over: Partial<BackgroundRestrictionStatus> = {},
): BackgroundRestrictionStatus => ({
  manufacturer: 'Xiaomi',
  brand: 'Redmi',
  aggressiveOem: true,
  batteryOptimizationEnabled: false,
  directPromptAvailable: false,
  autoStartSettingsAvailable: true,
  autoStartTarget:
    'com.miui.securitycenter/com.miui.permcenter.autostart.AutoStartManagementActivity',
  backgroundStartNeedsExemption: true,
  ...over,
});

const health = (recoveryCount: number): TrackingHealth => ({
  serviceAlive: true,
  shouldBeRunning: true,
  lastHeartbeatAt: 0,
  heartbeatAgeMs: 0,
  lastSensorEventAt: 0,
  lastRecoveryAt: 0,
  lastRecoveryReason: 'watchdog',
  recoveryCount,
  looksDead: false,
  batteryOptimizationEnabled: false,
  aggressiveOem: true,
  manufacturer: 'Xiaomi',
});

const counting = {
  trackingState: 'running' as const,
  trackingHealth: health(0),
  recoveriesAcknowledged: null,
  autostartOpened: false,
};

describe('backgroundRiskOf', () => {
  test('battery optimisation is asked for first', () => {
    expect(
      backgroundRiskOf({
        ...counting,
        background: redmi({ batteryOptimizationEnabled: true }),
      }),
    ).toBe('battery');
  });

  test('autostart is still owed after the battery screen was opened', () => {
    // Opening the battery screen sets the recovery baseline; before the fix
    // that alone hid the autostart step for good.
    expect(
      backgroundRiskOf({
        ...counting,
        background: redmi(),
        recoveriesAcknowledged: 0,
      }),
    ).toBe('autostart');
  });

  test('nothing is asked once the autostart screen has been opened', () => {
    expect(
      backgroundRiskOf({
        ...counting,
        background: redmi(),
        recoveriesAcknowledged: 0,
        autostartOpened: true,
      }),
    ).toBeNull();
  });

  test('kills after both screens bring the card back', () => {
    expect(
      backgroundRiskOf({
        ...counting,
        trackingHealth: health(2),
        background: redmi(),
        recoveriesAcknowledged: 0,
        autostartOpened: true,
      }),
    ).toBe('stopped');
  });

  test('a stock phone with no battery limit is never asked', () => {
    expect(
      backgroundRiskOf({
        ...counting,
        background: redmi({
          manufacturer: 'Google',
          brand: 'google',
          aggressiveOem: false,
          autoStartSettingsAvailable: false,
          autoStartTarget: null,
        }),
      }),
    ).toBeNull();
  });

  test('a phone that is not counting is not asked', () => {
    expect(
      backgroundRiskOf({
        ...counting,
        trackingState: 'stopped',
        background: redmi(),
      }),
    ).toBeNull();
  });
});
