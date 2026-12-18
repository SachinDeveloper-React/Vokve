import axios, {
  AxiosError,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from 'axios';
import { z } from 'zod';
import { config } from '../../constants/config';
import { authTokensSchema, type AuthTokens } from '../../types/models';
import { logger } from '../../utils/logger';
import { noteServerTime } from '../clock';
import { secureStorage } from '../secureStorage';
import { lastTokenReadProblem } from '../tokenReadProblem';
import { ApiError, toApiError } from './errors';

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retryCount?: number;
  _isRetryAfterRefresh?: boolean;
  _isRetryAfterDeviceRegister?: boolean;
}

/**
 * Why a session could not be recovered (D-146): the server refused the
 * refresh, or this phone had no saved sign-in left to refresh with.
 */
export type SessionExpiryCause = 'refused' | 'no_tokens';

/**
 * Called when the session cannot be recovered. The auth store registers itself
 * here rather than the client importing the store, which would be a cycle.
 */
type SessionExpiryHandler = (
  cause: SessionExpiryCause,
  refusal: ApiError | null,
) => void;
let onSessionExpired: SessionExpiryHandler | null = null;

export function setOnSessionExpired(handler: SessionExpiryHandler | null): void {
  onSessionExpired = handler;
}

/**
 * The server's last refusal of a refresh, for the headless step sync: the
 * auth store, which the handler above belongs to, is not loaded there.
 */
let sessionRefusal: ApiError | null = null;

export const lastSessionRefusal = (): ApiError | null => sessionRefusal;

/**
 * Called when the server retires this build (426). The app-status store
 * registers itself here, for the same no-cycle reason as above.
 */
let onUpgradeRequired: ((error: ApiError) => void) | null = null;

export function setOnUpgradeRequired(
  handler: ((error: ApiError) => void) | null,
): void {
  onUpgradeRequired = handler;
}

/**
 * Maintenance (RULES DV14), passed to the app-status store the moment the
 * server says it, for the same no-cycle reason: a request refused with 503
 * `MAINTENANCE` is the maintenance screen, and an answer carrying
 * `X-Vokve-Maintenance: bypass` is a tester's — the strip.
 */
export type MaintenanceSignal = { refused: ApiError } | { bypass: true };
let onMaintenance: ((signal: MaintenanceSignal) => void) | null = null;

export function setOnMaintenance(
  handler: ((signal: MaintenanceSignal) => void) | null,
): void {
  onMaintenance = handler;
}

/** Whether an answer was let through maintenance — the server says so on every one it lets a tester have. */
function noteMaintenanceBypass(headers: unknown): void {
  const value =
    headers && typeof headers === 'object'
      ? (headers as Record<string, unknown>)['x-vokve-maintenance']
      : undefined;
  if (value === 'bypass') {
    onMaintenance?.({ bypass: true });
  }
}

/**
 * The device module supplies these rather than being imported: it needs the
 * endpoints, the endpoints need this client, and this client needing the
 * device module would close the loop. Both are registered by `device.ts` at
 * import, and `index.js` imports it bare before anything else. That bare
 * import is what guarantees it: an ordinary `import { x }` from the auth
 * store is not enough, because Metro's inline requires delay the module
 * until `x` is first called — which, signed out, is after the first request.
 */
let requestHeadersProvider: () => Record<string, string> = () => ({});
let deviceReregistrar:
  | ((tokens: AuthTokens | null) => Promise<string | null>)
  | null = null;

export function setRequestHeadersProvider(
  provider: () => Record<string, string>,
): void {
  requestHeadersProvider = provider;
}

export function setDeviceReregistrar(
  handler: ((tokens: AuthTokens | null) => Promise<string | null>) | null,
): void {
  deviceReregistrar = handler;
}

export const apiClient: AxiosInstance = axios.create({
  baseURL: config.apiBaseUrl,
  timeout: config.requestTimeoutMs,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use(async requestConfig => {
  const tokens = await secureStorage.readTokens();
  if (tokens) {
    requestConfig.headers.Authorization = `Bearer ${tokens.accessToken}`;
  }
  // Device, version and timezone on every call (BACKEND.md §3.8): fraud,
  // support and the local-day boundary all start from these.
  for (const [name, value] of Object.entries(requestHeadersProvider())) {
    requestConfig.headers.set(name, value);
  }
  return requestConfig;
});

/**
 * What a refresh attempt settles on.
 *
 * The two ways it can come back empty are not the same thing and must not be
 * treated as one. `refused: true` is the server saying this session is over —
 * the refresh token revoked, expired or unknown — and the only outcome that
 * ends it. `refused: false` is the app failing to ask: no connection, a
 * timeout, a 5xx, or a captive portal answering with its own HTML. Signing
 * somebody out for that is the same mistake as sending them to a connection
 * screen with a day's steps on their phone (see `authStore`): the session is
 * intact, and the next request that reaches the server will refresh it.
 * `failure` is what went wrong with the asking, and it is what the caller
 * gets instead of the 401 (see the response interceptor).
 */
type Refreshed =
  | { tokens: AuthTokens }
  | { tokens: null; refused: true; cause: 'no_tokens' }
  | { tokens: null; refused: true; cause: 'refused'; refusal: ApiError }
  | { tokens: null; refused: false; failure: ApiError };

/**
 * A refresh that failed on the way is worth asking again straight away: the
 * server may already have rotated the token and the answer been lost, and it
 * honours the old token for 30 s after that (RULES Z1). Asked again a
 * minute later, the same token reads as stolen and every session on this
 * phone is revoked.
 */
function isWorthRetrying(failure: ApiError): boolean {
  return failure.isRetryable || failure.kind === 'server';
}

/**
 * A single in-flight refresh shared by every request that got a 401. Without
 * this, an app that fires several requests on launch would run one refresh per
 * request, and all but one of the new refresh tokens would be invalidated.
 */
let refreshPromise: Promise<Refreshed> | null = null;

async function refreshTokens(): Promise<Refreshed> {
  const current = await secureStorage.readTokens();
  if (!current) {
    // The Keychain failing to answer is not the session ending (D-146). A
    // background sync that starts before the phone is unlocked, or meets a
    // Keystore that will not decrypt this once, used to land here as
    // "refused" — and clear the tokens it had just failed to read, signing
    // the member out for a storage hiccup. The tokens are left alone and the
    // caller gets an ordinary failure; the next read may well work.
    const problem = lastTokenReadProblem();
    if (problem?.reason === 'keychain_error') {
      logger.warn('api', 'Refresh skipped: the saved sign-in could not be read', problem);
      return {
        tokens: null,
        refused: false,
        failure: new ApiError(
          'unknown',
          'Something went wrong. Please try again.',
        ),
      };
    }
    return { tokens: null, refused: true, cause: 'no_tokens' };
  }

  for (let attempt = 0; ; attempt += 1) {
    const outcome = await askForRefresh(current.refreshToken);
    if (
      outcome.tokens !== null ||
      outcome.refused ||
      attempt >= config.maxRetries ||
      !isWorthRetrying(outcome.failure)
    ) {
      return outcome;
    }
    await delay(backoffMs(attempt));
  }
}

async function askForRefresh(refreshToken: string): Promise<Refreshed> {
  try {
    // A bare axios call, not `apiClient` — going through the instance would
    // re-enter these interceptors and recurse on failure.
    // With the same device headers as every other call: the server binds
    // a refresh token to the device it was issued on (RULES DV7), and a
    // refresh that names no device is refused once the token is bound.
    const response = await axios.post(
      `${config.apiBaseUrl}/auth/refresh`,
      { refreshToken },
      { timeout: config.requestTimeoutMs, headers: requestHeadersProvider() },
    );

    const parsed = authTokensSchema.safeParse(response.data);
    if (!parsed.success) {
      // Something answered, but not the server: a portal's sign-in page, a
      // proxy's error body. Nothing was refused.
      logger.error('api', 'Refresh response did not match schema');
      return {
        tokens: null,
        refused: false,
        failure: new ApiError(
          'network',
          'No connection. Check your internet and try again.',
        ),
      };
    }

    await secureStorage.saveTokens(parsed.data);
    sessionRefusal = null;
    return { tokens: parsed.data };
  } catch (error) {
    const failure = toApiError(error);
    logger.warn('api', 'Token refresh failed', failure);
    // Only the server's own refusal ends a session, and the server always
    // says it in its error body — which is where `code` comes from. A 401,
    // 403 or 404 page from a proxy, a firewall or a captive portal carries
    // none, and is the network failing, not the session.
    const refused =
      failure.code !== null &&
      (failure.kind === 'unauthorized' ||
        failure.kind === 'forbidden' ||
        failure.kind === 'not_found');
    if (!refused) {
      return { tokens: null, refused: false, failure };
    }
    sessionRefusal = failure;
    return { tokens: null, refused: true, cause: 'refused', refusal: failure };
  }
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * How long to wait before retry number `attempt + 1`: the exponential step,
 * half of it fixed and half of it random ("equal jitter").
 *
 * The random half is for the server's worst minute. When it is slow — a
 * sale's opening, everybody tapping the same push — thousands of phones time
 * out at nearly the same moment, and with a fixed wait they all came back at
 * nearly the same moment too, a second wave as large as the first. Spread
 * over the step, the retries arrive as a trickle. The fixed half keeps a
 * retry from landing at once on a server that has just failed to answer.
 */
export function backoffMs(attempt: number, random: () => number = Math.random): number {
  const step = config.retryBaseDelayMs * 2 ** attempt;
  return step / 2 + random() * (step / 2);
}

apiClient.interceptors.response.use(
  response => {
    // Every reply carries the server's clock. Reading it here costs nothing
    // and is the only place that sees one, which is why the measurement
    // lives on the interceptor rather than in a request of its own.
    noteServerTime(response.headers?.date as string | undefined);
    noteMaintenanceBypass(response.headers);
    return response;
  },
  async (error: AxiosError) => {
    const original = error.config as RetryableConfig | undefined;
    const apiError = toApiError(error);

    if (!original) {
      throw apiError;
    }

    // A retired build: nothing will succeed until the app is updated, so
    // hand it to the app-status store and let the root navigator take over.
    if (apiError.kind === 'upgrade_required') {
      onUpgradeRequired?.(apiError);
      throw apiError;
    }

    // Maintenance: nothing but the status check will succeed until it is
    // over, so the same — the root navigator draws the maintenance screen.
    if (apiError.kind === 'maintenance') {
      onMaintenance?.({ refused: apiError });
      throw apiError;
    }
    // A tester's refusal (a 404, a 422) still says they are let through.
    noteMaintenanceBypass(error.response?.headers);

    // The server does not know this install — a reinstall, a cleared
    // server, or a revoked device. Register once and replay; a second 428 is
    // final, and the store's own handling decides what the user sees.
    if (
      apiError.kind === 'device_not_registered' &&
      !original._isRetryAfterDeviceRegister
    ) {
      original._isRetryAfterDeviceRegister = true;
      const tokens = await secureStorage.readTokens();
      const deviceId = deviceReregistrar
        ? await deviceReregistrar(tokens)
        : null;
      if (!deviceId) {
        throw apiError;
      }
      original.headers['X-Vokve-Device-Id'] = deviceId;
      return apiClient(original);
    }

    // Expired access token: refresh once, then replay the original request.
    if (apiError.kind === 'unauthorized' && !original._isRetryAfterRefresh) {
      refreshPromise = refreshPromise ?? refreshTokens();
      const refreshed = await refreshPromise;
      refreshPromise = null;

      if (refreshed.tokens === null) {
        // Only a refusal ends the session.
        if (refreshed.refused) {
          await secureStorage.clearTokens();
          onSessionExpired?.(
            refreshed.cause,
            refreshed.cause === 'refused' ? refreshed.refusal : null,
          );
          throw apiError;
        }
        // A refresh that never reached the server leaves it alone: the
        // screens keep the figures they are showing, and the next request
        // tries again. The caller gets the refresh's own failure — no
        // connection, a timeout, a 5xx — and not the 401, because a 401 is
        // the server ending the session: the launch reads it that way
        // (`authStore.hydrate`) and signed members out for a dropped
        // connection between the first request and the refresh.
        throw refreshed.failure;
      }

      original._isRetryAfterRefresh = true;
      original.headers.Authorization = `Bearer ${refreshed.tokens.accessToken}`;
      return apiClient(original);
    }

    // Transport failures get a bounded exponential backoff. 4xx never does —
    // replaying a rejected request only wastes the user's battery.
    if (apiError.isRetryable) {
      const attempt = original._retryCount ?? 0;
      if (attempt < config.maxRetries) {
        original._retryCount = attempt + 1;
        await delay(backoffMs(attempt));
        return apiClient(original);
      }
    }

    throw apiError;
  },
);

/**
 * Runs a request and validates the response against a schema. Anything the
 * server sends that does not match is surfaced as a validation ApiError rather
 * than flowing into the UI as a malformed object.
 */
export async function request<T>(
  schema: z.ZodType<T>,
  run: (client: AxiosInstance) => Promise<{ data: unknown }>,
): Promise<T> {
  const response = await run(apiClient);
  const parsed = schema.safeParse(response.data);

  if (!parsed.success) {
    logger.error('api', 'Response failed validation', parsed.error.issues);
    throw new ApiError(
      'validation',
      'We received an unexpected response from the server.',
      null,
      parsed.error.issues,
    );
  }

  return parsed.data;
}
