/**
 * Retries spread out (backend D-143): when the server is slow at a sale's
 * opening, every phone that timed out must not come back in the same
 * instant. Half of each exponential step is fixed, half random.
 *
 * @format
 */

jest.mock('../src/services/secureStorage', () => ({
  secureStorage: {
    readTokens: jest.fn().mockResolvedValue(null),
    saveTokens: jest.fn(),
    clearTokens: jest.fn(),
    readUser: jest.fn().mockResolvedValue(null),
    saveUser: jest.fn(),
    clearUser: jest.fn(),
  },
}));

const { backoffMs } =
  require('../src/services/api/client') as typeof import('../src/services/api/client');
const { config } =
  require('../src/constants/config') as typeof import('../src/constants/config');

describe('retry backoff', () => {
  it('waits between half and all of each doubling step', () => {
    const base = config.retryBaseDelayMs;
    expect(backoffMs(0, () => 0)).toBe(base / 2);
    expect(backoffMs(0, () => 1)).toBe(base);
    expect(backoffMs(1, () => 0)).toBe(base);
    expect(backoffMs(1, () => 1)).toBe(base * 2);
    expect(backoffMs(2, () => 0.5)).toBe(base * 3);
  });

  it('gives a crowd of phones different waits', () => {
    const waits = new Set(Array.from({ length: 50 }, () => backoffMs(1)));
    expect(waits.size).toBeGreaterThan(40);
    for (const wait of waits) {
      expect(wait).toBeGreaterThanOrEqual(config.retryBaseDelayMs);
      expect(wait).toBeLessThanOrEqual(config.retryBaseDelayMs * 2);
    }
  });
});
