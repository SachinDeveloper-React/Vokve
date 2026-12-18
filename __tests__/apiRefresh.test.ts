/**
 * The one place a session can end without anybody asking: a 401 whose
 * refresh does not come back with tokens.
 *
 * It used to end there whatever the reason — and "the refresh request
 * failed" is mostly not the server refusing anything. A member whose access
 * token ran out while the train was in a tunnel was signed out for it, which
 * is the same mistake as putting a connection screen in front of a phone
 * that is holding the day's steps (`offlineSession.test.ts`). So the two
 * failures are told apart here, and only a refusal ends the session.
 *
 * @format
 */

import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { ApiError } from '../src/services/api/errors';

const mockSecureStorage = {
  readTokens: jest.fn(),
  saveTokens: jest.fn().mockResolvedValue(undefined),
  clearTokens: jest.fn().mockResolvedValue(undefined),
  readUser: jest.fn().mockResolvedValue(null),
  saveUser: jest.fn().mockResolvedValue(undefined),
  clearUser: jest.fn().mockResolvedValue(undefined),
};
jest.mock('../src/services/secureStorage', () => ({
  secureStorage: mockSecureStorage,
}));

// Required rather than imported: the client reads `secureStorage` the moment
// it is loaded, and a static import would load it before the mock above has
// been assigned.
const { apiClient, setOnSessionExpired, setRequestHeadersProvider } =
  require('../src/services/api/client') as typeof import('../src/services/api/client');

const TOKENS = { accessToken: 'old', refreshToken: 'r', expiresAt: Date.now() };
const FRESH = { accessToken: 'new', refreshToken: 'r2', expiresAt: Date.now() + 60_000 };

/** What the adapter answers, in order; anything after the list is a 200. */
let answers: Array<{ status: number; data?: unknown }> = [];
let sent: InternalAxiosRequestConfig[] = [];
const expired = jest.fn();

const refused = (status: number, config: InternalAxiosRequestConfig) =>
  new AxiosError('Refused', String(status), config, {}, {
    status,
    statusText: '',
    data: {},
    headers: {},
    config,
  });

beforeAll(() => {
  // A custom adapter has to settle the status itself: axios only applies
  // `validateStatus` inside the adapters it ships with.
  apiClient.defaults.adapter = async config => {
    sent.push(config);
    const answer = answers.shift() ?? { status: 200, data: {} };
    if (answer.status >= 400) {
      throw refused(answer.status, config);
    }
    return {
      data: answer.data ?? {},
      status: answer.status,
      statusText: '',
      headers: {},
      config,
    };
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  answers = [];
  sent = [];
  mockSecureStorage.readTokens.mockResolvedValue(TOKENS);
  // Storage as the real thing behaves: what the refresh saves is what the
  // request interceptor reads on the replay.
  mockSecureStorage.saveTokens.mockImplementation(async saved => {
    mockSecureStorage.readTokens.mockResolvedValue(saved);
  });
  setOnSessionExpired(expired);
});

afterEach(() => {
  jest.restoreAllMocks();
  setOnSessionExpired(null);
});

/**
 * What the bare `axios.post` behind the refresh answers — bare so it misses
 * the interceptors above. A factory, not a promise: a rejected promise built
 * before the call is an unhandled rejection until the client gets to it.
 */
const refreshAnswers = (answer: () => Promise<unknown>) =>
  jest.spyOn(axios, 'post').mockImplementation(answer as never);

test('a refreshed session replays the request with the new token', async () => {
  answers = [{ status: 401 }, { status: 200, data: { ok: true } }];
  refreshAnswers(() => Promise.resolve({ data: FRESH }));

  const response = await apiClient.get('/me');

  expect(response.data).toEqual({ ok: true });
  expect(sent[1].headers.Authorization).toBe('Bearer new');
  expect(mockSecureStorage.saveTokens).toHaveBeenCalledWith(FRESH);
  expect(expired).not.toHaveBeenCalled();
});

/** The server's own refusal: it always says why, in its error body. */
const serverRefusal = (status: number) => {
  const config = { headers: {} } as InternalAxiosRequestConfig;
  return new AxiosError('Refused', String(status), config, {}, {
    status,
    statusText: '',
    data: { error: { code: 'UNAUTHORIZED', message: 'Please sign in again.', details: null } },
    headers: {},
    config,
  });
};

/** A page from something in front of the server — a firewall, a proxy, a portal. */
const pageRefusal = (status: number) => {
  const config = { headers: {} } as InternalAxiosRequestConfig;
  return new AxiosError('Refused', String(status), config, {}, {
    status,
    statusText: '',
    data: '<html>Access denied</html>',
    headers: {},
    config,
  });
};

const timeout = () =>
  new AxiosError('timeout', 'ECONNABORTED', { headers: {} } as InternalAxiosRequestConfig);

test('a refresh the server refuses ends the session', async () => {
  answers = [{ status: 401 }];
  refreshAnswers(() => Promise.reject(serverRefusal(401)));

  await expect(apiClient.get('/me')).rejects.toBeInstanceOf(ApiError);

  expect(mockSecureStorage.clearTokens).toHaveBeenCalled();
  expect(expired).toHaveBeenCalled();
});

test('a refresh that never reached the server keeps it', async () => {
  answers = [{ status: 401 }];
  refreshAnswers(() =>
    Promise.reject(
      new AxiosError(
        'Network Error',
        'ERR_NETWORK',
        { headers: {} } as InternalAxiosRequestConfig,
      ),
    ),
  );

  // The caller still fails — there is nothing to show it — but the member is
  // not signed out on the way.
  await expect(apiClient.get('/me')).rejects.toBeInstanceOf(ApiError);

  expect(mockSecureStorage.clearTokens).not.toHaveBeenCalled();
  expect(expired).not.toHaveBeenCalled();
});

test('a captive portal answering the refresh keeps it too', async () => {
  answers = [{ status: 401 }];
  refreshAnswers(() =>
    Promise.resolve({ data: '<html>Sign in to WiFi</html>' }),
  );

  await expect(apiClient.get('/me')).rejects.toBeInstanceOf(ApiError);

  expect(mockSecureStorage.clearTokens).not.toHaveBeenCalled();
  expect(expired).not.toHaveBeenCalled();
});

test('a session with no tokens left at all is over', async () => {
  answers = [{ status: 401 }];
  mockSecureStorage.readTokens.mockResolvedValue(null);

  await expect(apiClient.get('/me')).rejects.toBeInstanceOf(ApiError);

  expect(expired).toHaveBeenCalled();
});

test('the refresh names the device, so the server can hold the token to it (RULES DV7)', async () => {
  setRequestHeadersProvider(() => ({ 'X-Vokve-Device-Id': 'dev_1', 'X-Vokve-Platform': 'android' }));
  answers = [{ status: 401 }, { status: 200, data: { ok: true } }];
  const post = refreshAnswers(() => Promise.resolve({ data: FRESH }));

  await apiClient.get('/me');

  expect(post).toHaveBeenCalledWith(
    expect.stringMatching(/\/auth\/refresh$/),
    { refreshToken: 'r' },
    expect.objectContaining({ headers: expect.objectContaining({ 'X-Vokve-Device-Id': 'dev_1' }) }),
  );
  setRequestHeadersProvider(() => ({}));
});

test('a refresh that timed out hands the caller the timeout, not the 401', async () => {
  // The launch reads a 401 as the server ending the session
  // (`authStore.hydrate`), so handing it on signed members out for a
  // connection that dropped between the first request and the refresh.
  answers = [{ status: 401 }];
  refreshAnswers(() => Promise.reject(timeout()));

  const failure = await apiClient.get('/devices/register').catch(error => error);

  expect(failure).toBeInstanceOf(ApiError);
  expect(failure.kind).toBe('timeout');
  expect(mockSecureStorage.clearTokens).not.toHaveBeenCalled();
  expect(expired).not.toHaveBeenCalled();
});

test('a refresh whose answer was lost is asked again at once, inside the server\'s grace', async () => {
  answers = [{ status: 401 }, { status: 200, data: { ok: true } }];
  const post = jest
    .spyOn(axios, 'post')
    .mockImplementationOnce((() => Promise.reject(timeout())) as never)
    .mockImplementationOnce((() => Promise.resolve({ data: FRESH })) as never);

  const response = await apiClient.get('/me');

  expect(response.data).toEqual({ ok: true });
  expect(post).toHaveBeenCalledTimes(2);
  // The same token both times: the server honours it for 30 s after it
  // rotated it, and only then reads it as stolen.
  expect(post.mock.calls[1][1]).toEqual({ refreshToken: 'r' });
  expect(sent[1].headers.Authorization).toBe('Bearer new');
  expect(expired).not.toHaveBeenCalled();
});

test('a refusal is not asked again', async () => {
  answers = [{ status: 401 }];
  const post = refreshAnswers(() => Promise.reject(serverRefusal(401)));

  await expect(apiClient.get('/me')).rejects.toBeInstanceOf(ApiError);

  expect(post).toHaveBeenCalledTimes(1);
});

test.each([401, 403, 404])(
  'a %i page from something in front of the server keeps the session',
  async status => {
    answers = [{ status: 401 }];
    refreshAnswers(() => Promise.reject(pageRefusal(status)));

    await expect(apiClient.get('/me')).rejects.toBeInstanceOf(ApiError);

    expect(mockSecureStorage.clearTokens).not.toHaveBeenCalled();
    expect(expired).not.toHaveBeenCalled();
  },
);

test('several requests that expire together share one refresh', async () => {
  answers = [{ status: 401 }, { status: 401 }, { status: 401 }];
  let answer: (value: unknown) => void = () => {};
  const post = refreshAnswers(() => new Promise(resolve => { answer = resolve; }));

  const all = Promise.all([apiClient.get('/a'), apiClient.get('/b'), apiClient.get('/c')]);
  await new Promise(resolve => setTimeout(resolve, 20));
  answer({ data: FRESH });
  await all;

  // One rotation: a second would retire the token the first just issued.
  expect(post).toHaveBeenCalledTimes(1);
  expect(expired).not.toHaveBeenCalled();
});

/**
 * The saved sign-in that could not be *read* (D-146). A background sync can
 * start before the phone is unlocked, or meet a Keystore that will not
 * decrypt this once; its request goes out with no token and comes back 401.
 * That used to read as "no tokens, so refused": the tokens it had just
 * failed to read were cleared, and the member found themselves signed out.
 */
describe('a saved sign-in that could not be read', () => {
  const { clearTokenReadProblem, noteTokenReadProblem } =
    require('../src/services/tokenReadProblem') as typeof import('../src/services/tokenReadProblem');

  afterEach(() => clearTokenReadProblem());

  test('is not a refusal: the tokens stay and the session is not ended', async () => {
    mockSecureStorage.readTokens.mockResolvedValue(null);
    noteTokenReadProblem('keychain_error', new Error('KeyStoreException: Could not decrypt'));
    answers = [{ status: 401 }];

    await expect(apiClient.get('/activity/sync')).rejects.toMatchObject({ kind: 'unknown' });
    expect(mockSecureStorage.clearTokens).not.toHaveBeenCalled();
    expect(expired).not.toHaveBeenCalled();
  });

  test('tokens that are simply gone still end it, and say so', async () => {
    mockSecureStorage.readTokens.mockResolvedValue(null);
    answers = [{ status: 401 }];

    await expect(apiClient.get('/me')).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(expired).toHaveBeenCalledWith('no_tokens', null);
  });

  test('a server refusal says it was the server', async () => {
    answers = [{ status: 401 }];
    refreshAnswers(() => Promise.reject(serverRefusal(401)));

    await expect(apiClient.get('/me')).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(expired).toHaveBeenCalledWith(
      'refused',
      expect.objectContaining({ code: 'UNAUTHORIZED', countingStopped: false }),
    );
  });
});
