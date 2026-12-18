/**
 * Sign-outs only the phone can see (D-146): the Keychain or Keystore losing
 * or failing to read the saved sign-in, and a sign-out the server never
 * heard. Kept on the phone and sent once somebody is signed in again.
 *
 * @format
 */

const mockAuthApi = {
  signIn: jest.fn(),
  signOut: jest.fn().mockResolvedValue({ ok: true }),
};
const mockUserApi = {
  me: jest.fn(),
  reportSessionEnds: jest.fn().mockResolvedValue({ accepted: 1 }),
};
const mockDeviceApi = { register: jest.fn() };
jest.mock('../src/services/api/endpoints', () => ({
  authApi: mockAuthApi,
  userApi: mockUserApi,
  deviceApi: mockDeviceApi,
  walletApi: {
    get: jest.fn().mockRejectedValue(new Error('no wallet in test')),
    transactions: jest.fn().mockRejectedValue(new Error('no wallet in test')),
    earnRules: jest.fn(),
  },
  workoutApi: {},
  activityApi: {},
}));

const mockSecureStorage = {
  readTokens: jest.fn(),
  saveTokens: jest.fn().mockResolvedValue(undefined),
  clearTokens: jest.fn().mockResolvedValue(undefined),
  readUser: jest.fn().mockResolvedValue(null),
  saveUser: jest.fn().mockResolvedValue(undefined),
  clearUser: jest.fn().mockResolvedValue(undefined),
};
jest.mock('../src/services/secureStorage', () => ({ secureStorage: mockSecureStorage }));

jest.mock('../src/services/steps', () => ({
  stopStepsForSignOut: jest.fn().mockResolvedValue(undefined),
  keepCountingForLostSession: jest.fn().mockResolvedValue(undefined),
  flushStepsForSignOut: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../src/services/notifications', () => ({ cancelHydrationReminders: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../src/services/push', () => ({
  registerForPush: jest.fn(),
  unregisterFromPush: jest.fn().mockResolvedValue(undefined),
}));

const mockExpiry: { handler: ((cause: 'refused' | 'no_tokens') => void) | null } = { handler: null };
jest.mock('../src/services/api/client', () => ({
  ...jest.requireActual('../src/services/api/client'),
  setOnSessionExpired: (handler: ((cause: 'refused' | 'no_tokens') => void) | null) => {
    mockExpiry.handler = handler;
  },
}));

const { useAuthStore } = require('../src/stores/authStore') as typeof import('../src/stores/authStore');
const { getMMKV } = require('../src/stores') as typeof import('../src/stores');
const { clearTokenReadProblem, noteTokenReadProblem } =
  require('../src/services/tokenReadProblem') as typeof import('../src/services/tokenReadProblem');
const { markSignedIn, sendSessionEndReports, signedInOwner } =
  require('../src/services/sessionEnds') as typeof import('../src/services/sessionEnds');

const TOKENS = { accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 60_000 };
const USER = { id: 'usr_1', name: 'Asha', profileCompletedAt: '2026-12-01T00:00:00.000Z' };

const queued = () => JSON.parse(getMMKV().getString('vokve.session.endReports') ?? '[]') as Array<{ reason: string; userId: string; detail: string | null }>;

beforeEach(() => {
  jest.clearAllMocks();
  getMMKV().remove('vokve.session.endReports');
  getMMKV().remove('vokve.session.owner');
  clearTokenReadProblem();
  mockDeviceApi.register.mockResolvedValue({ deviceId: 'dev_1', trustTier: 'normal', mustUpgrade: false, minVersion: '1.0.0' });
  mockUserApi.reportSessionEnds.mockResolvedValue({ accepted: 1 });
  useAuthStore.setState({ status: 'idle', user: null, isSubmitting: false, error: null, notice: null });
});

describe('a launch that finds no saved sign-in', () => {
  test('on a phone that believed somebody was signed in, notes it as missing', async () => {
    markSignedIn('usr_1');
    mockSecureStorage.readTokens.mockResolvedValue(null);

    await useAuthStore.getState().hydrate();

    expect(useAuthStore.getState().status).toBe('signed_out');
    expect(queued()).toEqual([expect.objectContaining({ reason: 'tokens_missing', userId: 'usr_1' })]);
    expect(signedInOwner()).toBeNull();
  });

  test('says when the Keychain failed, and keeps the mark for the next launch', async () => {
    markSignedIn('usr_1');
    mockSecureStorage.readTokens.mockResolvedValue(null);
    noteTokenReadProblem('keychain_error', new Error('KeyStoreException: Could not decrypt'));

    await useAuthStore.getState().hydrate();

    expect(queued()).toEqual([
      expect.objectContaining({ reason: 'keychain_error', detail: 'Error: KeyStoreException: Could not decrypt' }),
    ]);
    expect(signedInOwner()).toBe('usr_1');
  });

  test('on a phone nobody was signed in on, notes nothing', async () => {
    mockSecureStorage.readTokens.mockResolvedValue(null);
    await useAuthStore.getState().hydrate();
    expect(queued()).toEqual([]);
  });
});

describe('a sign-out', () => {
  test('tells the server why, and leaves nothing to report', async () => {
    useAuthStore.setState({ status: 'authenticated', user: USER as never });
    markSignedIn('usr_1');

    await useAuthStore.getState().signOut(undefined, { screen: 'account' });

    expect(mockAuthApi.signOut).toHaveBeenCalledWith({ screen: 'account' });
    expect(queued()).toEqual([]);
    expect(signedInOwner()).toBeNull();
  });

  test('the server never heard is kept, to be told later', async () => {
    useAuthStore.setState({ status: 'authenticated', user: USER as never });
    mockAuthApi.signOut.mockRejectedValueOnce(new Error('offline'));

    await useAuthStore.getState().signOut(undefined, { screen: 'connection_screen' });

    expect(queued()).toEqual([
      expect.objectContaining({ reason: 'signed_out_offline', userId: 'usr_1', detail: 'connection_screen' }),
    ]);
  });
});

test('a session the phone lost mid-way (no tokens left to refresh with) is noted', async () => {
  useAuthStore.setState({ status: 'authenticated', user: USER as never });
  markSignedIn('usr_1');
  mockExpiry.handler?.('no_tokens');
  expect(queued()).toEqual([expect.objectContaining({ reason: 'tokens_missing' })]);
});

test('a refusal is the server’s to log, not the phone’s', async () => {
  useAuthStore.setState({ status: 'authenticated', user: USER as never });
  markSignedIn('usr_1');
  mockExpiry.handler?.('refused');
  expect(queued()).toEqual([]);
});

describe('sending', () => {
  test('goes once somebody is signed in, and clears what got through', async () => {
    markSignedIn('usr_1');
    mockSecureStorage.readTokens.mockResolvedValueOnce(null);
    await useAuthStore.getState().hydrate();
    expect(queued()).toHaveLength(1);

    mockSecureStorage.readTokens.mockResolvedValue(TOKENS);
    mockUserApi.me.mockResolvedValue(USER);
    await useAuthStore.getState().hydrate();
    await sendSessionEndReports();

    expect(mockUserApi.reportSessionEnds).toHaveBeenCalledWith([
      expect.objectContaining({ reason: 'tokens_missing', userId: 'usr_1' }),
    ]);
    expect(queued()).toEqual([]);
    // And the phone now knows who is signed in again.
    expect(signedInOwner()).toBe('usr_1');
  });

  test('keeps a report that did not get through', async () => {
    markSignedIn('usr_1');
    mockSecureStorage.readTokens.mockResolvedValueOnce(null);
    await useAuthStore.getState().hydrate();
    mockUserApi.reportSessionEnds.mockRejectedValueOnce(new Error('offline'));

    await sendSessionEndReports();

    expect(queued()).toHaveLength(1);
  });
});
