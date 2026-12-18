/**
 * The install id outlives the Keychain failing (D-147). It is what the
 * server knows this phone by: under a new one, the steps walked before the
 * sign-in are cut from the day as another phone's.
 *
 * @format
 */

jest.mock('../src/services/api/endpoints', () => ({ deviceApi: {} }));
jest.mock('../src/services/otaUpdates', () => ({
  otaUpdater: null,
  runningOtaUpdateId: null,
}));

const COPY_KEY = 'vokve.device.installCopy';

/** A launch: everything kept in memory is gone, what is on disk is not. */
function launch({ copy, vendorId = 'phone-1' }: { copy?: string; vendorId?: string } = {}) {
  jest.resetModules();
  const Keychain = require('react-native-keychain') as {
    getGenericPassword: jest.Mock;
    setGenericPassword: jest.Mock;
  };
  const DeviceInfo = require('react-native-device-info').default ?? require('react-native-device-info');
  jest.spyOn(DeviceInfo, 'getUniqueId').mockResolvedValue(vendorId);
  const { getMMKV } = require('../src/stores') as typeof import('../src/stores');
  getMMKV().remove(COPY_KEY);
  if (copy) getMMKV().set(COPY_KEY, copy);
  Keychain.getGenericPassword.mockReset().mockResolvedValue(false);
  Keychain.setGenericPassword.mockReset().mockResolvedValue(true);
  const { getInstallId } = require('../src/services/device') as typeof import('../src/services/device');
  return { Keychain, getInstallId, copyNow: () => getMMKV().getString(COPY_KEY) };
}

const copyOf = (installId: string, vendorId = 'phone-1') => JSON.stringify({ installId, vendorId });

test('a Keychain that holds the id answers, and the copy is made', async () => {
  const phone = launch();
  phone.Keychain.getGenericPassword.mockResolvedValue({ password: 'install-1' });

  await expect(phone.getInstallId()).resolves.toBe('install-1');

  expect(phone.copyNow()).toBe(copyOf('install-1'));
  expect(phone.Keychain.setGenericPassword).not.toHaveBeenCalled();
});

test('a Keychain that fails to answer: the copy does, and nothing is written over it', async () => {
  const phone = launch({ copy: copyOf('install-1') });
  phone.Keychain.getGenericPassword.mockRejectedValue(new Error('KeyStoreException'));

  await expect(phone.getInstallId()).resolves.toBe('install-1');

  expect(phone.Keychain.setGenericPassword).not.toHaveBeenCalled();
});

test('a Keychain that lost it gets it back from the copy', async () => {
  const phone = launch({ copy: copyOf('install-1') });

  await expect(phone.getInstallId()).resolves.toBe('install-1');

  expect(phone.Keychain.setGenericPassword).toHaveBeenCalledWith('install', 'install-1', expect.anything());
});

test('the Keychain wins where the two differ', async () => {
  const phone = launch({ copy: copyOf('install-2') });
  phone.Keychain.getGenericPassword.mockResolvedValue({ password: 'install-1' });

  await expect(phone.getInstallId()).resolves.toBe('install-1');

  expect(phone.copyNow()).toBe(copyOf('install-1'));
});

test('a copy carried over from another phone is not this one’s', async () => {
  const phone = launch({ copy: copyOf('install-1', 'old-phone') });

  const id = await phone.getInstallId();

  expect(id).not.toBe('install-1');
  expect(phone.copyNow()).toBe(copyOf(id));
});

test('a first launch makes one id, however many ask at once', async () => {
  const phone = launch();

  const [a, b] = await Promise.all([phone.getInstallId(), phone.getInstallId()]);

  expect(a).toBe(b);
  expect(phone.Keychain.setGenericPassword).toHaveBeenCalledTimes(1);
});

test('a copy that cannot be read is no copy', async () => {
  const phone = launch({ copy: '{not json' });
  await expect(phone.getInstallId()).resolves.toEqual(expect.any(String));
});
