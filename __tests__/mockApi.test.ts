/**
 * The mock backend is what the whole app runs on until a real one exists, so
 * a hole in it looks exactly like a bug in a screen. These checks pin down the
 * contract the screens were built against: the code that works, the ones that
 * do not, and the failures a developer needs to be able to reach on purpose.
 *
 * @format
 */

// Latency is what makes spinners visible in the app and slow in a test suite.
jest.mock('../src/constants/config', () => ({
  config: {
    ...jest.requireActual('../src/constants/config').config,
    mockLatencyMs: 0,
  },
}));

import { config } from '../src/constants/config';
import { ApiError } from '../src/services/api/errors';
import { shouldUseMockApi } from '../src/services/api/endpoints';
import {
  MOCK_CLOUD_PROJECT_NUMBER,
  MOCK_RULES,
  MOCK_STEP_UP_THRESHOLD,
  mockActivityApi,
  mockAddressApi,
  mockAuthApi,
  mockCartApi,
  mockChallengeApi,
  mockCheckoutApi,
  mockDeviceApi,
  mockNotificationApi,
  mockOrderApi,
  mockReferralApi,
  mockSettingsApi,
  mockShopApi,
  mockStreakApi,
  mockUserApi,
  mockWalletApi,
  mockWishlistApi,
  mockWorkoutApi,
} from '../src/services/api/mockApi';
import {
  REFERRAL_REWARD_COINS,
  referralCode,
  seedCoinTransactions,
  seedNotifications,
} from '../src/constants/seedData';
import type { SignUpPayload } from '../src/types/forms';
import { addDays, todayIso } from '../src/utils/date';

const PAYLOAD: SignUpPayload = {
  email: 'sachin@example.com',
  phone: '+919876543210',
  password: 'longenough1',
  dateOfBirth: '1995-04-17',
  gender: 'male',
};

/** Signing out is the mock's own reset — it clears every bit of module state. */
beforeEach(async () => {
  await mockAuthApi.signOut();
});

const expectApiError = async (
  run: () => Promise<unknown>,
  kind: ApiError['kind'],
) => {
  await expect(run()).rejects.toBeInstanceOf(ApiError);
  await run().catch(error => {
    expect((error as ApiError).kind).toBe(kind);
  });
};

describe('the mock switch', () => {
  // The backend exists now (vokve-backend/), so the default is the real API.
  test('is off now that there is a backend', () => {
    expect(shouldUseMockApi()).toBe(false);
  });

  test('turns on from the config flag alone', () => {
    const mutable = config as { useMockApi: boolean };
    mutable.useMockApi = true;
    try {
      expect(shouldUseMockApi()).toBe(true);
    } finally {
      mutable.useMockApi = false;
    }
  });
});

describe('mock sign-up and verification', () => {
  test('returns a challenge rather than a session', async () => {
    const challenge = await mockAuthApi.signUp(PAYLOAD);

    // The code goes to the email while there is no SMS provider, as on the
    // server (`otp.signupChannel`), so the phone field is empty and the
    // masked target is the address.
    expect(challenge.channel).toBe('email');
    expect(challenge.phone).toBe('');
    expect(challenge.target).toMatch(/^.•••@/);
    expect(challenge.codeLength).toBe(MOCK_RULES.otp.length);
    expect(challenge.expiresInSeconds).toBeGreaterThan(0);
    expect(challenge.resendInSeconds).toBeGreaterThan(0);
    // No tokens anywhere: the number is not proven yet.
    expect(challenge).not.toHaveProperty('tokens');
  });

  test('issues a session once the right code comes back', async () => {
    const challenge = await mockAuthApi.signUp(PAYLOAD);
    const { user, tokens } = await mockAuthApi.verifyOtp(
      challenge.verificationId,
      MOCK_RULES.otp,
    );

    expect(tokens.accessToken).toBeTruthy();
    expect(user.email).toBe(PAYLOAD.email);
    expect(user.phone).toBe(PAYLOAD.phone);
    expect(user.gender).toBe('male');
    // Sign-up collects no name, so one has to be derived rather than left blank.
    expect(user.name).toBeTruthy();
  });

  test('rejects any code that is not the magic one', async () => {
    const challenge = await mockAuthApi.signUp(PAYLOAD);

    await expectApiError(
      () => mockAuthApi.verifyOtp(challenge.verificationId, '000000'),
      'validation',
    );
  });

  test('rejects a verification id it has never seen', async () => {
    await expectApiError(
      () => mockAuthApi.verifyOtp('ver_nope', MOCK_RULES.otp),
      'not_found',
    );
  });

  test('will not verify the same sign-up twice', async () => {
    const challenge = await mockAuthApi.signUp(PAYLOAD);
    await mockAuthApi.verifyOtp(challenge.verificationId, MOCK_RULES.otp);

    await expectApiError(
      () => mockAuthApi.verifyOtp(challenge.verificationId, MOCK_RULES.otp),
      'not_found',
    );
  });

  test('a resend restarts both clocks on the same sign-up', async () => {
    const first = await mockAuthApi.signUp(PAYLOAD);
    const second = await mockAuthApi.resendOtp(first.verificationId);

    expect(second.verificationId).toBe(first.verificationId);
    expect(second.resendInSeconds).toBeGreaterThan(0);
    expect(second.expiresInSeconds).toBeGreaterThan(0);
  });

  test('offers a way to reach the "already registered" path on purpose', async () => {
    await expectApiError(
      () =>
        mockAuthApi.signUp({
          ...PAYLOAD,
          email: `${MOCK_RULES.takenMarker}@example.com`,
        }),
      'validation',
    );
  });
});

describe('mock onboarding', () => {
  test('a fresh sign-up arrives with no profile and no stamp', async () => {
    const challenge = await mockAuthApi.signUp(PAYLOAD);
    const { user } = await mockAuthApi.verifyOtp(
      challenge.verificationId,
      MOCK_RULES.otp,
    );

    // Seeding these would skip the onboarding step entirely.
    expect(user.profileCompletedAt).toBeNull();
    expect(user.heightCm).toBeNull();
    expect(user.weightKg).toBeNull();
  });

  test('completing the profile stamps it and stores canonical units', async () => {
    const challenge = await mockAuthApi.signUp(PAYLOAD);
    await mockAuthApi.verifyOtp(challenge.verificationId, MOCK_RULES.otp);

    const user = await mockUserApi.completeProfile({
      name: 'Rahul Sharma',
      heightCm: 175,
      weightKg: 68,
      units: 'metric',
    });

    expect(user.name).toBe('Rahul Sharma');
    expect(user.heightCm).toBe(175);
    expect(user.weightKg).toBe(68);
    expect(user.profileCompletedAt).not.toBeNull();
  });

  test('refuses to complete a profile with no session behind it', async () => {
    await expectApiError(
      () =>
        mockUserApi.completeProfile({
          name: 'Rahul Sharma',
          heightCm: 175,
          weightKg: 68,
          units: 'metric',
        }),
      'unauthorized',
    );
  });
});

describe('mock sign-in', () => {
  test('accepts any credentials, so the app is never locked out', async () => {
    const { tokens } = await mockAuthApi.signIn('anyone@example.com', 'secret');
    expect(tokens.accessToken).toBeTruthy();
  });

  test('offers a way to reach the rejection path on purpose', async () => {
    await expectApiError(
      () => mockAuthApi.signIn('a@b.com', MOCK_RULES.rejectedPassword),
      'unauthorized',
    );
  });
});

describe('mock session restore', () => {
  test('fails the way a dead token does, before anyone has signed in', async () => {
    await expectApiError(() => mockUserApi.me(), 'unauthorized');
  });

  test('returns the signed-in user afterwards', async () => {
    await mockAuthApi.signIn('a@b.com', 'secret');
    await expect(mockUserApi.me()).resolves.toHaveProperty('id');
  });
});

describe('mock app data', () => {
  test('serves the workout templates the screens already read', async () => {
    await expect(mockWorkoutApi.templates()).resolves.not.toHaveLength(0);
  });

  test('starts a new account with no history, so the empty state is reachable', async () => {
    await expect(mockWorkoutApi.history()).resolves.toEqual({
      data: [],
      nextCursor: null,
    });
  });

  test('returns a full week of activity, dated, and empty until a day is synced', async () => {
    const week = await mockActivityApi.weekly();

    expect(week).toHaveLength(7);
    for (const day of week) {
      expect(day.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(day.steps).toBe(0);
    }
    // Last entry is today — the phone's local day, not UTC's.
    expect(week[6].date).toBe(todayIso());
  });
});

describe('mock step sync', () => {
  const DEVICE = 'dev_mock_test';

  /** A snapshot the way the tracker signs one: the payload is the evidence. */
  const signed = (nonce: string, payload: Record<string, unknown> = {}) => ({
    keyId: 'key-1',
    algorithm: 'SHA256withECDSA',
    value: 'c2lnbmF0dXJl',
    attested: true,
    signedPayload: JSON.stringify({
      date: todayIso(),
      nonce,
      deviceSteps: 6400,
      recoveredSteps: 200,
      suspectSteps: 100,
      resolved: { steps: 6400, usedExternal: false },
      minutes: [{ steps: 90 }, { steps: 20 }, { steps: 61 }],
      ...payload,
    }),
    payloadSha256: `sha-${nonce}`,
  });

  const attest = async () => {
    await mockDeviceApi.attestationChallenge(DEVICE);
    await mockDeviceApi.submitAttestation(DEVICE, {
      keyId: 'key-1',
      algorithm: 'SHA256withECDSA',
      publicKey: 'cHVibGlj',
      certificateChain: ['bGVhZg=='],
      attested: true,
      securityLevel: 'tee',
      createdAt: Date.now(),
    });
  };

  const key = () => ({ idempotencyKey: `${Math.random()}` });

  const codeOf = async (run: () => Promise<unknown>) =>
    run().then(
      () => null,
      error => (error as ApiError).code,
    );

  beforeEach(async () => {
    await mockAuthApi.signIn('a@b.com', 'secret');
  });

  test('takes an attestation only against a challenge it handed out', async () => {
    const code = await codeOf(() =>
      mockDeviceApi.submitAttestation(DEVICE, {
        keyId: 'key-1',
        algorithm: 'SHA256withECDSA',
        publicKey: 'cHVibGlj',
        certificateChain: [],
        attested: false,
        securityLevel: 'software',
        createdAt: Date.now(),
      }),
    );
    expect(code).toBe('ATTESTATION_CHALLENGE_INVALID');
  });

  test('asks for attestation, then for an integrity verdict, before it spends the nonce', async () => {
    const { nonce } = await mockActivityApi.ingestNonce();
    const payload = { date: todayIso(), snapshot: signed(nonce) };

    expect(await codeOf(() => mockActivityApi.ingest(payload, key()))).toBe(
      'ATTESTATION_REQUIRED',
    );

    await attest();
    const refusal = await mockActivityApi
      .ingest(payload, key())
      .catch(error => error as ApiError);
    expect((refusal as ApiError).code).toBe('INTEGRITY_REQUIRED');
    expect((refusal as ApiError).details).toEqual({
      cloudProjectNumber: MOCK_CLOUD_PROJECT_NUMBER,
    });

    // The same snapshot, now with what Play said: the nonce is still good.
    const result = await mockActivityApi.ingest(
      {
        ...payload,
        integrity: { error: 'PLAY_STORE_NOT_FOUND', retryable: false },
      },
      key(),
    );
    expect(result.day.steps).toBe(6400);
    // The phone's own count, less what it recovered in one go or flagged.
    expect(result.day.verifiedSteps).toBe(6100);
    expect(result.day.activeMinutes).toBe(2);
    expect(result.day.source).toBe('device');
    await expect(mockActivityApi.today()).resolves.toMatchObject({
      steps: 6400,
    });
  });

  test('answers a snapshot it already has as it did the first time', async () => {
    await attest();
    const { nonce } = await mockActivityApi.ingestNonce();
    const payload = {
      date: todayIso(),
      snapshot: signed(nonce),
      integrity: { token: 'play-token' },
    };

    const first = await mockActivityApi.ingest(payload, key());
    const again = await mockActivityApi.ingest(payload, key());

    expect(first.duplicate).toBe(false);
    expect(again.duplicate).toBe(true);
    expect(again.day).toEqual(first.day);
  });

  test('refuses a spent nonce and a day too old to send', async () => {
    await attest();
    const { nonce } = await mockActivityApi.ingestNonce();
    await mockActivityApi.ingest(
      { date: todayIso(), snapshot: signed(nonce), integrity: { token: 't' } },
      key(),
    );

    // A new snapshot, the old nonce.
    const replay = signed(nonce, { deviceSteps: 9000 });
    expect(
      await codeOf(() =>
        mockActivityApi.ingest(
          { date: todayIso(), snapshot: { ...replay, payloadSha256: 'other' } },
          key(),
        ),
      ),
    ).toBe('NONCE_INVALID');

    const old = addDays(todayIso(), -8);
    const fresh = await mockActivityApi.ingestNonce();
    expect(
      await codeOf(() =>
        mockActivityApi.ingest(
          { date: old, snapshot: signed(fresh.nonce, { date: old }) },
          key(),
        ),
      ),
    ).toBe('SNAPSHOT_DATE_OUT_OF_RANGE');
  });

  test('reads synced days back by day, hour and range, and explains where they came from', async () => {
    await attest();
    const { nonce } = await mockActivityApi.ingestNonce();
    await mockActivityApi.ingest(
      { date: todayIso(), snapshot: signed(nonce), integrity: { token: 't' } },
      key(),
    );

    await expect(mockActivityApi.day(todayIso())).resolves.toMatchObject({
      steps: 6400,
    });
    const week = await mockActivityApi.range({
      from: addDays(todayIso(), -6),
      to: todayIso(),
      granularity: 'day',
    });
    expect(week.points).toHaveLength(7);
    expect(week.totals).toMatchObject({ steps: 6400, activeDays: 1 });
    expect(week.best).toEqual({ date: todayIso(), steps: 6400 });

    const hours = await mockActivityApi.range({
      from: todayIso(),
      to: todayIso(),
      granularity: 'hour',
    });
    expect(hours.points).toHaveLength(24);

    const report = await mockActivityApi.sources(todayIso());
    expect(report.devices[0].phone).toEqual({
      counted: 6400,
      recovered: 200,
      flagged: 100,
      // Nothing was held back: this snapshot carries no vehicle gate figure.
      gated: 0,
      clean: 6100,
    });
    expect(report.uploads).toHaveLength(1);

    const empty = await mockActivityApi.sources(addDays(todayIso(), -3));
    expect(empty.devices).toEqual([]);
  });

  test('hands out the tracker set-up the real server does', async () => {
    const setup = await mockActivityApi.config();
    expect(setup.tracker.healthConnectReadTypes).toEqual(['steps', 'distance']);
    expect(setup.playIntegrity.cloudProjectNumber).toBe(
      MOCK_CLOUD_PROJECT_NUMBER,
    );
  });
});

describe('mock settings', () => {
  test('keeps a goal and refuses one outside the clamps', async () => {
    await expect(
      mockSettingsApi.update({ dailyStepGoal: 12000 }),
    ).resolves.toMatchObject({ dailyStepGoal: 12000 });
    await expect(mockSettingsApi.get()).resolves.toMatchObject({
      dailyStepGoal: 12000,
    });
    await expect(
      mockSettingsApi.update({ dailyStepGoal: 500 }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  test("keeps the step goal to the server's range, and a saved goal is chosen (D-55)", async () => {
    await expect(mockActivityApi.goal()).resolves.toEqual({
      goal: 10_000,
      recommended: 10_000,
      basedOn: { age: false, bmi: false, recentSteps: false },
      min: 3000,
      max: 20_000,
      increment: 500,
      chosenAt: null,
    });

    const refused = await mockSettingsApi
      .update({ dailyStepGoal: 2500 })
      .catch(error => error as ApiError);
    expect(refused).toBeInstanceOf(ApiError);
    expect((refused as ApiError).details).toEqual({
      dailyStepGoal: 'Choose a goal between 3,000 and 20,000 steps.',
    });

    await mockSettingsApi.update({ dailyStepGoal: 7000 });
    const goal = await mockActivityApi.goal();
    expect(goal.goal).toBe(7000);
    expect(goal.chosenAt).toEqual(expect.any(String));
  });
});

describe('the wallet ledger', () => {
  test('pages with a cursor the way the server does', async () => {
    const first = await mockWalletApi.transactions({ limit: 4 });
    expect(first.data).toHaveLength(4);
    expect(first.nextCursor).toBe(first.data[3].id);

    const second = await mockWalletApi.transactions({
      limit: 4,
      cursor: first.nextCursor ?? undefined,
    });
    expect(second.data[0].id).toBe(seedCoinTransactions[4].id);

    // Walk to the end: the last page says there is no more.
    const third = await mockWalletApi.transactions({
      limit: 4,
      cursor: second.nextCursor ?? undefined,
    });
    expect(third.nextCursor).toBeNull();
    expect(first.data.length + second.data.length + third.data.length).toBe(
      seedCoinTransactions.length,
    );
  });

  test('filters to one source and pages inside it', async () => {
    const page = await mockWalletApi.transactions({
      source: 'workout',
      limit: 2,
    });
    expect(page.data.every(row => row.source === 'workout')).toBe(true);
    expect(page.data).toHaveLength(2);
    expect(page.nextCursor).not.toBeNull();

    const rest = await mockWalletApi.transactions({
      source: 'workout',
      cursor: page.nextCursor ?? undefined,
    });
    expect(rest.data.every(row => row.source === 'workout')).toBe(true);
    expect(rest.nextCursor).toBeNull();
  });

  test("the month summary is this calendar month's rows, not the lifetime", async () => {
    const wallet = await mockWalletApi.get();
    const now = new Date();
    const thisMonth = seedCoinTransactions.filter(row => {
      const at = new Date(row.createdAt);
      return (
        at.getMonth() === now.getMonth() &&
        at.getFullYear() === now.getFullYear()
      );
    });
    const earned = thisMonth
      .filter(r => r.amount > 0)
      .reduce((s, r) => s + r.amount, 0);
    const spent = thisMonth
      .filter(r => r.amount < 0)
      .reduce((s, r) => s - r.amount, 0);

    expect(wallet.monthSummary).toEqual({ earned, spent, net: earned - spent });
  });
});

describe('the notification feed', () => {
  test('pages with a cursor and filters by chip', async () => {
    const first = await mockNotificationApi.list({ limit: 3 });
    expect(first.data).toHaveLength(3);
    expect(first.nextCursor).toBe(first.data[2].id);

    const second = await mockNotificationApi.list({
      limit: 3,
      cursor: first.nextCursor ?? undefined,
    });
    expect(second.data[0].id).toBe(seedNotifications[3].id);

    const rewards = await mockNotificationApi.list({ category: 'reward' });
    expect(rewards.data.length).toBeGreaterThan(0);
    expect(
      rewards.data.every(n =>
        ['coins', 'challenge', 'reward'].includes(n.topic),
      ),
    ).toBe(true);
  });

  test('a read mark survives the next fetch, and sign-out forgets it', async () => {
    const before = await mockNotificationApi.list();
    const target = before.data.find(n => !n.read);
    if (!target) throw new Error('The seed has no unread row to read');

    await mockNotificationApi.markRead(target.id);
    const after = await mockNotificationApi.list();
    expect(after.data.find(n => n.id === target.id)?.read).toBe(true);

    await mockNotificationApi.markAllRead();
    expect((await mockNotificationApi.list()).data.every(n => n.read)).toBe(
      true,
    );

    await mockAuthApi.signOut();
    expect((await mockNotificationApi.list()).data.some(n => !n.read)).toBe(
      true,
    );
  });
});

describe('the shop, orders and addresses', () => {
  const ADDRESS = {
    label: 'Home',
    name: 'Asha Verma',
    phone: '+919876543210',
    line1: '12 MG Road',
    line2: '',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560001',
    country: 'IN',
    isDefault: false,
  };

  /** Signs in and walks the flow to a session, as the screens would. */
  const signIn = async () => {
    await mockAuthApi.signUp(PAYLOAD);
    const challenge = await mockAuthApi.signUp({
      ...PAYLOAD,
      email: 'shopper@example.com',
      phone: '+919876543211',
    });
    await mockAuthApi.verifyOtp(challenge.verificationId, MOCK_RULES.otp);
  };

  test('the catalogue carries stock, and filters by category, deals and featured', async () => {
    const all = await mockShopApi.items({ limit: 100 });
    expect(all.total).toBeGreaterThan(20);
    expect(all.data.find(i => i.id === 'gym-towel')?.inStock).toBe(false);
    const clothing = await mockShopApi.items({ category: 'clothing' });
    expect(clothing.data.every(i => i.category === 'clothing')).toBe(true);
    const deals = await mockShopApi.items({ deals: true });
    expect(deals.data.every(i => i.isDeal)).toBe(true);
    const featured = await mockShopApi.items({ featured: true });
    expect(featured.data.every(i => i.featured)).toBe(true);
    const inStock = await mockShopApi.items({
      category: 'accessories',
      inStock: true,
    });
    expect(inStock.data.some(i => i.id === 'gym-towel')).toBe(false);
  });

  test('searches by prefix across title, tags and subcategory, sorts, and pages', async () => {
    const vest = await mockShopApi.items({ q: 'vest' });
    expect(vest.data.map(i => i.id)).toEqual(['tank-top']);
    const leather = await mockShopApi.items({ q: 'leather ball' });
    expect(leather.data.map(i => i.id)).toEqual(['cricket-ball']);
    expect((await mockShopApi.items({ q: 'zzzz' })).total).toBe(0);

    const cheap = await mockShopApi.items({ sort: 'price_asc', limit: 1 });
    expect(cheap.data[0].id).toBe('sweatbands');
    const dear = await mockShopApi.items({ sort: 'price_desc', limit: 1 });
    expect(dear.data[0].id).toBe('kettlebell-8');

    const first = await mockShopApi.items({ limit: 10 });
    expect(first.data).toHaveLength(10);
    expect(first.nextCursor).not.toBeNull();
    const second = await mockShopApi.items({
      limit: 10,
      cursor: first.nextCursor ?? undefined,
    });
    expect(second.data[0].id).not.toBe(first.data[0].id);
    expect(new Set([...first.data, ...second.data].map(i => i.id)).size).toBe(
      20,
    );
  });

  test('describes each shelf with counts and subcategories', async () => {
    const { categories: shelves, departments } = await mockShopApi.categories();
    expect(shelves.slice(0, 4).map(s => s.category)).toEqual([
      'clothing',
      'gym',
      'sports',
      'accessories',
    ]);
    // The shelves the shop opened with hang under Sports; the standard
    // tree's own shelves under Men, Women and Kids (D-127).
    expect(departments.map(d => d.department)).toEqual([
      'men',
      'women',
      'kids',
      'sports',
    ]);
    const menClothing = shelves.find(s => s.category === 'men-clothing')!;
    expect(menClothing.department).toBe('men');
    expect(
      menClothing.subcategories.find(sub => sub.name === 'T-shirts'),
    ).toEqual({ name: 'T-shirts', count: 2 });
    const clothing = shelves.find(s => s.category === 'clothing')!;
    expect(clothing.count).toBe(8);
    expect(clothing.subcategories[0]).toEqual({ name: 'T-shirts', count: 2 });
    const accessories = shelves.find(s => s.category === 'accessories')!;
    expect(accessories.inStock).toBe(accessories.count - 1); // the towel
  });

  test('the first address is the default; the default can move, and a deleted default hands over', async () => {
    await signIn();
    const home = await mockAddressApi.create(ADDRESS);
    expect(home.isDefault).toBe(true);
    const office = await mockAddressApi.create({ ...ADDRESS, label: 'Office' });
    expect(office.isDefault).toBe(false);

    await mockAddressApi.setDefault(office.id);
    const book = await mockAddressApi.list();
    expect(book.map(a => [a.label, a.isDefault])).toEqual([
      ['Office', true],
      ['Home', false],
    ]);

    await mockAddressApi.remove(office.id);
    expect((await mockAddressApi.list())[0]).toMatchObject({
      label: 'Home',
      isDefault: true,
    });
  });

  test('the basket keeps lines by item, size and colour, checks both, and quotes the split', async () => {
    await signIn();
    await expectApiError(
      () => mockCartApi.setLine({ itemId: 'tee', quantity: 1, color: 'Black' }),
      'validation',
    );
    await expectApiError(
      () => mockCartApi.setLine({ itemId: 'tee', quantity: 1, size: 'M' }),
      'validation',
    );
    await expectApiError(
      () =>
        mockCartApi.setLine({
          itemId: 'tee',
          quantity: 1,
          size: 'M',
          color: 'Pink',
        }),
      'validation',
    );
    await mockCartApi.setLine({
      itemId: 'tee',
      quantity: 2,
      size: 'M',
      color: 'Black',
    });
    const cart = await mockCartApi.setLine({
      itemId: 'cap',
      quantity: 1,
      color: 'Red',
    });
    expect(
      cart.lines.map(l => [l.item.id, l.quantity, l.size, l.color]),
    ).toEqual([
      ['tee', 2, 'M', 'Black'],
      ['cap', 1, null, null],
    ]);
    expect(cart.count).toBe(3);
    // ₹1,598 + ₹449 = ₹2,047 of goods, over the free-shipping line; 30% is 2,456 coins, capped by the wallet.
    const balance = Math.floor((await mockWalletApi.get()).balance);
    expect(cart.quote).toMatchObject({
      subtotal: 204700,
      shipping: 0,
      coinsMax: Math.min(2456, balance),
    });
    expect(cart.quote.payable).toBe(204700 - cart.quote.coinsValue);

    const fewer = await mockCartApi.setLine({
      itemId: 'tee',
      quantity: 0,
      size: 'M',
      color: 'Black',
    });
    expect(fewer.lines.map(l => l.item.id)).toEqual(['cap']);
    expect((await mockCartApi.clear()).count).toBe(0);
  });

  test('the wishlist saves once, lists newest first, and forgets', async () => {
    await signIn();
    await mockWishlistApi.add('cap');
    await mockWishlistApi.add('yoga-mat');
    await mockWishlistApi.add('cap');
    expect(await mockWishlistApi.ids()).toEqual(['yoga-mat', 'cap']);
    expect((await mockWishlistApi.list()).map(i => i.id)).toEqual([
      'yoga-mat',
      'cap',
    ]);
    await mockWishlistApi.remove('cap');
    expect(await mockWishlistApi.ids()).toEqual(['yoga-mat']);
  });

  test('a quote splits the goods between coins and money the way the server does', async () => {
    await signIn();
    // A ₹449 cap: 30% at ₹0.25 a coin is 538 coins; ₹49 to ship under ₹999.
    const q = await mockCheckoutApi.quote(
      [{ itemId: 'cap', quantity: 1, size: null, color: null }],
      'max',
    );
    expect(q).toMatchObject({
      subtotal: 44900,
      discount: 15000,
      shipping: 4900,
      total: 49800,
      coinsMax: 538,
      coinsApplied: 538,
      coinsValue: 13450,
      payable: 36350,
    });
    expect(
      (
        await mockCheckoutApi.quote(
          [{ itemId: 'cap', quantity: 1, size: null, color: null }],
          100,
        )
      ).payable,
    ).toBe(49800 - 2500);
    expect(
      (
        await mockCheckoutApi.quote(
          [{ itemId: 'kettlebell-8', quantity: 1, size: null, color: null }],
          'max',
        )
      ).shipping,
    ).toBe(0);
  });

  test('checkout needs an address, holds coins and stock as pending, and pay makes it an order', async () => {
    await signIn();
    await expectApiError(
      () =>
        mockCheckoutApi.place(
          {
            lines: [{ itemId: 'cap', quantity: 1, size: null, color: null }],
            addressId: 'nope',
            coins: 0,
          },
          { idempotencyKey: 'k' },
        ),
      'validation',
    );
    const home = await mockAddressApi.create(ADDRESS);
    const before = (await mockWalletApi.get()).balance;

    const placed = await mockCheckoutApi.place(
      {
        lines: [{ itemId: 'cap', quantity: 1, size: null, color: null }],
        addressId: home.id,
        coins: 300,
      },
      { idempotencyKey: 'k' },
    );
    expect(placed.order).toMatchObject({
      status: 'pending_payment',
      coinsUsed: 300,
      coinsValue: 7500,
      payable: 42300,
      cancellable: true,
      address: { city: 'Bengaluru' },
    });
    expect(placed.payment).toMatchObject({ provider: 'mock', amount: 42300 });
    expect(placed.balance).toBe(before - 300);
    expect(await mockOrderApi.count()).toBe(0);

    const paid = await mockCheckoutApi.pay(
      placed.order.id,
      { providerPaymentId: 'mockpay_1' },
      { idempotencyKey: 'p' },
    );
    expect(paid.order).toMatchObject({
      status: 'placed',
      payment: { status: 'paid' },
    });
    expect(await mockOrderApi.count()).toBe(1);
    expect((await mockOrderApi.list()).data[0].id).toBe(placed.order.id);

    // Cancel puts the coins and the stock back and refunds the money; a second cancel changes nothing.
    const cancelled = await mockOrderApi.cancel(placed.order.id, {
      idempotencyKey: 'c',
    });
    expect(cancelled.order).toMatchObject({
      status: 'cancelled',
      payment: { status: 'refunded' },
    });
    expect(cancelled.balance).toBe(before);
    expect(
      (await mockOrderApi.cancel(placed.order.id, { idempotencyKey: 'c2' }))
        .balance,
    ).toBe(before);

    // More coins than the quote allows is refused; an order the coins cover is placed at once.
    await expectApiError(
      () =>
        mockCheckoutApi.place(
          {
            lines: [{ itemId: 'cap', quantity: 1, size: null, color: null }],
            addressId: home.id,
            coins: 9999,
          },
          { idempotencyKey: 'k3' },
        ),
      'validation',
    );
  });

  test('spending coins asks for no code, and each line keeps what it was paid with (D-66, R11)', async () => {
    await signIn();
    const home = await mockAddressApi.create(ADDRESS);
    const hoodie = {
      lines: [{ itemId: 'hoodie', quantity: 1, size: 'L', color: 'Navy' }],
      addressId: home.id,
      coins: MOCK_STEP_UP_THRESHOLD,
    };

    // No token, well past the old threshold: placed all the same.
    const placed = await mockCheckoutApi.place(hoodie, { idempotencyKey: 'k' });
    expect(placed.order.coinsUsed).toBe(MOCK_STEP_UP_THRESHOLD);
    expect(placed.order.items[0]).toMatchObject({
      size: 'L',
      coinsUsed: MOCK_STEP_UP_THRESHOLD,
      coinsValue: MOCK_STEP_UP_THRESHOLD * 25,
      // ₹1,499 of goods, less what the coins covered.
      moneyPaid: 149900 - MOCK_STEP_UP_THRESHOLD * 25,
    });
    // The lines add back up to the order's own figures.
    expect(placed.order.items.reduce((sum, i) => sum + i.coinsUsed, 0)).toBe(
      placed.order.coinsUsed,
    );
    expect(placed.order.items.reduce((sum, i) => sum + i.moneyPaid, 0)).toBe(
      placed.order.payable,
    );

    await mockOrderApi.cancel(placed.order.id, { idempotencyKey: 'c' });
  });

  test('a coins-only line is quoted in coins alone, with the split it would be charged at (R11)', async () => {
    await signIn();
    // Wrist wraps are a coins-only item in the seed: ₹349 is 1,396 coins,
    // and the delivery is in coins too.
    const quote = await mockCheckoutApi.quote(
      [{ itemId: 'wrist-wraps', quantity: 1, size: null, color: null }],
      'max',
    );

    expect(quote).toMatchObject({ paymentMode: 'coins', payable: 0 });
    expect(quote.inCoins).toMatchObject({
      goods: 1_396,
      shipping: 196,
      total: 1_592,
    });
    // The line carries the goods' coins; the delivery coins are the order's.
    expect(quote.lines[0]).toMatchObject({
      coinsUsed: 1_396,
      coinsValue: 1_396 * 25,
      moneyPaid: 0,
    });
  });

  test('coupons: the basket takes one that fits, refuses one that does not, the order spends it and a cancel gives it back', async () => {
    await signIn();
    const home = await mockAddressApi.create(ADDRESS);
    await expectApiError(
      () => mockCartApi.applyCoupon('WELCOME10'),
      'validation',
    );
    await mockCartApi.setLine({ itemId: 'resistance-bands', quantity: 1 });
    // ₹649 of goods: under FIT50's ₹799, over WELCOME10's ₹499.
    await expectApiError(() => mockCartApi.applyCoupon('fit50'), 'validation');
    const cart = await mockCartApi.applyCoupon(' welcome10 ');
    expect(cart.quote.coupon).toMatchObject({
      code: 'WELCOME10',
      discount: 6490,
      problem: null,
    });
    expect(cart.quote.total).toBe(64900 - 6490 + 4900);

    const placed = await mockCheckoutApi.place(
      { fromCart: true, addressId: home.id, coins: 0, couponCode: 'WELCOME10' },
      { idempotencyKey: 'coupon-1' },
    );
    expect(placed.order.coupon).toMatchObject({
      code: 'WELCOME10',
      discount: 6490,
    });
    expect((await mockCartApi.get()).quote.coupon).toBeNull();

    // Once per member; a cancel gives it back.
    await mockCartApi.setLine({ itemId: 'resistance-bands', quantity: 1 });
    await expectApiError(
      () => mockCartApi.applyCoupon('WELCOME10'),
      'validation',
    );
    await mockOrderApi.cancel(placed.order.id, { idempotencyKey: 'coupon-c' });
    expect(
      (await mockCartApi.applyCoupon('WELCOME10')).quote.coupon?.code,
    ).toBe('WELCOME10');
    expect((await mockCartApi.removeCoupon()).quote.coupon).toBeNull();
  });

  test('delivery preferences: kept trimmed, filled in under what the checkout sends, and copied onto the order', async () => {
    await signIn();
    expect(await mockAddressApi.deliveryPreferences()).toEqual({
      instructions: '',
      whatsappUpdates: false,
      leaveAtDoor: false,
    });
    expect(
      await mockAddressApi.setDeliveryPreferences({
        instructions: ' Ring twice ',
        leaveAtDoor: true,
      }),
    ).toEqual({
      instructions: 'Ring twice',
      whatsappUpdates: false,
      leaveAtDoor: true,
    });
    const home = await mockAddressApi.create(ADDRESS);
    const placed = await mockCheckoutApi.place(
      {
        lines: [{ itemId: 'cap', quantity: 1, size: null, color: null }],
        addressId: home.id,
        coins: 0,
        delivery: { whatsappUpdates: true },
      },
      { idempotencyKey: 'delivery-1' },
    );
    expect(placed.order.delivery).toEqual({
      instructions: 'Ring twice',
      whatsappUpdates: true,
      leaveAtDoor: true,
    });
  });

  test('reviews: one per user, verified for a buyer, summarised onto the item', async () => {
    await signIn();
    const home = await mockAddressApi.create(ADDRESS);
    const placed = await mockCheckoutApi.place(
      {
        lines: [{ itemId: 'yoga-mat', quantity: 1, size: null, color: null }],
        addressId: home.id,
        coins: 0,
      },
      { idempotencyKey: 'k' },
    );
    await mockCheckoutApi.pay(
      placed.order.id,
      { providerPaymentId: 'mockpay_2' },
      { idempotencyKey: 'p' },
    );

    await expectApiError(
      () => mockShopApi.writeReview('yoga-mat', { rating: 5, body: 'Great' }),
      'validation',
    );
    const mine = await mockShopApi.writeReview('yoga-mat', {
      rating: 4,
      title: 'Grippy',
      body: 'Stays put on a wooden floor.',
    });
    expect(mine).toMatchObject({ rating: 4, verified: true, mine: true });
    const edited = await mockShopApi.writeReview('yoga-mat', {
      rating: 5,
      body: 'Stays put on a wooden floor. Still grippy.',
    });
    expect(edited.id).toBe(mine.id);

    const page = await mockShopApi.reviews('yoga-mat');
    expect(page.summary).toEqual({
      average: 5,
      count: 1,
      histogram: [0, 0, 0, 0, 1],
    });
    expect(page.mine?.id).toBe(mine.id);
    expect((await mockShopApi.item('yoga-mat')).rating).toEqual({
      average: 5,
      count: 1,
    });
    expect(
      (await mockShopApi.items({ sort: 'rating', limit: 1 })).data[0].id,
    ).toBe('yoga-mat');

    await mockShopApi.deleteReview('yoga-mat');
    expect((await mockShopApi.item('yoga-mat')).rating).toEqual({
      average: 0,
      count: 0,
    });
  });
});

describe('the referral programme', () => {
  test('serves the code, the share text with it, and the amounts', async () => {
    const me = await mockReferralApi.me();
    expect(me.code).toBe(referralCode);
    expect(me.shareMessage).toContain(referralCode);
    expect(me.shareUrl).toContain(referralCode);
    expect(me.rewards).toMatchObject({
      inviter: REFERRAL_REWARD_COINS,
      invitee: REFERRAL_REWARD_COINS,
    });
    expect(me.stats.successful + me.stats.pending).toBe(me.referrals.length);
    expect(me).toMatchObject({ applied: null, canApply: true });
  });

  test('a code typed at sign-up is checked on the form and applied when the account is created', async () => {
    await expectApiError(
      () => mockAuthApi.signUp({ ...PAYLOAD, referralCode: 'NOPE999' }),
      'validation',
    );
    await mockAuthApi
      .signUp({ ...PAYLOAD, referralCode: 'NOPE999' })
      .catch(error => {
        expect((error as ApiError).fieldErrors).toHaveProperty('referralCode');
      });

    const challenge = await mockAuthApi.signUp({
      ...PAYLOAD,
      referralCode: 'ASHA2K7',
    });
    // Nothing applied until the code passes.
    expect((await mockReferralApi.me()).applied).toBeNull();
    await mockAuthApi.verifyOtp(challenge.verificationId, MOCK_RULES.otp);
    expect((await mockReferralApi.me()).applied).toMatchObject({
      code: 'ASHA2K7',
      inviterName: 'Asha',
      status: 'pending',
    });
  });

  test("applying a friend's code once is accepted; your own, an unknown one, or a second is refused", async () => {
    await expectApiError(
      () => mockReferralApi.apply(referralCode),
      'validation',
    );
    await expectApiError(() => mockReferralApi.apply('NOPE123'), 'not_found');

    const applied = await mockReferralApi.apply('asha 2k7');
    expect(applied.applied).toMatchObject({
      code: 'ASHA2K7',
      inviterName: 'Asha',
      status: 'pending',
    });
    expect(applied.canApply).toBe(false);

    await expectApiError(() => mockReferralApi.apply('RAVI9XB'), 'unknown');
    // Sign-out forgets it, like the rest of the mock's state.
    await mockAuthApi.signOut();
    expect((await mockReferralApi.me()).applied).toBeNull();
  });
});

describe('the streak', () => {
  test("answers with the server's figures for the seeded days", async () => {
    const streak = await mockStreakApi.get();
    expect(streak.currentStreak).toBe(7);
    expect(streak.longestStreak?.length).toBe(15);
    expect(streak.milestones.filter(m => m.achieved).map(m => m.days)).toEqual([
      7, 15,
    ]);
    expect(streak).toMatchObject({
      todayCovered: true,
      canRestore: false,
      restoreCostCoins: 50,
    });
  });

  test('refuses a freeze on a day already earned, with the server code', async () => {
    await expect(
      mockStreakApi.freeze({ idempotencyKey: 'k1' }),
    ).rejects.toMatchObject({
      code: 'STREAK_ALREADY_COVERED',
    });
  });

  test('refuses a restore with nothing to bridge', async () => {
    await expect(
      mockStreakApi.restore({ idempotencyKey: 'k2' }),
    ).rejects.toMatchObject({
      code: 'NOTHING_TO_RESTORE',
    });
  });
});

describe('mock challenges', () => {
  const today = todayIso();

  test('one challenge in full carries everything the detail screen reads', async () => {
    const [running] = await mockChallengeApi.board(today);
    const detail = await mockChallengeApi.detail(running.id, today);

    expect(detail.challenge.id).toBe(running.id);
    expect(detail.period.day).toBeGreaterThan(0);
    expect(detail.period.day).toBeLessThanOrEqual(detail.period.days);
    expect(detail.focus.remaining).toBe(
      Math.max(0, detail.focus.target - detail.focus.value),
    );
    expect(Date.parse(detail.focus.endsAt)).not.toBeNaN();
    expect(detail.rules.length).toBeGreaterThan(0);
    expect(detail.rules.at(-1)?.tone).toBe('caution');
    expect(detail.cta.label).toBeTruthy();
    expect(detail.shareText).toContain(detail.challenge.title);
  });

  test('the standings are ranked and the caller is placed among them', async () => {
    const detail = await mockChallengeApi.detail('ch-10k-steps', today);
    const ranks = detail.standings.map(p => p.rank);

    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(detail.me?.rank).toBeGreaterThan(0);
    expect(detail.joined).toBeGreaterThanOrEqual(detail.ranked);
  });

  test('a challenge that is not in the catalogue is a 404, not an empty screen', async () => {
    await expect(mockChallengeApi.detail('ch-nope', today)).rejects.toThrow(
      ApiError,
    );
  });
});

describe('mock achievements', () => {
  test('one badge in full carries everything the detail screen reads', async () => {
    const detail = await mockChallengeApi.achievement('a-10k-steps');

    expect(detail.title).toBe('10K Steps Champion');
    expect(detail.description).toBe('Walk 10,000 steps in a single day.');
    expect(detail.about).toContain('This achievement is awarded when you walk');
    expect(detail.progress.percent).toBeLessThanOrEqual(100);
    expect(detail.reward.coins).toBeGreaterThan(0);
    expect(detail.related.map(a => a.value)).toEqual(
      [...detail.related.map(a => a.value)].sort((a, b) => a - b),
    );
    expect(detail.related.some(a => a.id === 'a-10k-steps')).toBe(true);
    expect(detail.shareText).toContain('10K Steps Champion');
  });

  test('a locked badge claims no date and says what is left', async () => {
    const shelf = await mockChallengeApi.achievements();
    const locked = shelf.find(a => a.achievedAt === null)!;
    const detail = await mockChallengeApi.achievement(locked.id);

    expect(detail.unlocked).toBe(false);
    expect(detail.unlockedAt).toBeNull();
    expect(detail.progress.completedOn).toBeNull();
    expect(detail.progress.caption).toContain('to go');
    expect(detail.cheer.title).toBe('Keep going');
  });

  test('a badge that is not in the catalogue is a 404, not an empty screen', async () => {
    await expect(mockChallengeApi.achievement('a-nope')).rejects.toThrow(
      ApiError,
    );
  });
});

describe('mock streak history', () => {
  test('walks the calendar, so a day that never counted comes back missed', async () => {
    const page = await mockStreakApi.history(undefined, 40);

    expect(page.data.length).toBeGreaterThan(0);
    // Newest first.
    const dates = page.data.map(d => d.date);
    expect(dates).toEqual([...dates].sort().reverse());
    // The seeded streak has a gap in it, so the record has to show one.
    expect(page.data.some(d => d.status === 'missed')).toBe(true);
    expect(page.data.some(d => d.status === 'completed')).toBe(true);
    expect(page.total).toBeGreaterThanOrEqual(page.data.length);
  });

  test('numbers each day inside its own run, restarting after a gap', async () => {
    const { data } = await mockStreakApi.history(undefined, 40);
    const oldestFirst = [...data].reverse();

    let expected = 0;
    for (const entry of oldestFirst) {
      if (entry.status === 'missed') {
        expect(entry.day).toBeNull();
        expected = 0;
        continue;
      }
      expected += 1;
      expect(entry.day).toBe(expected);
    }
  });

  test('pages back with a cursor and stops at the first day on record', async () => {
    const first = await mockStreakApi.history(undefined, 5);
    expect(first.data).toHaveLength(5);
    expect(first.nextCursor).toBe(first.data[4].date);

    const second = await mockStreakApi.history(first.nextCursor!, 5);
    expect(second.data[0].date < first.data[4].date).toBe(true);
  });
});

describe('mock streak day', () => {
  test('words a counted day as the record words it, with the day in its run', async () => {
    const { data } = await mockStreakApi.history(undefined, 40);
    const counted = data.find(entry => entry.status === 'completed')!;
    const day = await mockStreakApi.day(counted.date);

    expect(day).toMatchObject({
      date: counted.date,
      status: 'completed',
      counted: true,
      day: counted.day,
      detail: counted.detail,
    });
    expect(day.title).toContain(`Day ${counted.day}`);
    expect(day.run?.length).toBeGreaterThanOrEqual(counted.day!);
    expect(day.metrics.map(metric => metric.id)).toEqual(
      expect.arrayContaining(['distance', 'activeMinutes', 'calories']),
    );
  });

  test('a missed day counts nothing and says what would have counted it', async () => {
    const { data } = await mockStreakApi.history(undefined, 40);
    const missed = data.find(entry => entry.status === 'missed')!;
    const day = await mockStreakApi.day(missed.date);

    expect(day).toMatchObject({
      status: 'missed',
      counted: false,
      day: null,
      run: null,
      goalMet: false,
    });
    expect(day.note).not.toBeNull();
  });

  test('a day still to come is upcoming, and pages nowhere forward', async () => {
    const today = (await mockStreakApi.get()).today;
    const tomorrow = addDays(today, 1);
    const day = await mockStreakApi.day(tomorrow);

    expect(day).toMatchObject({ status: 'upcoming', counted: false });
    expect(day.metrics).toEqual([]);
    expect(day.nextDate).toBeNull();
    expect(day.previousDate).toBe(today);
  });

  test("the day's log pages on an offset into that one day", async () => {
    const today = (await mockStreakApi.get()).today;
    const whole = await mockStreakApi.dayEvents(today, undefined, 100);
    expect(whole.total).toBe(whole.data.length);
    expect(whole.nextCursor).toBeNull();

    if (whole.total > 1) {
      const first = await mockStreakApi.dayEvents(today, undefined, 1);
      expect(first.data).toHaveLength(1);
      expect(first.nextCursor).toBe('1');
      const second = await mockStreakApi.dayEvents(today, first.nextCursor!, 1);
      expect(second.data[0].id).not.toBe(first.data[0].id);
    }
  });
});

describe('mock product page (RULES R21, R22)', () => {
  beforeEach(async () => {
    await mockAuthApi.signIn('a@b.com', 'secret');
  });

  test('fills the shelves without repeating a product, and remembers what was opened', async () => {
    await mockShopApi.related('hoodie');
    const page = await mockShopApi.related('tee');

    expect(page.sections.map(row => row.id)).toContain('details');
    expect(page.offers.length).toBeGreaterThan(0);
    expect(page.similar[0].id).toBe('tank-top');
    const shelves = [
      ...page.similar,
      ...page.moreForYou,
      ...page.recommended,
    ].map(item => item.id);
    expect(new Set(shelves).size).toBe(shelves.length);
    expect(shelves).not.toContain('tee');
    expect(page.recentlyViewed.map(item => item.id)).toEqual(['hoodie']);
  });

  test('a question waits for the team, seen only by its asker, and can be taken down', async () => {
    const before = await mockShopApi.questions('tee');
    expect(before.total).toBeGreaterThan(0);
    expect(before.data.every(row => row.status === 'answered')).toBe(true);

    await expect(mockShopApi.askQuestion('tee', 'Why?')).rejects.toMatchObject({
      status: 422,
    });
    const asked = await mockShopApi.askQuestion(
      'tee',
      'Does it shrink after a wash?',
    );
    expect(asked).toMatchObject({
      status: 'pending',
      mine: true,
      answer: null,
    });

    const after = await mockShopApi.questions('tee');
    expect(after.data[0].id).toBe(asked.id);
    expect(after.total).toBe(before.total);

    await mockShopApi.deleteQuestion('tee', asked.id);
    expect(
      (await mockShopApi.questions('tee')).data.map(row => row.id),
    ).not.toContain(asked.id);
  });
});
