/**
 * The steps service is the only owner of the tracker, and the only thing
 * that sends steps anywhere. These checks pin down the sync's contract with
 * the server — attest once, sign each day with a fresh nonce, answer an
 * integrity request with the same snapshot — and what happens to the phone's
 * history when the person signed in changes.
 *
 * @format
 */

import { AppState, PermissionsAndroid, Platform } from 'react-native';
import StepTracker from 'react-native-step-tracker-pro';
import { mockSnapshot } from 'react-native-step-tracker-pro/jest';
import { ApiError } from '../src/services/api/errors';
import {
  allowHealthConnectWrites,
  enableStepCounting,
  endStepSession,
  keepCountingForLostSession,
  startStepSession,
  runStepSyncTask,
  stopStepsForSignOut,
  syncStepsInBackground,
  type StepProfile,
} from '../src/services/steps';
import {
  clearTokenReadProblem,
  noteTokenReadProblem,
} from '../src/services/tokenReadProblem';
import { useStepsStore } from '../src/stores/stepsStore';
import { addDays, todayIso } from '../src/utils/date';

const mockActivityApi = {
  ingestNonce: jest.fn(),
  ingest: jest.fn(),
  config: jest.fn(),
  weekly: jest.fn(),
};
const mockDeviceApi = {
  attestationChallenge: jest.fn(),
  submitAttestation: jest.fn(),
};

// Getters, so the doubles are read when the service calls them rather than
// when the module is first required — before the consts above exist.
jest.mock('../src/services/api/endpoints', () => ({
  get activityApi() {
    return mockActivityApi;
  },
  get deviceApi() {
    return mockDeviceApi;
  },
  walletApi: {},
}));

jest.mock('../src/services/device', () => ({
  getDeviceId: () => 'dev_1',
}));

// Signed in unless a test says otherwise: the headless sync asks first.
const mockSecureStorage = { readTokens: jest.fn() };
jest.mock('../src/services/secureStorage', () => ({
  get secureStorage() {
    return mockSecureStorage;
  },
}));
const mockRefusal: { last: { countingStopped: boolean } | null } = { last: null };
jest.mock('../src/services/api/client', () => ({
  lastSessionRefusal: () => mockRefusal.last,
}));

// The development console report reads the tracker on its own; not here.
jest.mock('../src/services/stepsDebug', () => ({
  logStepDebug: jest.fn(async () => {}),
}));

const tracker = StepTracker as unknown as Record<string, jest.Mock>;

const PROFILE: StepProfile = {
  userId: 'user_a',
  heightCm: 172,
  weightKg: 68,
  gender: 'female',
  dailyGoal: 8000,
};

const today = todayIso();

/** The server's set-up, as `GET /activity/config` answers. */
const SERVER_CONFIG = {
  tracker: {
    healthConnectReadTypes: ['steps', 'distance'] as ('steps' | 'distance')[],
    healthConnectWriteEnabled: true,
    healthConnectWriteGranularity: 'minute' as const,
    healthConnectIgnoreManualEntries: true,
    wearableTrust: 'catalog' as const,
    wearableAllowlist: ['com.google.android.apps.fitness'],
    gapRecovery: 'drop' as const,
    historyRetentionDays: 400,
    motionWindowRetention: 864,
    fraudDetection: { enabled: true, mode: 'flag' as const },
    motionSampling: { enabled: true, windowSeconds: 10, intervalMinutes: 5 },
    motionGate: {
      enabled: true,
      windowSeconds: 3,
      stillVariance: 0.02,
      minPeakRatio: 0.12,
      maxZeroCrossingRate: 9,
      engageSeconds: 2,
    },
    privacyPolicyUrl: 'https://vokve.com/privacy',
  },
  sync: {
    intervalMinutes: 5,
    minGapSeconds: 120,
    maxAgeDays: 7,
    include: ['minutes', 'motionWindows', 'healthConnectRecords'] as (
      | 'minutes'
      | 'motionWindows'
      | 'healthConnectRecords'
    )[],
    healthConnectRecordTypes: ['steps', 'distance'] as ('steps' | 'distance')[],
  },
  playIntegrity: { cloudProjectNumber: null },
};

const day = (date: string, steps: number) => ({
  date,
  steps,
  distance: 0,
  calories: 0,
  synced: false,
  syncedRemote: false,
  recoveredSteps: 0,
  suspectSteps: 0,
});

const SIGNATURE = {
  keyId: 'mock-key',
  algorithm: 'SHA256withECDSA',
  value: 'c2ln',
  attested: true,
  signedPayload: '{}',
  payloadSha256: 'abc123',
};

const ingested = (steps: number) => ({
  day: {
    date: today,
    steps,
    verifiedSteps: steps,
    distanceKm: 0,
    activeMinutes: 0,
    caloriesBurned: 0,
    workoutsCompleted: 0,
    source: 'device',
    verified: true,
  },
  duplicate: false,
  coinsHeld: 0,
  releaseAfter: null,
});

/** Lets a flush that was started and not awaited run to its end. */
const settle = async () => {
  for (let i = 0; i < 30; i += 1) {
    await new Promise(resolve => setImmediate(resolve));
  }
};

const INITIAL = useStepsStore.getState();

/** Undone after the test that asked, pass or fail (Platform is not restored otherwise). */
const undo: (() => void)[] = [];
const afterThisTest = (fn: () => void) => undo.push(fn);
afterEach(() => {
  while (undo.length > 0) undo.pop()!();
});

beforeEach(() => {
  jest.clearAllMocks();
  useStepsStore.setState(INITIAL, true);

  tracker.getStepsForDate.mockImplementation(async (date: string) =>
    day(date, date === today ? 500 : 0),
  );
  mockSecureStorage.readTokens.mockResolvedValue({ accessToken: 'a' });
  mockRefusal.last = null;
  clearTokenReadProblem();

  tracker.getTrackingState.mockResolvedValue('idle');
  tracker.getHealthConnectStatus.mockResolvedValue({ grantedReadTypes: [] });
  tracker.hasAttestationKey.mockResolvedValue(false);
  tracker.getSignedSnapshot.mockResolvedValue(SIGNATURE);

  mockDeviceApi.attestationChallenge.mockResolvedValue({
    challenge: 'challenge-1',
    expiresAt: new Date().toISOString(),
  });
  mockDeviceApi.submitAttestation.mockResolvedValue({
    keyId: 'mock-key',
    attested: true,
    securityLevel: 'tee',
  });
  let nonces = 0;
  mockActivityApi.ingestNonce.mockImplementation(async () => ({
    nonce: `nonce-${(nonces += 1)}`,
    expiresAt: new Date().toISOString(),
  }));
  mockActivityApi.ingest.mockResolvedValue(ingested(500));
  mockActivityApi.config.mockResolvedValue(SERVER_CONFIG);
  mockActivityApi.weekly.mockResolvedValue([]);
});

afterEach(async () => {
  // A flush left running would finish inside the next test.
  await settle();
  endStepSession();
});

describe('a step session', () => {
  test('configures the tracker as the server says, with the user’s own body and goal', async () => {
    await startStepSession(PROFILE);

    expect(mockActivityApi.config).toHaveBeenCalled();
    expect(useStepsStore.getState().activityConfig).toEqual(SERVER_CONFIG);

    expect(tracker.initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        height: 172,
        weight: 68,
        sex: 'female',
        dailyGoal: 8000,
        healthConnectReadTypes: ['steps', 'distance'],
        // This phone's own steps go into Health Connect, a minute at a time (D-57).
        healthConnectWriteEnabled: true,
        healthConnectWriteGranularity: 'minute',
        healthConnectIgnoreManualEntries: true,
        wearableTrust: 'catalog',
        // Google Fit relays a watch: used whenever it counted more.
        wearableAllowlist: ['com.google.android.apps.fitness'],
        gapRecovery: 'drop',
        fraudDetection: { enabled: true, mode: 'flag' },
        // Steps a vehicle shakes out of the counter are held back on the
        // phone, by the server's thresholds (tracker 2.8).
        motionGate: {
          enabled: true,
          windowSeconds: 3,
          stillVariance: 0.02,
          minPeakRatio: 0.12,
          maxZeroCrossingRate: 9,
          engageSeconds: 2,
        },
        privacyPolicyUrl: 'https://vokve.com/privacy',
      }),
    );
  });

  test('a set-up kept from before the server named watch relays still starts, and takes them when it answers', async () => {
    const older: Record<string, unknown> = { ...SERVER_CONFIG.tracker };
    delete older.wearableAllowlist;
    useStepsStore.setState({
      activityConfig: { ...SERVER_CONFIG, tracker: older } as never,
    });

    await startStepSession(PROFILE);
    await settle();

    expect(tracker.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ wearableAllowlist: [] }),
    );
    expect(tracker.updateConfig).toHaveBeenCalledWith({
      wearableAllowlist: ['com.google.android.apps.fitness'],
    });
  });

  test('takes a set-up the server changed, and what the snapshot carries with it', async () => {
    mockActivityApi.config.mockResolvedValue({
      ...SERVER_CONFIG,
      tracker: { ...SERVER_CONFIG.tracker, gapRecovery: 'drop' },
      sync: { ...SERVER_CONFIG.sync, include: ['minutes'] },
    });
    await startStepSession(PROFILE);
    await settle();

    expect(tracker.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ gapRecovery: 'drop' }),
    );
    expect(tracker.getSignedSnapshot).toHaveBeenCalledWith(today, {
      nonce: 'nonce-1',
      include: ['minutes'],
    });
  });

  test('reads the server’s week for the dashboard, and puts each upload’s answer into it', async () => {
    // The server's today grows once the upload is in.
    mockActivityApi.weekly.mockImplementation(async () => [
      {
        ...ingested(0).day,
        date: addDays(today, -1),
        steps: 7000,
        verifiedSteps: 7000,
      },
      {
        ...ingested(0).day,
        date: today,
        steps: mockActivityApi.ingest.mock.calls.length > 0 ? 500 : 0,
      },
    ]);
    await startStepSession(PROFILE);
    await settle();

    const week = useStepsStore.getState().serverWeek;
    expect(week.map(entry => entry.steps)).toEqual([7000, 500]);
    // Read at the start, and again once the upload was in.
    expect(mockActivityApi.weekly).toHaveBeenCalledTimes(2);
  });

  test('attests once, then sends today signed with a fresh nonce', async () => {
    await startStepSession(PROFILE);
    await settle();

    expect(tracker.attestDevice).toHaveBeenCalledWith('challenge-1');
    expect(mockDeviceApi.submitAttestation).toHaveBeenCalledWith(
      'dev_1',
      expect.objectContaining({ keyId: 'mock-key' }),
    );
    // No Health Connect grant, so no raw records are asked for.
    expect(tracker.getSignedSnapshot).toHaveBeenCalledWith(today, {
      nonce: 'nonce-1',
      include: ['minutes', 'motionWindows'],
    });
    expect(mockActivityApi.ingest).toHaveBeenCalledWith(
      { date: today, snapshot: SIGNATURE },
      { idempotencyKey: expect.any(String) },
    );

    const state = useStepsStore.getState();
    expect(state.queue).toEqual([]);
    expect(state.synced[today]?.steps).toBe(500);
    expect(state.serverDays[today]?.verifiedSteps).toBe(500);
    expect(state.attestedDeviceId).toBe('dev_1');
    expect(state.syncStatus).toBe('idle');
  });

  test('asks for the records of every Health Connect type the user allowed', async () => {
    tracker.getHealthConnectStatus.mockResolvedValue({
      grantedReadTypes: ['steps'],
    });
    await startStepSession(PROFILE);
    await settle();

    expect(tracker.getSignedSnapshot).toHaveBeenCalledWith(today, {
      nonce: 'nonce-1',
      include: ['minutes', 'motionWindows', 'healthConnectRecords'],
      healthConnectRecordTypes: ['steps'],
    });
    // The grants the session read when it started; Health Connect is not
    // asked again for the day it sends.
    expect(tracker.getHealthConnectStatus).toHaveBeenCalledTimes(1);
  });

  test('a foreground re-reads the status, but leaves Health Connect’s grants to the tracker', async () => {
    await startStepSession(PROFILE);
    await settle();
    expect(tracker.getHealthConnectStatus).toHaveBeenCalledTimes(1);

    const [, onChange] = (
      AppState.addEventListener as jest.Mock
    ).mock.calls.find(([event]) => event === 'change')!;
    onChange('active');
    await settle();

    // Everything else is read again; the grants arrive on their own, as
    // `healthConnectStatusChanged`, when they moved.
    expect(tracker.getTrackingHealth).toHaveBeenCalledTimes(2);
    expect(tracker.getHealthConnectStatus).toHaveBeenCalledTimes(1);
  });

  test('sends the same snapshot again with a Play Integrity token when asked', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    afterThisTest(() => os.restore());
    mockActivityApi.ingest
      .mockRejectedValueOnce(
        new ApiError(
          'forbidden',
          'Fresh integrity check needed.',
          403,
          { cloudProjectNumber: 42 },
          'INTEGRITY_REQUIRED',
        ),
      )
      .mockResolvedValueOnce(ingested(500));

    await startStepSession(PROFILE);
    await settle();

    expect(tracker.requestIntegrityToken).toHaveBeenCalledWith({
      requestHash: 'abc123',
      cloudProjectNumber: 42,
    });
    expect(mockActivityApi.ingest).toHaveBeenLastCalledWith(
      {
        date: today,
        snapshot: SIGNATURE,
        integrity: { token: 'mock-integrity-token' },
      },
      { idempotencyKey: expect.any(String) },
    );
    // One snapshot, so one nonce: the refusal did not spend it.
    expect(mockActivityApi.ingestNonce).toHaveBeenCalledTimes(1);
    expect(useStepsStore.getState().cloudProjectNumber).toBe(42);
  });

  test('on an iPhone the token is an App Attest assertion, asked for with no Play project', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'ios');
    afterThisTest(() => os.restore());
    mockActivityApi.ingest
      .mockRejectedValueOnce(
        new ApiError(
          'forbidden',
          'Fresh integrity check needed.',
          403,
          null,
          'INTEGRITY_REQUIRED',
        ),
      )
      .mockResolvedValueOnce(ingested(500));

    await startStepSession(PROFILE);
    await settle();

    expect(tracker.requestIntegrityToken).toHaveBeenCalledWith({
      requestHash: 'abc123',
    });
    expect(mockActivityApi.ingest).toHaveBeenLastCalledWith(
      {
        date: today,
        snapshot: SIGNATURE,
        integrity: { token: 'mock-integrity-token' },
      },
      { idempotencyKey: expect.any(String) },
    );
  });

  test('attests again, once, when the server has no key on file', async () => {
    useStepsStore.setState({ ownerId: 'user_a', attestedDeviceId: 'dev_1' });
    tracker.hasAttestationKey.mockResolvedValue(true);
    mockActivityApi.ingest
      .mockRejectedValueOnce(
        new ApiError('forbidden', 'Attest.', 403, null, 'ATTESTATION_REQUIRED'),
      )
      .mockResolvedValueOnce(ingested(500));

    await startStepSession(PROFILE);
    await settle();

    expect(tracker.attestDevice).toHaveBeenCalledTimes(1);
    expect(mockActivityApi.ingestNonce).toHaveBeenCalledTimes(2);
    expect(useStepsStore.getState().queue).toEqual([]);
  });

  test('attests again when the server cannot verify the signature, and the day still goes', async () => {
    useStepsStore.setState({ ownerId: 'user_a', attestedDeviceId: 'dev_1' });
    tracker.hasAttestationKey.mockResolvedValue(true);
    mockActivityApi.ingest
      .mockRejectedValueOnce(
        new ApiError(
          'validation',
          'That step snapshot could not be verified.',
          422,
          null,
          'SNAPSHOT_SIGNATURE_INVALID',
        ),
      )
      .mockResolvedValueOnce(ingested(500));

    await startStepSession(PROFILE);
    await settle();

    // This install's key and the server's copy of it had parted ways. That
    // is mended by attesting, not by throwing the day away.
    expect(tracker.attestDevice).toHaveBeenCalledTimes(1);
    expect(useStepsStore.getState().synced[today]).toMatchObject({
      steps: 500,
    });
    expect(useStepsStore.getState().refused[today]).toBeUndefined();
  });

  test('keeps the day queued when the network is down', async () => {
    mockActivityApi.ingestNonce.mockRejectedValue(
      new ApiError(
        'network',
        'No connection. Check your internet and try again.',
      ),
    );

    await startStepSession(PROFILE);
    await settle();

    const state = useStepsStore.getState();
    expect(state.queue).toContain(today);
    expect(state.syncStatus).toBe('failed');
    expect(state.syncError).toBe(
      'No connection. Check your internet and try again.',
    );
  });

  test('drops a day the server refuses outright', async () => {
    mockActivityApi.ingest.mockRejectedValue(
      new ApiError(
        'validation',
        'That day can no longer be synced.',
        422,
        null,
        'SNAPSHOT_DATE_OUT_OF_RANGE',
      ),
    );

    await startStepSession(PROFILE);
    await settle();

    expect(useStepsStore.getState().queue).toEqual([]);
    expect(useStepsStore.getState().synced[today]).toBeUndefined();
  });

  test('does not send a day the server already has', async () => {
    useStepsStore.setState({
      ownerId: 'user_a',
      attestedDeviceId: 'dev_1',
      synced: {
        [today]: {
          steps: 500,
          recoveredSteps: 0,
          suspectSteps: 0,
          at: Date.now() - 60_000,
        },
      },
    });

    await startStepSession(PROFILE);
    await settle();

    expect(mockActivityApi.ingest).not.toHaveBeenCalled();
    expect(useStepsStore.getState().queue).toEqual([]);
  });

  test('leaving the app sends what has been walked since the last sync', async () => {
    useStepsStore.setState({
      ownerId: 'user_a',
      attestedDeviceId: 'dev_1',
      synced: {
        [today]: {
          steps: 500,
          recoveredSteps: 0,
          suspectSteps: 0,
          at: Date.now(),
        },
      },
    });
    tracker.hasAttestationKey.mockResolvedValue(true);

    await startStepSession(PROFILE);
    await settle();
    // Nothing yet: the server already has the 500 it was last sent.
    expect(mockActivityApi.ingest).not.toHaveBeenCalled();

    tracker.getStepsForDate.mockImplementation(async (date: string) =>
      day(date, date === today ? 900 : 0),
    );
    const [, onChange] = (
      AppState.addEventListener as jest.Mock
    ).mock.calls.find(([event]) => event === 'change')!;
    onChange('background');
    await settle();

    // Sent, and sent past the gap normally kept between syncs of today: the
    // next trigger may be hours or days away.
    expect(mockActivityApi.ingest).toHaveBeenCalledTimes(1);
    expect(mockActivityApi.ingest.mock.calls[0][0].date).toBe(today);
  });

  test('shows the other phones’ steps on top of this phone’s: the server’s day less what this phone sent (D-53)', async () => {
    // 629 walked on another phone; this one counted 72, and once it is in
    // the server's day is both.
    mockActivityApi.weekly.mockImplementation(async () => {
      const steps = mockActivityApi.ingest.mock.calls.length > 0 ? 701 : 629;
      return [{ ...ingested(0).day, date: today, steps, verifiedSteps: steps }];
    });
    tracker.getStepsForDate.mockImplementation(async (date: string) =>
      day(date, date === today ? 72 : 0),
    );
    mockActivityApi.ingest.mockResolvedValue(ingested(701));

    await startStepSession(PROFILE);
    await settle();

    // Before this phone has sent anything, all of the server's day is the
    // other phones'; once it has, the rest is.
    expect(tracker.setOtherDevicesSteps).toHaveBeenCalledWith(today, 629);
    expect(tracker.setOtherDevicesSteps).toHaveBeenLastCalledWith(today, 629);
    expect(mockActivityApi.ingest).toHaveBeenCalledTimes(1);
    expect(useStepsStore.getState().serverDays[today]?.steps).toBe(701);
  });

  test('takes the server’s word for what of the day is this phone’s: a walk on the day the install signed in stays on top of the day it joined (D-134)', async () => {
    // Another install walked 689 before this one signed in; this one has
    // counted 326 since and sent none of it. Reckoned from the phone alone,
    // the 326 read as part of the 689, the other phones' share came out at
    // 363, and the notification fell from 1,015 to 689 on the next open.
    const counted = mockSnapshot({ date: today, steps: 326 });
    tracker.initialize.mockResolvedValueOnce(counted);
    const original = tracker.getTodaySteps.getMockImplementation();
    tracker.getTodaySteps.mockResolvedValue(counted);
    afterThisTest(() => tracker.getTodaySteps.mockImplementation(original));
    tracker.getStepsForDate.mockImplementation(async (date: string) =>
      day(date, date === today ? 326 : 0),
    );
    mockActivityApi.weekly.mockImplementation(async () => {
      const sent = mockActivityApi.ingest.mock.calls.length > 0;
      return [
        {
          ...ingested(0).day,
          date: today,
          steps: sent ? 920 : 689,
          verifiedSteps: sent ? 920 : 689,
          ownSteps: sent ? 231 : 0,
        },
      ];
    });
    // The server takes 231 of the 326; the day is the two installs' added.
    mockActivityApi.ingest.mockResolvedValue({
      ...ingested(920),
      day: { ...ingested(920).day, ownSteps: 231 },
    });

    await startStepSession(PROFILE);
    await settle();

    // Before the sync and after it, all of the 689 is the other install's.
    expect(
      tracker.setOtherDevicesSteps.mock.calls.map(([, steps]) => steps),
    ).toEqual([689]);
    expect(mockActivityApi.ingest).toHaveBeenCalledTimes(1);
    expect(useStepsStore.getState().synced[today]?.serverSteps).toBe(231);
  });

  test('sends a day again when a watch’s steps reach Health Connect, though the phone’s own count has not moved', async () => {
    useStepsStore.setState({
      ownerId: 'user_a',
      attestedDeviceId: 'dev_1',
      synced: {
        [today]: {
          steps: 500,
          recoveredSteps: 0,
          suspectSteps: 0,
          externalSteps: 300,
          at: Date.now() - 600_000,
        },
      },
    });
    // Google Fit has caught up with the watch; the phone still counted more.
    tracker.getStepsForDate.mockImplementation(async (date: string) => ({
      ...day(date, date === today ? 500 : 0),
      stepSource: { externalSteps: date === today ? 450 : 0 },
    }));

    await startStepSession(PROFILE);
    await settle();

    expect(mockActivityApi.ingest).toHaveBeenCalledTimes(1);
    expect(useStepsStore.getState().synced[today]?.externalSteps).toBe(450);
  });

  test('never sends an old day the server would refuse', async () => {
    useStepsStore.setState({
      ownerId: 'user_a',
      queue: [addDays(today, -9)],
    });

    await startStepSession(PROFILE);
    await settle();

    expect(tracker.getStepsForDate).not.toHaveBeenCalledWith(
      addDays(today, -9),
    );
    expect(useStepsStore.getState().queue).not.toContain(addDays(today, -9));
  });
});

describe('who the phone counts for', () => {
  /** The instant the tracker was told to count from, if it was. */
  const countedFrom = () =>
    tracker.setCountFrom.mock.calls.at(-1)?.[0] as number | undefined;

  test('another account signing in gets a clean phone, counted from now, and its own choice', async () => {
    useStepsStore.setState({
      ownerId: 'user_b',
      trackingWanted: true,
      queue: [today],
    });
    tracker.getTrackingState.mockResolvedValueOnce('running');
    const before = Date.now();

    await startStepSession(PROFILE);

    expect(tracker.stopTracking).toHaveBeenCalled();
    // The last account's days, and its other phones' steps with them (2.7).
    expect(tracker.clearHistory).toHaveBeenCalled();
    // Today starts over from the sign-in: nothing before it counts (D-56).
    expect(countedFrom()).toBeGreaterThanOrEqual(before);
    expect(tracker.resetToday).not.toHaveBeenCalled();
    const state = useStepsStore.getState();
    expect(state.ownerId).toBe('user_a');
    expect(state.countingFrom).toBe(countedFrom());
    expect(state.trackingWanted).toBe(false);
    expect(tracker.startTracking).not.toHaveBeenCalled();
  });

  test('the first account on a phone counts from its sign-in too', async () => {
    const before = Date.now();
    await startStepSession(PROFILE);

    expect(countedFrom()).toBeGreaterThanOrEqual(before);
    expect(tracker.clearHistory).not.toHaveBeenCalled();
  });

  test('a tracker that cannot be told still starts the next account on a clean today', async () => {
    useStepsStore.setState({ ownerId: 'user_b' });
    tracker.setCountFrom.mockRejectedValueOnce(new Error('not in this build'));

    await startStepSession(PROFILE);

    expect(tracker.resetToday).toHaveBeenCalled();
    expect(useStepsStore.getState().ownerId).toBe('user_a');
  });

  test('a launch with the session still there changes nothing', async () => {
    useStepsStore.setState({ ownerId: 'user_a', trackingWanted: true });
    tracker.getTrackingState.mockResolvedValue('stopped');

    await startStepSession(PROFILE);

    expect(tracker.clearHistory).not.toHaveBeenCalled();
    expect(tracker.setCountFrom).not.toHaveBeenCalled();
    expect(tracker.startTracking).toHaveBeenCalled();
  });

  test('back after a sign-out on an earlier day, today counts from the sign-in', async () => {
    useStepsStore.setState({
      ownerId: 'user_a',
      trackingWanted: true,
      signedOutAt: Date.now() - 36 * 3_600_000,
    });
    const before = Date.now();

    await startStepSession(PROFILE);

    expect(countedFrom()).toBeGreaterThanOrEqual(before);
    expect(tracker.clearHistory).not.toHaveBeenCalled();
    expect(useStepsStore.getState().signedOutAt).toBeNull();
  });

  test('back after a sign-out earlier today, the morning stays: counting carries on', async () => {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    useStepsStore.setState({
      ownerId: 'user_a',
      trackingWanted: true,
      // Signed out earlier today — whatever the clock says now.
      signedOutAt: Math.max(midnight.getTime(), Date.now() - 60_000),
    });

    await startStepSession(PROFILE);

    expect(tracker.setCountFrom).not.toHaveBeenCalled();
    expect(useStepsStore.getState().signedOutAt).toBeNull();
  });

  test('signing out stops counting, remembers it was on, and when', async () => {
    useStepsStore.setState({ ownerId: 'user_a', trackingWanted: true });
    await startStepSession(PROFILE);
    tracker.getTrackingState.mockResolvedValue('running');
    const before = Date.now();

    await stopStepsForSignOut();

    expect(tracker.stopTracking).toHaveBeenCalled();
    const state = useStepsStore.getState();
    expect(state.trackingWanted).toBe(true);
    expect(state.signedOutAt).toBeGreaterThanOrEqual(before);
    expect(tracker.setOtherDevicesSteps).toHaveBeenLastCalledWith(today, 0);
  });
});

describe('a session that was lost, not signed out of (D-147)', () => {
  const HOUR = 3_600_000;
  const lost = (hoursAgo: number) =>
    useStepsStore.setState({
      ownerId: 'user_a',
      trackingWanted: true,
      sessionLostAt: Date.now() - hoursAgo * HOUR,
    });

  beforeEach(() => {
    tracker.getTrackingState.mockResolvedValue('running');
  });

  test('counting goes on, and the notification asks them to sign in', async () => {
    useStepsStore.setState({ ownerId: 'user_a', trackingWanted: true });
    const before = Date.now();

    await keepCountingForLostSession();

    expect(tracker.stopTracking).not.toHaveBeenCalled();
    expect(tracker.updateConfig).toHaveBeenCalledWith({
      notificationText: 'Sign in to save your steps',
    });
    const state = useStepsStore.getState();
    expect(state.sessionLostAt).toBeGreaterThanOrEqual(before);
    expect(state.signedOutAt).toBeNull();
  });

  test('the three days run from the first time, not from the last launch', async () => {
    lost(50);
    const since = useStepsStore.getState().sessionLostAt;

    await keepCountingForLostSession();

    expect(useStepsStore.getState().sessionLostAt).toBe(since);
    expect(tracker.stopTracking).not.toHaveBeenCalled();
    // Said once: every change of config is written to the integrity log.
    expect(tracker.updateConfig).not.toHaveBeenCalled();
  });

  test('nobody back in three days is a sign-out like any other', async () => {
    lost(73);

    await keepCountingForLostSession();

    expect(tracker.stopTracking).toHaveBeenCalled();
    const state = useStepsStore.getState();
    expect(state.sessionLostAt).toBeNull();
    expect(state.signedOutAt).not.toBeNull();
  });

  test('a phone signed out on purpose is not counted on for', async () => {
    const signedOutAt = Date.now() - HOUR;
    useStepsStore.setState({ ownerId: 'user_a', signedOutAt });

    await keepCountingForLostSession();

    expect(tracker.stopTracking).toHaveBeenCalled();
    expect(useStepsStore.getState().sessionLostAt).toBeNull();
    // A launch is not a sign-out: the stamp stays where it was (D-56).
    expect(useStepsStore.getState().signedOutAt).toBe(signedOutAt);
  });

  test('a real sign-out afterwards ends it', async () => {
    lost(1);
    await stopStepsForSignOut();
    expect(useStepsStore.getState().sessionLostAt).toBeNull();
  });

  test('the same member back — the next day too — keeps every step, and sends them', async () => {
    lost(30);
    tracker.getStepsForDate.mockImplementation(async (date: string) =>
      day(date, date === today ? 2000 : 0),
    );

    await startStepSession(PROFILE);
    await settle();

    expect(tracker.setCountFrom).not.toHaveBeenCalled();
    expect(tracker.clearHistory).not.toHaveBeenCalled();
    expect(tracker.stopTracking).not.toHaveBeenCalled();
    expect(useStepsStore.getState().sessionLostAt).toBeNull();
    expect(mockActivityApi.ingest).toHaveBeenCalledTimes(1);
    // And the notification is back to its own words.
    expect(tracker.initialize.mock.calls[0][0].notificationText).toContain(
      '{distance}',
    );
  });

  test('somebody else signing in still gets a clean phone', async () => {
    lost(1);

    await startStepSession({ ...PROFILE, userId: 'user_b' });

    expect(tracker.clearHistory).toHaveBeenCalled();
    expect(useStepsStore.getState()).toMatchObject({
      ownerId: 'user_b',
      sessionLostAt: null,
    });
  });

  describe('found out with the app closed', () => {
    beforeEach(() => {
      useStepsStore.setState({ ownerId: 'user_a', trackingWanted: true });
    });

    test('no sign-in left: counts on, and asks the server for nothing', async () => {
      mockSecureStorage.readTokens.mockResolvedValue(null);

      await expect(syncStepsInBackground()).resolves.toBe('signed_out');

      expect(mockActivityApi.ingestNonce).not.toHaveBeenCalled();
      expect(tracker.stopTracking).not.toHaveBeenCalled();
      expect(useStepsStore.getState().sessionLostAt).not.toBeNull();
    });

    test('the daily run is what stops it when the app is never opened', async () => {
      lost(73);
      mockSecureStorage.readTokens.mockResolvedValue(null);

      await expect(syncStepsInBackground()).resolves.toBe('signed_out');

      expect(tracker.stopTracking).toHaveBeenCalled();
    });

    test('a Keychain that failed to answer is not a lost sign-in', async () => {
      mockSecureStorage.readTokens.mockResolvedValue(null);
      noteTokenReadProblem('keychain_error', new Error('locked'));

      await syncStepsInBackground();

      expect(useStepsStore.getState().sessionLostAt).toBeNull();
      expect(tracker.updateConfig).not.toHaveBeenCalled();
    });

    test.each([
      ['refused on this run: counts on', false],
      ['ended on purpose from another phone: stops', true],
    ])('%s', async (_, countingStopped) => {
      mockActivityApi.ingestNonce.mockImplementation(async () => {
        // What the API client does when the server turns the refresh away.
        mockSecureStorage.readTokens.mockResolvedValue(null);
        mockRefusal.last = { countingStopped };
        throw new ApiError('unauthorized', 'Please sign in again.', 401);
      });

      await expect(syncStepsInBackground()).resolves.toBe('signed_out');

      const state = useStepsStore.getState();
      expect(state.signedOutAt === null).toBe(!countingStopped);
      expect(state.sessionLostAt === null).toBe(countingStopped);
      expect(tracker.stopTracking).toHaveBeenCalledTimes(countingStopped ? 1 : 0);
    });
  });
});

describe('writing to Health Connect (D-57)', () => {
  test('asks for what Vokve uses, writing included, and keeps the answer', async () => {
    const status = { canWriteSteps: true, undeclaredPermissions: [] };
    tracker.requestHealthConnectPermissions.mockResolvedValueOnce(status);

    await expect(allowHealthConnectWrites()).resolves.toBe(status);

    expect(useStepsStore.getState().healthConnect).toBe(status);
  });
});

describe('the permission screens’ ask (D-54)', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(34);
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('asks for physical activity alone, and starts counting', async () => {
    const request = jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
    await startStepSession(PROFILE);

    expect(await enableStepCounting()).toBe('started');

    expect(request).toHaveBeenCalledWith(
      PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION,
    );
    // Notifications have a screen of their own: the tracker's combined ask is not used.
    expect(tracker.requestPermissions).not.toHaveBeenCalled();
    expect(tracker.startTracking).toHaveBeenCalledTimes(1);
    expect(useStepsStore.getState().trackingWanted).toBe(true);
  });

  test('allowed before the session is up, counting starts with it', async () => {
    jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);

    expect(await enableStepCounting()).toBe('started');
    expect(tracker.startTracking).not.toHaveBeenCalled();

    // The session that follows the sign-in: a first one on this phone.
    await startStepSession(PROFILE);
    await settle();

    expect(tracker.startTracking).toHaveBeenCalledTimes(1);
    expect(useStepsStore.getState().trackingWanted).toBe(true);
  });

  test('a refusal leaves counting off', async () => {
    jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);
    await startStepSession(PROFILE);

    expect(await enableStepCounting()).toBe('permission_denied');
    expect(tracker.startTracking).not.toHaveBeenCalled();
  });
});

describe('the headless sync behind the server’s silent push (A28)', () => {
  test('sends the day with no session, no screen and no initialize()', async () => {
    // What a phone that has been counting with the app closed looks like:
    // the store is hydrated from MMKV, and nothing has been started.
    useStepsStore.setState({ ownerId: PROFILE.userId });

    await expect(syncStepsInBackground()).resolves.toBe('sent');

    expect(mockActivityApi.ingest).toHaveBeenCalledTimes(1);
    expect(mockActivityApi.ingest.mock.calls[0][0]).toMatchObject({
      date: today,
      snapshot: SIGNATURE,
    });
    // The tracker reads on the config it already holds; a headless pass that
    // initialised it would be pushing a config nobody has loaded.
    expect(tracker.initialize).not.toHaveBeenCalled();
    expect(useStepsStore.getState().synced[today]?.steps).toBe(500);
  });

  test('a phone that was closed for days sends every day the window still owes', async () => {
    // Walked on three past days and today; nothing on the rest. The events
    // that used to queue a past day — `dayChanged`, `historyBackfilled` —
    // only fire while a React instance is alive, so a phone that was shut
    // has nobody to have queued them.
    const walked = [addDays(today, -3), addDays(today, -2), addDays(today, -1)];
    tracker.getStepsForDate.mockImplementation(async (date: string) =>
      day(date, date === today ? 500 : walked.includes(date) ? 900 : 0),
    );
    useStepsStore.setState({ ownerId: PROFILE.userId });

    await syncStepsInBackground();

    // Oldest first, and the empty days cost a local read rather than a request.
    expect(mockActivityApi.ingest.mock.calls.map(call => call[0].date)).toEqual(
      [...walked, today],
    );
    expect(useStepsStore.getState().queue).toEqual([]);
  });

  test('a day left queued from before goes up with the rest', async () => {
    const yesterday = addDays(today, -1);
    tracker.getStepsForDate.mockImplementation(async (date: string) =>
      day(date, date === today || date === yesterday ? 500 : 0),
    );
    useStepsStore.setState({ ownerId: PROFILE.userId, queue: [yesterday] });

    await syncStepsInBackground();

    expect(mockActivityApi.ingest.mock.calls.map(call => call[0].date)).toEqual(
      [yesterday, today],
    );
    expect(useStepsStore.getState().queue).toEqual([]);
  });

  test('a day the server refuses outright is not offered again with the same numbers', async () => {
    const stale = addDays(today, -4);
    tracker.getStepsForDate.mockImplementation(async (date: string) =>
      day(date, date === stale ? 700 : date === today ? 500 : 0),
    );
    mockActivityApi.ingest.mockImplementation(
      async ({ date }: { date: string }) => {
        if (date === stale) {
          throw new ApiError('validation', 'That day can no longer be synced.');
        }
        return ingested(500);
      },
    );
    useStepsStore.setState({ ownerId: PROFILE.userId });

    await syncStepsInBackground();
    expect(
      mockActivityApi.ingest.mock.calls.map(call => call[0].date),
    ).toContain(stale);
    expect(useStepsStore.getState().refused[stale]).toMatchObject({
      steps: 700,
    });

    // The window offers it again on every pass; the refusal is what stops it.
    mockActivityApi.ingest.mockClear();
    await syncStepsInBackground();
    expect(
      mockActivityApi.ingest.mock.calls.map(call => call[0].date),
    ).not.toContain(stale);

    // Unless its count has moved since, which the refusal says nothing about.
    tracker.getStepsForDate.mockImplementation(async (date: string) =>
      day(date, date === stale ? 1200 : date === today ? 500 : 0),
    );
    mockActivityApi.ingest.mockClear();
    await syncStepsInBackground();
    expect(
      mockActivityApi.ingest.mock.calls.map(call => call[0].date),
    ).toContain(stale);
  });

  test('a day refused yesterday is offered once more today', async () => {
    const stale = addDays(today, -4);
    tracker.getStepsForDate.mockImplementation(async (date: string) =>
      day(date, date === stale ? 700 : date === today ? 500 : 0),
    );
    useStepsStore.setState({
      ownerId: PROFILE.userId,
      refused: {
        [stale]: {
          steps: 700,
          recoveredSteps: 0,
          suspectSteps: 0,
          externalSteps: 0,
          at: Date.now() - 21 * 3_600_000,
        },
      },
    });

    await syncStepsInBackground();

    // A refusal is not always permanent — the window may have been widened
    // since, a clock may have been wrong, a key may have been replaced — so
    // the same numbers get one try a day rather than none ever again.
    expect(
      mockActivityApi.ingest.mock.calls.map(call => call[0].date),
    ).toContain(stale);
  });

  test('a phone nobody is signed in on sends nothing', async () => {
    await expect(syncStepsInBackground()).resolves.toBe('no_owner');
    expect(mockActivityApi.ingest).not.toHaveBeenCalled();
  });

  test('a phone whose account has signed out sends nothing', async () => {
    // The days stay for the same account coming back, but there are no
    // tokens left to send them with.
    useStepsStore.setState({
      ownerId: PROFILE.userId,
      signedOutAt: Date.now(),
    });

    await expect(syncStepsInBackground()).resolves.toBe('signed_out');
    expect(mockActivityApi.ingest).not.toHaveBeenCalled();
  });

  test('the daily worker runs the same sync, and never throws at the OS', async () => {
    useStepsStore.setState({ ownerId: PROFILE.userId });

    await expect(runStepSyncTask()).resolves.toBeUndefined();
    expect(mockActivityApi.ingest).toHaveBeenCalled();

    // A failure is logged, not rejected: a headless task that rejects is
    // counted against the app by the OS, and there is nobody to tell.
    mockActivityApi.ingest.mockRejectedValue(new Error('boom'));
    useStepsStore.setState({ synced: {}, queue: [] });
    await expect(runStepSyncTask()).resolves.toBeUndefined();
  });

  test('two triggers landing together do not cut each other short', async () => {
    const yesterday = addDays(today, -1);
    tracker.getStepsForDate.mockImplementation(async (date: string) =>
      day(date, date === today || date === yesterday ? 500 : 0),
    );
    useStepsStore.setState({ ownerId: PROFILE.userId });

    // The push and the daily worker, at the same moment.
    await Promise.all([syncStepsInBackground(), syncStepsInBackground()]);

    // Both days still went up — the first to finish did not clear the owner
    // the second was sending under.
    expect(
      mockActivityApi.ingest.mock.calls.map(call => call[0].date).sort(),
    ).toEqual([yesterday, today]);
    expect(useStepsStore.getState().queue).toEqual([]);
  });

  test('with the app running, the session sends them instead', async () => {
    await startStepSession(PROFILE);
    await settle();
    jest.clearAllMocks();

    await expect(syncStepsInBackground()).resolves.toBe('session');
  });
});
