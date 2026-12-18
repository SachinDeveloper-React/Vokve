import { Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import * as Keychain from 'react-native-keychain';
import { getMMKV } from '../stores';
import type { AuthTokens } from '../types/models';
import { deviceApi } from './api/endpoints';
import { setDeviceReregistrar, setRequestHeadersProvider } from './api/client';
import { toApiError } from './api/errors';
import { logger } from '../utils/logger';
import { uuid } from '../utils/uuid';
import { otaUpdater, runningOtaUpdateId } from './otaUpdates';

/**
 * Who this install is, to the server (BACKEND.md §13.1).
 *
 * Three ids, each for a different job:
 *   installId  — ours. A UUID minted on first launch and kept in the Keychain,
 *                so it survives a reinstall on iOS and an update on both.
 *   vendorId   — the OS's (`identifierForVendor` / `ANDROID_ID`), which
 *                survives our reinstall on Android and lets the server tie
 *                re-installs together.
 *   deviceId   — the server's, returned by `POST /devices/register`, and the
 *                one every later request carries in `X-Vokve-Device-Id`.
 *
 * The install id belongs in the Keychain, and a copy of it sits in MMKV
 * (D-147). The Keychain is where the sign-in is kept too, so the failure
 * that signs a member out used to take this id with it: the phone came back
 * under a new one, the server took it for a phone it had never seen, and
 * everything walked before the sign-in was cut from the day as somebody
 * else's (D-56) — with the steps still on the phone. On its own the id opens
 * nothing: a refresh needs the token as well, and that stays in the Keychain.
 */
const INSTALL_SERVICE = 'vokve.device.install';
const INSTALL_COPY_KEY = 'vokve.device.installCopy';
const DEVICE_ID_KEY = 'vokve.device.id';
const storage = () => getMMKV();

let installIdCache: string | null = null;
let installIdRead: Promise<string> | null = null;

/**
 * This install's id: the Keychain's, else the copy's, else a new one.
 *
 * One read at a time, so two callers on a first launch cannot each mint an
 * id and register this phone twice.
 */
export function getInstallId(): Promise<string> {
  if (installIdCache) return Promise.resolve(installIdCache);
  installIdRead =
    installIdRead ??
    readInstallId().finally(() => {
      installIdRead = null;
    });
  return installIdRead;
}

async function readInstallId(): Promise<string> {
  const vendorId = await DeviceInfo.getUniqueId().catch(() => null);
  let kept: string | null = null;
  let readable = true;
  try {
    const entry = await Keychain.getGenericPassword({ service: INSTALL_SERVICE });
    kept = (entry && entry.password) || null;
  } catch (error) {
    readable = false;
    logger.error('device', 'Failed to read the install id', error);
  }

  // The Keychain's wins where the two differ: it is the older, and the one
  // the server's record of this phone's sign-ins is kept under.
  const id = kept ?? copiedInstallId(vendorId) ?? uuid();
  if (!kept && readable) {
    // Gone, or never there. Not tried on a Keychain that just failed to
    // answer: the id it holds may be fine, and this would write over it.
    try {
      await Keychain.setGenericPassword('install', id, { service: INSTALL_SERVICE });
    } catch (error) {
      // Never block the app on the Keychain: the copy carries the id, and
      // the next launch tries again.
      logger.error('device', 'Failed to save the install id', error);
    }
  }
  copyInstallId(id, vendorId);
  installIdCache = id;
  return id;
}

/**
 * The copy, if it was made on this phone. Moving to a new phone can bring
 * the app's storage along with it, and two phones answering to one install
 * id would overwrite each other's days — so the copy names the phone it was
 * made on, and on any other it is nobody's.
 */
function copiedInstallId(vendorId: string | null): string | null {
  if (!vendorId) return null;
  try {
    const copy = JSON.parse(storage().getString(INSTALL_COPY_KEY) ?? 'null');
    return copy?.vendorId === vendorId && typeof copy.installId === 'string' && copy.installId
      ? copy.installId
      : null;
  } catch {
    return null;
  }
}

function copyInstallId(installId: string, vendorId: string | null): void {
  if (!vendorId) return;
  try {
    const copy = JSON.stringify({ installId, vendorId });
    if (storage().getString(INSTALL_COPY_KEY) !== copy) {
      storage().set(INSTALL_COPY_KEY, copy);
    }
  } catch (error) {
    logger.warn('device', 'Could not keep a copy of the install id', error);
  }
}

export function getDeviceId(): string | null {
  return storage().getString(DEVICE_ID_KEY) ?? null;
}

export function clearDeviceId(): void {
  storage().remove(DEVICE_ID_KEY);
}

/** The headers every request carries (BACKEND.md §3.8). Synchronous on purpose — it runs in the axios interceptor. */
export function requestHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Vokve-Platform': Platform.OS === 'ios' ? 'ios' : 'android',
    'X-Vokve-App-Version': DeviceInfo.getVersion(),
    'X-Vokve-Build': DeviceInfo.getBuildNumber(),
    'X-Vokve-OS-Version': DeviceInfo.getSystemVersion(),
    'X-Vokve-Timezone': Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'Asia/Kolkata',
    'X-Vokve-Locale': Intl.DateTimeFormat().resolvedOptions().locale ?? 'en-IN',
  };
  const deviceId = getDeviceId();
  if (deviceId) headers['X-Vokve-Device-Id'] = deviceId;
  // Which over-the-air update this launch runs (D-111), so a fault or a
  // support question can be matched to the JavaScript that was actually
  // running: the native version alone no longer says. `builtin` is the
  // bundle inside the build — sent rather than left out, so the server can
  // tell a rollback from a phone that never had OTA.
  if (otaUpdater) headers['X-Vokve-Ota-Update'] = runningOtaUpdateId ?? 'builtin';
  return headers;
}

export interface DeviceProfile {
  installId: string;
  vendorId: string | null;
  platform: 'ios' | 'android';
  profile: {
    brand: string; manufacturer: string; model: string; deviceName: string; osVersion: string;
    isEmulator: boolean; isTablet: boolean; totalMemoryMb: number; carrier: string | undefined;
    locale: string; timezone: string; hasBiometrics: boolean;
    app: { version: string; build: string; bundleId: string };
  };
  signals: { developerMode?: boolean };
}

/** Everything the server records about the device (RULES DV4), read from react-native-device-info. */
export async function collectProfile(): Promise<DeviceProfile> {
  const [installId, vendorId, manufacturer, deviceName, isEmulator, totalMemory, carrier, hasBiometrics] = await Promise.all([
    getInstallId(),
    DeviceInfo.getUniqueId().catch(() => null),
    DeviceInfo.getManufacturer().catch(() => ''),
    DeviceInfo.getDeviceName().catch(() => ''),
    DeviceInfo.isEmulator().catch(() => false),
    DeviceInfo.getTotalMemory().catch(() => 0),
    DeviceInfo.getCarrier().catch(() => undefined),
    DeviceInfo.isPinOrFingerprintSet().catch(() => false),
  ]);
  const resolved = Intl.DateTimeFormat().resolvedOptions();
  return {
    installId,
    vendorId,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    profile: {
      brand: DeviceInfo.getBrand(),
      manufacturer,
      model: DeviceInfo.getModel(),
      deviceName,
      osVersion: DeviceInfo.getSystemVersion(),
      isEmulator,
      isTablet: DeviceInfo.isTablet(),
      totalMemoryMb: Math.round(totalMemory / (1024 * 1024)),
      carrier: carrier || undefined,
      locale: resolved.locale ?? 'en-IN',
      timezone: resolved.timeZone ?? 'Asia/Kolkata',
      hasBiometrics,
      app: { version: DeviceInfo.getVersion(), build: DeviceInfo.getBuildNumber(), bundleId: DeviceInfo.getBundleId() },
    },
    signals: {},
  };
}

/**
 * Registers this install with the server and remembers the id it hands back.
 * Called after every sign-in / session restore, before any other authenticated
 * call — the server answers 428 to anything else from an unknown device.
 *
 * Throws an `ApiError` rather than swallowing it: the caller knows whether a
 * failure here should end the session (`TOO_MANY_DEVICES`), wait for a
 * connection (network), or be ignored (the 428 self-heal in the client will
 * try again on the next request).
 */
export async function registerDevice(tokens: AuthTokens | null): Promise<string> {
  try {
    const profile = await collectProfile();
    const result = await deviceApi.register(profile, tokens?.refreshToken ?? null);
    storage().set(DEVICE_ID_KEY, result.deviceId);
    return result.deviceId;
  } catch (error) {
    const apiError = toApiError(error);
    logger.warn('device', `Device registration failed: ${apiError.code ?? apiError.kind}`, apiError);
    throw apiError;
  }
}

// The client cannot import this module (it would close an import cycle), so
// the two things it needs from here are handed over at import time.
setRequestHeadersProvider(requestHeaders);
setDeviceReregistrar(tokens => registerDevice(tokens).catch(() => null));
