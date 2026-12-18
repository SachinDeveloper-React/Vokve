import { config } from '../../constants/config';
import { SLOT_RULES } from '../../constants/reminderSlots';
import {
  REFERRAL_REWARD_COINS,
  dietPlanRotation,
  healthHighlights,
  foodLibrary,
  quickAddFoodIds,
  seedFoodEntries,
  healthTip,
  hydrationHighlights,
  hydrationTip,
  nutritionTip,
  leaderboardHighlights,
  referralCode,
  seedCoinTransactions,
  seedNotifications,
  seedAchievements,
  seedChallenges,
  seedLeaderboard,
  seedReferrals,
  seedStreak,
  seedVitals,
  shopDepartmentRows,
  shopItems,
  shopPlacesOf,
  shopShelves,
  workoutTemplates,
} from '../../constants/seedData';
import {
  achievementSchema,
  dietPlanDaySchema,
  dietPlanDetailSchema,
  dietPlanSummarySchema,
  foodItemSchema,
  foodLibraryPageSchema,
  foodSuggestionsSchema,
  shopCategorySummarySchema,
  shopDepartmentSummarySchema,
  shopSuggestionsSchema,
  productDeliverySchema,
  productRelatedSchema,
  shopAdsSchema,
  healthScoreSchema,
  nutritionDaySchema,
  nutritionProfileSchema,
  contentTipSchema,
  referralCardsSchema,
  type ReferralCard,
  DEFAULT_APP_HOME_LAYOUT,
  hydrationDaySchema,
  hydrationHistorySchema,
  hydrationReminderPlanSchema,
  hydrationStatsSchema,
  reminderSoundSchema,
  activityConfigSchema,
  activityRangeSchema,
  authResponseSchema,
  achievementDetailSchema,
  challengeDetailSchema,
  challengeSchema,
  dailyActivitySchema,
  deviceAttestationResultSchema,
  leaderboardBoardSchema,
  leaderboardHistorySchema,
  leaderboardRulesSchema,
  stepGoalSchema,
  stepIngestResultSchema,
  stepSourcesReportSchema,
  streakDayDetailSchema,
  streakDayEventsPageSchema,
  streakHistoryPageSchema,
  streakRestoreResultSchema,
  streakSummarySchema,
  userSchema,
  userSettingsSchema,
  verificationChallengeSchema,
  vitalReadingSchema,
  vitalsLatestSchema,
  workoutSchema,
  type AccountSession,
  type ActivityLevel,
  type Address,
  type AppNotification,
  type AuthResponse,
  type Cart,
  type Challenge,
  type CheckoutResult,
  type ContentTopic,
  type DietType,
  type FoodEntry,
  type FoodItem,
  type MealPlan,
  type NutritionTotals,
  type PlannedMeal,
  type HydrationReminderPlan,
  type ReminderSound,
  type NutritionProfile,
  type VitalReading,
  type NotificationPreferences,
  type AppGuide,
  type Order,
  type OrderFilter,
  type OrderStatus,
  type PaymentMethod,
  type PaymentMode,
  type PrivacySettings,
  type ProfileBadge,
  type ProfileSummary,
  type PurchaseLine,
  type Quote,
  type ReferralProgram,
  type Review,
  type ShopAd,
  type ShopBanner,
  type ShopConfig,
  type ShopItem,
  type ShopQuestion,
  type DeletionConfirmation,
  type SignInMethods,
  type SignInProvider,
  type SupportFaq,
  type SupportTopic,
  type SupportTicket,
  type CoinTransaction,
  type DailyActivity,
  type StepIngestResult,
  type StreakRun,
  type StreakDayDetail,
  type StreakDayEvent,
  type StreakDayEventsPage,
  type StreakHistoryPage,
  type StreakSummary,
  type AppliedCoupon,
  type BlockedMember,
  type DeliveryPreferences,
  type User,
  type UserSettings,
  type VerificationChallenge,
  type Workout,
  type WorkoutTemplate,
} from '../../types/models';
import type { CompleteProfilePayload, SignUpPayload } from '../../types/forms';
import { formatCoins, formatMoney } from '../../utils/format';
import { logger } from '../../utils/logger';
import { ApiError } from './errors';
import type {
  AccountApi,
  ActivityApi,
  AddressApi,
  AppApi,
  AuthApi,
  CartApi,
  ChallengeApi,
  CheckoutApi,
  ContentApi,
  HydrationApi,
  DeviceApi,
  LeaderboardApi,
  NotificationApi,
  NotificationPreferencesApi,
  NutritionApi,
  OrderApi,
  ReferralApi,
  SettingsApi,
  ShopApi,
  StreakApi,
  SupportApi,
  TelemetryApi,
  UserApi,
  VitalsApi,
  WalletApi,
  WishlistApi,
  WorkoutApi,
} from './contracts';

/**
 * An in-memory stand-in for the backend, so the whole app can be built and
 * demonstrated before there is one.
 *
 * Two rules keep it from becoming a liability. It implements the same
 * contracts as the real endpoints, so it cannot drift out of step with them
 * unnoticed; and every response it returns is parsed through the very same zod
 * schemas the real client validates against, so a mock that has gone stale
 * fails loudly here rather than producing a screen full of `undefined`.
 *
 * State lives in module scope, which means it resets on every reload — that is
 * the intent. Persisted fake data is the thing that eventually gets mistaken
 * for real data.
 */

/** Everything the mock will and will not accept, in one place. */
export const MOCK_RULES = {
  /** The only code `verifyOtp` accepts. Any other six digits are rejected. */
  otp: '123456',
  /**
   * An email or phone containing this is treated as already registered, so the
   * "that number is taken" path can be seen without a second account.
   */
  takenMarker: 'taken',
  /** Sign in with this password to exercise the failure path. */
  rejectedPassword: 'wrongpass',
} as const;

/** Mirrors the real challenge's timings so both clocks can be watched run out. */
const OTP_LIFETIME_SECONDS = 105;
const RESEND_COOLDOWN_SECONDS = 27;

const SESSION_HOURS = 12;

interface PendingSignUp {
  payload: SignUpPayload;
  expiresAt: number;
  resendAt: number;
  /** Which code this is — the phone's, or the email's that follows it. */
  channel?: 'sms' | 'email';
  /**
   * What passing it unlocks. A step-up code proves the user, not a contact,
   * and answers with a token; a contact change moves the address it was
   * sent to onto the account.
   */
  purpose?: 'step_up' | 'change_email' | 'change_phone';
}

const pendingSignUps = new Map<string, PendingSignUp>();

/** The account the mock is currently pretending exists. */
let currentUser: User | null = null;

let idCounter = 0;
const nextId = (prefix: string) => `${prefix}_${(idCounter += 1)}`;

const delay = () =>
  new Promise<void>(resolve => setTimeout(resolve, config.mockLatencyMs));

const secondsUntil = (timestamp: number) =>
  Math.max(0, Math.round((timestamp - Date.now()) / 1000));

function makeUser(
  payload?: SignUpPayload,
  provenBy: 'email' | 'sms' = 'email',
): User {
  const now = new Date().toISOString();
  return userSchema.parse({
    id: nextId('usr'),
    createdAt: now,
    // A fresh sign-up has proven exactly the contact its code went to; a
    // returning mock user has done both.
    emailVerifiedAt: payload ? (provenBy === 'email' ? now : null) : now,
    phoneVerifiedAt: payload ? (provenBy === 'sms' ? now : null) : now,
    // Sign-up has no name field, so one is derived from the email local part
    // rather than left blank — a greeting reading "Welcome, !" is the kind of
    // thing that ships.
    name: payload
      ? payload.email.split('@')[0].replace(/[._-]+/g, ' ')
      : 'Sachin Kumar',
    email: payload?.email ?? 'sachin@example.com',
    dateOfBirth: payload?.dateOfBirth ?? '1995-04-17',
    phone: payload?.phone ?? '+919876543210',
    gender: payload?.gender ?? 'male',
    // Left blank on purpose for a fresh sign-up: onboarding is what fills
    // these in, and seeding them would skip the step being built.
    heightCm: payload ? null : 175,
    weightKg: payload ? null : 72,
    profileCompletedAt: payload ? null : new Date().toISOString(),
    streakDays: 5,
  });
}

function makeAuthResponse(user: User): AuthResponse {
  return authResponseSchema.parse({
    user,
    tokens: {
      accessToken: nextId('mock.access'),
      refreshToken: nextId('mock.refresh'),
      expiresAt: Date.now() + SESSION_HOURS * 3600_000,
    },
  });
}

function makeChallenge(
  verificationId: string,
  pending: PendingSignUp,
): VerificationChallenge {
  const channel = pending.channel ?? 'sms';
  return verificationChallengeSchema.parse({
    verificationId,
    phone: channel === 'sms' ? pending.payload.phone : '',
    channel,
    target:
      channel === 'email'
        ? `${pending.payload.email.slice(0, 1)}•••@${
            pending.payload.email.split('@')[1] ?? ''
          }`
        : `${pending.payload.phone.slice(
            0,
            3,
          )}••••••${pending.payload.phone.slice(-4)}`,
    codeLength: MOCK_RULES.otp.length,
    expiresInSeconds: secondsUntil(pending.expiresAt),
    resendInSeconds: secondsUntil(pending.resendAt),
    purpose: pending.purpose ?? null,
    // The mock's one code, surfaced the way the dev server surfaces its own.
    devCode: MOCK_RULES.otp,
  });
}

export const mockAuthApi: AuthApi = {
  /**
   * The mock cannot verify a Google token and does not pretend to: it
   * takes any non-empty one and signs the mock member in. What it does
   * keep honest is the shape — an account that arrived through Google
   * has a proved email and no phone (RULES O5, O7), which is the state
   * the spending gate and the profile prompts have to cope with.
   */
  async google(idToken) {
    await delay();
    if (!idToken) {
      throw new ApiError(
        'unauthorized',
        'That Google sign-in could not be verified.',
        401,
      );
    }
    currentUser = currentUser ?? makeUser();
    currentUser = {
      ...currentUser,
      phone: null,
      phoneVerifiedAt: null,
      emailVerifiedAt: currentUser.emailVerifiedAt ?? new Date().toISOString(),
    };
    return makeAuthResponse(currentUser);
  },

  /**
   * Apple, the same way: any non-empty token and nonce sign the mock
   * member in, with a proved email and no phone. The name Apple hands
   * over on a first sign-in names an account that has none, as the
   * server does, and never renames one.
   */
  async apple({ idToken, nonce, fullName }) {
    await delay();
    if (!idToken || !nonce) {
      throw new ApiError(
        'unauthorized',
        'That Apple sign-in could not be verified.',
        401,
      );
    }
    currentUser = currentUser ?? makeUser();
    const name = [fullName?.givenName, fullName?.familyName]
      .filter(Boolean)
      .join(' ');
    currentUser = {
      ...currentUser,
      name: currentUser.name || name,
      phone: null,
      phoneVerifiedAt: null,
      emailVerifiedAt: currentUser.emailVerifiedAt ?? new Date().toISOString(),
    };
    return makeAuthResponse(currentUser);
  },

  /**
   * Facebook, the same way — except that Facebook's email is not proved
   * (RULES O18), so a member who arrives through it has neither contact
   * verified until they enter a code.
   */
  async facebook(proof) {
    await delay();
    if (
      !('accessToken' in proof ? proof.accessToken : proof.authenticationToken)
    ) {
      throw new ApiError(
        'unauthorized',
        'That Facebook sign-in could not be verified.',
        401,
      );
    }
    currentUser = currentUser ?? makeUser();
    currentUser = { ...currentUser, phone: null, phoneVerifiedAt: null };
    return makeAuthResponse(currentUser);
  },

  /**
   * The mock always knows the identity, so it never answers
   * `IDENTITY_NOT_LINKED`; this is only reached with a token a real server
   * handed out, and signs the mock member in the same way.
   */
  async createFromIdentity(linkToken) {
    await delay();
    if (!linkToken) {
      throw new ApiError(
        'unknown',
        'That sign-in has expired. Connect it again from Account → Security.',
        410,
        null,
        'IDENTITY_LINK_EXPIRED',
      );
    }
    currentUser = currentUser ?? makeUser();
    return makeAuthResponse(currentUser);
  },

  async signIn(email, password) {
    await delay();

    if (password === MOCK_RULES.rejectedPassword) {
      throw new ApiError(
        'unauthorized',
        'That email or password is not right.',
        401,
      );
    }

    currentUser = currentUser ?? makeUser();
    return makeAuthResponse(currentUser);
  },

  async signUp(payload) {
    await delay();

    const marker = MOCK_RULES.takenMarker;
    if (payload.email.includes(marker) || payload.phone.includes(marker)) {
      throw new ApiError(
        'validation',
        'An account with those details already exists.',
        422,
      );
    }
    // A code is checked on the form, on its field, the way the server does —
    // before any code goes out.
    if (payload.referralCode && !MOCK_FRIEND_CODES.has(payload.referralCode)) {
      throw new ApiError(
        'validation',
        'Check the highlighted fields.',
        422,
        {
          referralCode:
            'That code does not match anyone. Check it with your friend.',
        },
        'VALIDATION_FAILED',
      );
    }

    // Email first, as the server does while there is no SMS provider
    // (`otp.signupChannel`); the phone is asked for later, once there is.
    const verificationId = nextId('ver');
    pendingSignUps.set(verificationId, {
      payload,
      channel: 'email',
      expiresAt: Date.now() + OTP_LIFETIME_SECONDS * 1000,
      resendAt: Date.now() + RESEND_COOLDOWN_SECONDS * 1000,
    });

    logger.info(
      'mockApi',
      `OTP for ${payload.email} is ${MOCK_RULES.otp} (mock backend)`,
    );

    return makeChallenge(verificationId, pendingSignUps.get(verificationId)!);
  },

  async verifyOtp(verificationId, code) {
    await delay();

    const pending = pendingSignUps.get(verificationId);
    if (!pending) {
      throw new ApiError(
        'not_found',
        'That sign-up has expired. Please start again.',
        404,
      );
    }

    if (Date.now() > pending.expiresAt) {
      throw new ApiError(
        'validation',
        'That code has expired. Ask for a new one.',
        422,
      );
    }

    if (code !== MOCK_RULES.otp) {
      throw new ApiError(
        'validation',
        'That code is not right. Check it and try again.',
        422,
      );
    }

    pendingSignUps.delete(verificationId);

    // A contact change: passing the code is what moves the address onto the
    // account, exactly as the server does it.
    if (
      currentUser &&
      (pending.purpose === 'change_email' || pending.purpose === 'change_phone')
    ) {
      currentUser =
        pending.purpose === 'change_email'
          ? {
              ...currentUser,
              email: pending.payload.email,
              emailVerifiedAt: new Date().toISOString(),
            }
          : {
              ...currentUser,
              phone: pending.payload.phone,
              phoneVerifiedAt: new Date().toISOString(),
            };
      return makeAuthResponse(currentUser);
    }

    // A step-up: the session is refreshed and the proof rides with it,
    // remembered so the redeem that follows can recognise and spend it.
    if (currentUser && pending.purpose === 'step_up') {
      const stepUpToken = nextId('mock.stepup');
      mockStepUps.add(stepUpToken);
      return authResponseSchema.parse({
        ...makeAuthResponse(currentUser),
        stepUpToken,
      });
    }

    // A verification on an account that already exists — the email asked
    // for by the banner, or a phone once SMS exists — stamps that contact.
    if (currentUser && pending.channel === 'email') {
      currentUser = userSchema.parse({
        ...currentUser,
        emailVerifiedAt: new Date().toISOString(),
      });
      return makeAuthResponse(currentUser);
    }

    // The sign-up code: the account exists from here, with the contact the
    // code went to proven. The server would now send the other contact its
    // code if that channel could deliver; the mock has no SMS, so it does
    // what the server does without one — nothing, and no `nextVerification`.
    currentUser = makeUser(pending.payload, pending.channel ?? 'email');
    // The friend's code the form carried opens the referral with the account.
    if (pending.payload.referralCode) {
      mockApplied = {
        code: pending.payload.referralCode,
        inviterName:
          pending.payload.referralCode === 'ASHA2K7' ? 'Asha' : 'Ravi',
        status: 'pending',
        rewardCoins: REFERRAL_REWARD_COINS,
        appliedAt: new Date().toISOString(),
      };
    }
    return makeAuthResponse(currentUser);
  },

  async sendEmailOtp() {
    await delay();
    if (!currentUser) {
      throw new ApiError(
        'unauthorized',
        'Your session has expired.',
        401,
        null,
        'UNAUTHORIZED',
      );
    }
    const emailId = nextId('ver');
    const pending: PendingSignUp = {
      payload: {
        email: currentUser.email,
        phone: currentUser.phone ?? '',
        password: '',
        dateOfBirth: currentUser.dateOfBirth ?? '',
        gender: currentUser.gender ?? 'other',
      },
      channel: 'email',
      expiresAt: Date.now() + OTP_LIFETIME_SECONDS * 1000,
      resendAt: Date.now() + RESEND_COOLDOWN_SECONDS * 1000,
    };
    pendingSignUps.set(emailId, pending);
    return makeChallenge(emailId, pending);
  },

  async stepUp() {
    await delay();
    if (!currentUser) {
      throw new ApiError(
        'unauthorized',
        'Your session has expired.',
        401,
        null,
        'UNAUTHORIZED',
      );
    }
    const id = nextId('ver');
    const pending: PendingSignUp = {
      payload: {
        email: currentUser.email,
        phone: currentUser.phone ?? '',
        password: '',
        dateOfBirth: currentUser.dateOfBirth ?? '',
        gender: currentUser.gender ?? 'other',
      },
      channel: 'email',
      purpose: 'step_up',
      expiresAt: Date.now() + OTP_LIFETIME_SECONDS * 1000,
      resendAt: Date.now() + RESEND_COOLDOWN_SECONDS * 1000,
    };
    pendingSignUps.set(id, pending);
    return makeChallenge(id, pending);
  },

  async resendOtp(verificationId) {
    await delay();

    const pending = pendingSignUps.get(verificationId);
    if (!pending) {
      throw new ApiError(
        'not_found',
        'That sign-up has expired. Please start again.',
        404,
      );
    }

    // Both clocks restart, exactly as a real resend would: the new code has its
    // own lifetime, and the cooldown begins again from now.
    const refreshed: PendingSignUp = {
      ...pending,
      expiresAt: Date.now() + OTP_LIFETIME_SECONDS * 1000,
      resendAt: Date.now() + RESEND_COOLDOWN_SECONDS * 1000,
    };
    pendingSignUps.set(verificationId, refreshed);

    logger.info(
      'mockApi',
      `OTP resent for ${refreshed.payload.phone}, still ${MOCK_RULES.otp}`,
    );

    return makeChallenge(verificationId, refreshed);
  },

  async forgotPassword(identifier) {
    await delay();
    const isEmail = identifier.includes('@');
    const id = nextId('ver');
    const pending: PendingSignUp = {
      payload: {
        email: isEmail ? identifier.toLowerCase() : 'sachin@example.com',
        phone: isEmail ? '+919876543210' : identifier.replace(/[\s-]/g, ''),
        password: '',
        dateOfBirth: '',
        gender: 'other',
      },
      channel: isEmail ? 'email' : 'sms',
      expiresAt: Date.now() + OTP_LIFETIME_SECONDS * 1000,
      resendAt: Date.now() + RESEND_COOLDOWN_SECONDS * 1000,
    };
    pendingSignUps.set(id, pending);
    logger.info(
      'mockApi',
      `Reset code for ${identifier} is ${MOCK_RULES.otp} (mock backend)`,
    );
    return makeChallenge(id, pending);
  },

  async resetPassword(verificationId, code) {
    await delay();
    const pending = pendingSignUps.get(verificationId);
    if (!pending) {
      throw new ApiError(
        'not_found',
        'This code is no longer valid. Request a new one.',
        404,
      );
    }
    if (code !== MOCK_RULES.otp) {
      throw new ApiError(
        'validation',
        'That code is not right. Check it and try again.',
        422,
      );
    }
    pendingSignUps.delete(verificationId);
    return { ok: true };
  },

  async signOut() {
    await delay();
    currentUser = null;
    pendingSignUps.clear();
    mockFeed = seedNotifications.map(entry => ({ ...entry }));
    mockStock = new Map(
      shopItems.map(item => [item.id, item.inStock ? 25 : 0]),
    );
    mockOrders = [];
    mockAddresses = [];
    mockBalance = null;
    mockCart = [];
    mockCartCoupon = null;
    mockCouponUses = new Map();
    mockDelivery = { ...NO_DELIVERY_PREFERENCES };
    mockWishlist = [];
    mockReviews = [];
    mockReviewPhotos = {};
    mockReportedReviews = new Set();
    mockViews = [];
    mockQuestions = MOCK_TEAM_QUESTIONS.map(row => ({ ...row }));
    mockPrivacy = {
      analytics: true,
      personalisedOffers: true,
      shareNameWithReferrer: true,
    };
    mockDeletion = { scheduledAt: null, purgeAt: null, reason: null };
    mockTickets = [];
    mockApplied = null;
    mockAttestationChallenges = new Map();
    mockAttestedKeys = new Set();
    mockActivityDays = new Map();
    mockNonces = new Map();
    mockIngested = new Map();
    mockIntegrityAt = 0;
    mockSnapshots = new Map();
    mockSettings = { ...MOCK_DEFAULT_SETTINGS };
    mockGoalChosenAt = null;
    mockStreak = mockFreshStreak();
    mockWater = new Map();
    mockPlan = mockDefaultPlan();
    mockNutritionProfile = mockDefaultNutrition();
    mockCustomFoods = [];
    mockFood = new Map(seedFoodEntries.map(entry => [entry.id, entry]));
    mockVitals = new Map(
      seedVitals
        .filter(reading => reading.kind !== 'bmi')
        .map(reading => [reading.id, reading]),
    );
    return { ok: true };
  },
};

export const mockUserApi: UserApi = {
  async me() {
    await delay();

    if (!currentUser) {
      // The same 401 the real API returns for a dead token, so the store's
      // session-restore path is exercised rather than bypassed.
      throw new ApiError(
        'unauthorized',
        'Your session has expired.',
        401,
        null,
        'UNAUTHORIZED',
      );
    }
    return currentUser;
  },

  async updateProfile(patch) {
    await delay();

    if (!currentUser) {
      throw new ApiError(
        'unauthorized',
        'Your session has expired.',
        401,
        null,
        'UNAUTHORIZED',
      );
    }
    const weightBefore = currentUser.weightKg;
    currentUser = userSchema.parse({ ...currentUser, ...patch });

    // A weight saved on the profile is the same figure the health screen
    // keeps (RULES V4), so the server records it as a reading — and so does
    // the mock, or the health tile would disagree with the profile here and
    // nowhere else.
    if (typeof patch.weightKg === 'number' && patch.weightKg !== weightBefore) {
      const id = `profile-${Date.now()}`;
      mockVitals.set(
        id,
        vitalReadingSchema.parse({
          id,
          kind: 'weight',
          value: patch.weightKg,
          secondary: null,
          recordedAt: new Date().toISOString(),
        }),
      );
    }
    return currentUser;
  },

  async completeProfile(payload: CompleteProfilePayload) {
    await delay();

    if (!currentUser) {
      throw new ApiError(
        'unauthorized',
        'Your session has expired.',
        401,
        null,
        'UNAUTHORIZED',
      );
    }

    currentUser = userSchema.parse({
      ...currentUser,
      name: payload.name,
      heightCm: payload.heightCm,
      weightKg: payload.weightKg,
      units: payload.units,
      // The stamp is the whole point of this call: it is what moves the app
      // past onboarding on the next launch.
      profileCompletedAt: new Date().toISOString(),
    });
    return currentUser;
  },
  async uploadAvatar({ data, contentType }) {
    await delay();
    if (!currentUser) {
      throw new ApiError(
        'unauthorized',
        'Your session has expired.',
        401,
        null,
        'UNAUTHORIZED',
      );
    }
    // The mock keeps the bytes as a data URL, which is what a real server's
    // media URL stands in for: the `Avatar` renders either without caring.
    currentUser = {
      ...currentUser,
      avatarUrl: `data:${contentType};base64,${data}`,
    };
    return currentUser;
  },

  async removeAvatar() {
    await delay();
    if (!currentUser) {
      throw new ApiError(
        'unauthorized',
        'Your session has expired.',
        401,
        null,
        'UNAUTHORIZED',
      );
    }
    currentUser = { ...currentUser, avatarUrl: null };
    return currentUser;
  },

  async reportSessionEnds(reports) {
    await delay();
    const userId = currentUser?.id;
    return { accepted: reports.filter(report => report.userId === userId).length };
  },
};

/** A new account's settings, as the server creates them. */
const MOCK_DEFAULT_SETTINGS: UserSettings = {
  units: 'metric',
  dailyStepGoal: 10_000,
  dailyWaterGoalMl: 2500,
  restTimerSeconds: 90,
  hapticsEnabled: true,
  workoutRemindersEnabled: true,
  keepAwakeDuringWorkout: true,
};
let mockSettings: UserSettings = { ...MOCK_DEFAULT_SETTINGS };

/** ⚙ `activity.goal` as the server ships it (D-55). */
const MOCK_GOAL = {
  min: 3000,
  max: 20_000,
  increment: 500,
  historyDays: 14,
  minDaysWithSteps: 5,
  typicalByLevel: {
    sedentary: 4000,
    light: 6000,
    moderate: 8500,
    active: 11_000,
    athlete: 13_000,
  } as Record<ActivityLevel, number>,
  stretch: 2000,
};
/** When the goal was last saved; null while it is the default. */
let mockGoalChosenAt: string | null = null;

export const mockSettingsApi: SettingsApi = {
  async get() {
    await delay();
    return mockSettings;
  },
  /**
   * Validated by the same schema the server's clamps mirror, and the step
   * goal against its range as the server checks it; saving a goal marks it
   * chosen.
   */
  async update(patch) {
    await delay();
    const next = userSettingsSchema.safeParse({ ...mockSettings, ...patch });
    const goal = patch.dailyStepGoal;
    if (goal !== undefined && (goal < MOCK_GOAL.min || goal > MOCK_GOAL.max)) {
      throw new ApiError('validation', 'Check the highlighted fields.', 422, {
        dailyStepGoal: `Choose a goal between ${MOCK_GOAL.min.toLocaleString(
          'en-IN',
        )} and ${MOCK_GOAL.max.toLocaleString('en-IN')} steps.`,
      });
    }
    if (!next.success) {
      throw new ApiError('validation', 'Check the highlighted fields.', 422);
    }
    if (goal !== undefined) {
      mockGoalChosenAt = new Date().toISOString();
    }
    mockSettings = next.data;
    return mockSettings;
  },
};

/** Built from the same seed the workout screens already read. */
export const mockWorkoutApi: WorkoutApi = {
  async templates(): Promise<WorkoutTemplate[]> {
    await delay();
    return workoutTemplates;
  },

  async history() {
    await delay();
    // Nothing yet: a fresh account has no history, and inventing one makes the
    // empty state impossible to look at.
    return { data: [] as Workout[], nextCursor: null };
  },

  async save(workout): Promise<Workout> {
    await delay();
    // Echoed back through the schema, the way a real save returns the stored
    // record rather than the one that was sent.
    return workoutSchema.parse(workout);
  },
};

/**
 * The attestation the mock holds: the challenge each device was last handed,
 * and every key a device has proven. Keys rather than devices, because a
 * snapshot names the key that signed it and not the device it came from.
 */
let mockAttestationChallenges = new Map<string, string>();
let mockAttestedKeys = new Set<string>();

/** How long a challenge or a nonce stays live, as the server keeps them. */
const MOCK_CHALLENGE_TTL_MS = 10 * 60_000;

export const mockDeviceApi: DeviceApi = {
  async register(profile) {
    await delay();
    return {
      deviceId: `dev_mock_${profile.installId.slice(0, 8)}`,
      trustTier: 'normal' as const,
      mustUpgrade: false,
      minVersion: '1.0.0',
    };
  },
  async setPushToken() {
    await delay();
    return { ok: true };
  },
  async setLocalReminders() {
    await delay();
    return { ok: true };
  },
  async setAppIcon() {
    await delay();
    return { ok: true };
  },
  async attestationChallenge(deviceId) {
    await delay();
    const challenge = nextId('chl');
    mockAttestationChallenges.set(deviceId, challenge);
    return {
      challenge,
      expiresAt: new Date(Date.now() + MOCK_CHALLENGE_TTL_MS).toISOString(),
    };
  },
  /**
   * Takes the key on trust: the real server checks the chain up to Google's
   * root and finds its own challenge inside the leaf, which a mock cannot.
   * It does insist a challenge was asked for first, so the order of the two
   * calls is exercised.
   */
  async submitAttestation(deviceId, attestation) {
    await delay();
    if (!mockAttestationChallenges.has(deviceId)) {
      throw new ApiError(
        'unknown',
        'That attestation has no challenge behind it. Ask for a new one.',
        409,
        null,
        'ATTESTATION_CHALLENGE_INVALID',
      );
    }
    mockAttestationChallenges.delete(deviceId);
    mockAttestedKeys.add(attestation.keyId);
    return deviceAttestationResultSchema.parse({
      keyId: attestation.keyId,
      attested: attestation.attested && attestation.certificateChain.length > 0,
      securityLevel: attestation.securityLevel,
    });
  },
};

/** The server's default page size, so the mock pages exactly where it would. */
const TRANSACTION_PAGE_SIZE = 20;

/**
 * The same calendar-month rule the server applies (RULES E12), so the figure
 * the mock hands back is the one the wallet would show against a backend —
 * a lifetime total labelled "this month" is the kind of mock drift the
 * contracts exist to catch.
 */
function monthSummaryOf(transactions: CoinTransaction[]) {
  const now = new Date();
  let earned = 0;
  let spent = 0;
  for (const entry of transactions) {
    const at = new Date(entry.createdAt);
    if (
      at.getMonth() !== now.getMonth() ||
      at.getFullYear() !== now.getFullYear()
    ) {
      continue;
    }
    if (entry.amount > 0) earned += entry.amount;
    else spent += -entry.amount;
  }
  return { earned, spent, net: earned - spent };
}

export const mockWalletApi: WalletApi = {
  async get() {
    await delay();
    const balance = seedCoinTransactions.reduce((sum, t) => sum + t.amount, 0);
    const earned = seedCoinTransactions
      .filter(t => t.amount > 0)
      .reduce((s, t) => s + t.amount, 0);
    return {
      balance,
      pending: 0,
      pendingReleaseAt: null,
      lifetimeEarned: earned,
      expiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString(),
      expiryDaysLeft: 90,
      expiryWindowDays: 90,
      expiryWarnDays: [14, 3],
      // Workout is deliberately off the row (⚙ `coins.historyFilters`): its
      // coins still show under "All", it just has no chip of its own.
      historyFilters: [
        'steps',
        'streak',
        'challenge',
        'referral',
        'purchase',
        'refund',
      ],
      monthSummary: monthSummaryOf(seedCoinTransactions),
      dailyCap: 300,
      earnedToday: 60,
      remainingToday: 240,
      stepUpThreshold: MOCK_STEP_UP_THRESHOLD,
    };
  },
  /**
   * Pages the way the server does: the cursor is the id of the last row
   * handed out, and the next page starts just after it. An unknown cursor
   * starts from the top rather than failing — the real one would 400, but a
   * mock that refuses stale cursors only ever gets in the way of a demo.
   */
  async transactions(query = {}) {
    await delay();
    const limit = Math.min(
      100,
      Math.max(1, query.limit ?? TRANSACTION_PAGE_SIZE),
    );
    const rows = query.source
      ? seedCoinTransactions.filter(t => t.source === query.source)
      : seedCoinTransactions;
    const after = query.cursor
      ? rows.findIndex(t => t.id === query.cursor)
      : -1;
    const data = rows.slice(after + 1, after + 1 + limit);
    const last = data[data.length - 1];
    const hasMore = last !== undefined && rows.indexOf(last) < rows.length - 1;
    return { data, nextCursor: hasMore ? last.id : null };
  },
  async earnRules() {
    await delay();
    return [
      {
        source: 'steps' as const,
        title: 'Walk',
        detail: 'Per 100 verified steps',
        reward: 0.095,
      },
      {
        source: 'workout' as const,
        title: 'Finish a workout',
        detail: 'Any logged session',
        reward: 100,
      },
      {
        source: 'streak' as const,
        title: 'Keep a streak',
        detail: '7 days in a row',
        reward: 50,
      },
      {
        source: 'referral' as const,
        title: 'Invite a friend',
        detail: 'Once they verify their number and email',
        reward: 20,
      },
    ];
  },
};

// ─── Challenges ────────────────────────────────────────────────────────────

/** The last day of the period `date` falls in — the server's rule (RULES C6). */
function mockPeriodEnd(cadence: Challenge['cadence'], date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  if (cadence === 'daily') return date;
  if (cadence === 'weekly') {
    const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
    return new Date(Date.UTC(y, m - 1, d + 6 - weekday))
      .toISOString()
      .slice(0, 10);
  }
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** The first day of the period `date` falls in — the mirror of `mockPeriodEnd`. */
function mockPeriodStart(cadence: Challenge['cadence'], date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  if (cadence === 'daily') return date;
  if (cadence === 'weekly') {
    const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
    return new Date(Date.UTC(y, m - 1, d - weekday)).toISOString().slice(0, 10);
  }
  return `${date.slice(0, 7)}-01`;
}

const MOCK_METRIC_WORDS: Record<Challenge['metric'], string> = {
  steps: 'steps',
  calories: 'calories',
  minutes: 'active minutes',
  days: 'days',
  workouts: 'workouts',
};

const MOCK_CADENCE_WORD: Record<Challenge['cadence'], string> = {
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
};

/** Local midnight at the start of `date`, as the instant a countdown runs to. */
function mockMidnight(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toISOString();
}

/** `days` on from an ISO day, crossing month and year ends. */
function addMockDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const mockDays = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

/** The mock step goal — the server's default, and what the mock profile shows. */
const MOCK_STEP_GOAL = 10_000;

/**
 * The display name and the reward each badge carries on the server
 * (`achievement_definitions.title` / `.rewardCoins`). Kept beside the mock
 * rather than in `seedData`, which mirrors the shelf the server serves and
 * has no column for either.
 */
const MOCK_ACHIEVEMENT_TITLES: Record<string, string> = {
  'a-10k-steps': '10K Steps Champion',
  'a-cal-burner': 'Calorie Burner',
  'a-active-30': 'Active 30 Achiever',
  'a-7-day-streak': '7 Day Streaker',
  'a-first-challenge': 'First Challenge Finisher',
  'a-15k-steps': '15K Steps Champion',
  'a-cal-crusher': 'Calorie Crusher',
  'a-active-60': 'Active 60 Achiever',
  'a-30-day-streak': '30 Day Streaker',
  'a-ten-workouts': 'Ten Workouts Strong',
  'a-20k-steps': '20K Steps Champion',
  'a-cal-machine': 'Calorie Machine',
  'a-active-120': 'Active 120 Achiever',
  'a-90-day-streak': '90 Day Streaker',
  'a-fifty-workouts': 'Fifty Workouts Strong',
  'a-step-master': 'Weekly Step Master',
  'a-month-mover': 'Monthly Mover',
  'a-marathon': 'Monthly Marathoner',
};

const MOCK_ACHIEVEMENT_COINS: Record<string, number> = {
  'a-10k-steps': 50,
  'a-cal-burner': 50,
  'a-active-30': 50,
  'a-7-day-streak': 75,
  'a-first-challenge': 25,
  'a-15k-steps': 100,
  'a-cal-crusher': 100,
  'a-active-60': 100,
  'a-30-day-streak': 250,
  'a-ten-workouts': 150,
  'a-20k-steps': 200,
  'a-cal-machine': 200,
  'a-active-120': 200,
  'a-90-day-streak': 750,
  'a-fifty-workouts': 500,
  'a-step-master': 150,
  'a-month-mover': 300,
  'a-marathon': 500,
};

export const mockChallengeApi: ChallengeApi = {
  async board(date) {
    await delay();
    const open = seedChallenges.filter(
      c => c.startsAt === null || c.startsAt <= date,
    );
    const upcoming = seedChallenges
      .filter(c => c.startsAt !== null && c.startsAt > date)
      .sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));
    return [
      ...open.map(c =>
        challengeSchema.parse({
          ...c,
          startsAt: null,
          endsOn: mockPeriodEnd(c.cadence, date),
          completedAt: c.progress >= c.goal ? new Date().toISOString() : null,
        }),
      ),
      ...upcoming.map(c =>
        challengeSchema.parse({ ...c, progress: 0, endsOn: null }),
      ),
    ];
  },
  async detail(id, date) {
    await delay();
    const seed = seedChallenges.find(c => c.id === id);
    if (!seed) {
      throw new ApiError(
        'not_found',
        'That challenge could not be found.',
        404,
      );
    }

    const upcoming = seed.startsAt !== null && seed.startsAt > date;
    const anchor = upcoming ? seed.startsAt! : date;
    const start = mockPeriodStart(seed.cadence, anchor);
    const end = mockPeriodEnd(seed.cadence, anchor);
    const days = mockDays(start, end) + 1;
    const day = upcoming ? 1 : Math.min(days, mockDays(start, anchor) + 1);
    const progress = upcoming ? 0 : seed.progress;
    const completed = !upcoming && progress >= seed.goal;

    // The same share of the goal the server works out: a day of a weekly
    // challenge, the member's step goal for a consistency one, the whole
    // period where a daily share would be a fraction of a workout.
    const perDay =
      seed.metric === 'days'
        ? MOCK_STEP_GOAL
        : days === 1
        ? seed.goal
        : Math.ceil(seed.goal / days);
    const scope: 'today' | 'period' =
      upcoming || (seed.metric === 'workouts' && days > 1) ? 'period' : 'today';
    const target = scope === 'period' ? seed.goal : perDay;
    const value =
      scope === 'period'
        ? progress
        : // A day's share of a period's progress, so the ring and the bar agree.
          Math.min(target, Math.round(progress / (days === 1 ? 1 : day)));

    const unit = MOCK_METRIC_WORDS[seed.metric];
    const cadence = MOCK_CADENCE_WORD[seed.cadence];
    const caption =
      seed.metric === 'days'
        ? `Complete all ${seed.goal} days to earn`
        : days === 1
        ? "Finish today's goal to earn"
        : `Finish the ${cadence} to earn`;

    // The seeded board, as other people walking the same challenge.
    const standings = seedLeaderboard.slice(0, 6).map((entry, index) => ({
      id: entry.id,
      name: entry.name,
      avatarUrl: entry.avatarUrl,
      rank: index + 1,
      progress: Math.max(1, Math.round(seed.goal * (1.12 - index * 0.14))),
      completed: 1.12 - index * 0.14 >= 1,
      isCurrentUser: false,
    }));
    const mine = standings.filter(p => p.progress > progress).length + 1;

    return challengeDetailSchema.parse({
      challenge: challengeSchema.parse({
        ...seed,
        progress,
        startsAt: upcoming ? seed.startsAt : null,
        endsOn: upcoming ? null : end,
        completedAt: completed ? new Date().toISOString() : null,
      }),
      period: {
        start,
        end,
        day,
        days,
        endsAt: mockMidnight(addMockDays(end, 1)),
      },
      focus: {
        scope,
        label: scope === 'period' ? 'Challenge Goal' : 'Daily Goal',
        value,
        target,
        remaining: Math.max(0, target - value),
        endsAt: upcoming
          ? mockMidnight(seed.startsAt!)
          : mockMidnight(addMockDays(scope === 'today' ? anchor : end, 1)),
        caption: upcoming
          ? 'Challenge Starts In'
          : scope === 'today'
          ? "Today's Challenge Ends In"
          : 'Challenge Ends In',
      },
      reward: {
        coins: seed.rewardCoins,
        // The same gate the server applies (D-87): the figure stands, and
        // whether it is paid today is said rather than assumed.
        caption: seed.rewardPaid
          ? caption
          : 'Coins for this challenge start soon',
        paid: seed.rewardPaid,
        badge: seed.rewardsBadge
          ? achievementSchema.parse(
              seedAchievements.find(a => a.metric === seed.metric) ??
                seedAchievements[0],
            )
          : null,
      },
      rules: [
        {
          id: 'goal',
          icon: 'goal',
          text:
            seed.metric === 'days'
              ? `Walk at least ${MOCK_STEP_GOAL.toLocaleString(
                  'en-IN',
                )} steps on each of the ${seed.goal} days`
              : days > 1
              ? `Reach ${seed.goal.toLocaleString(
                  'en-IN',
                )} ${unit} over the ${cadence}`
              : `Reach ${seed.goal.toLocaleString('en-IN')} ${unit} in the day`,
          tone: 'default',
        },
        {
          id: 'duration',
          icon: 'duration',
          text:
            days === 1
              ? `Challenge duration: one day (${start})`
              : `Challenge duration: ${days} days (${start} – ${end})`,
          tone: 'default',
        },
        {
          id: 'verified',
          icon: 'verified',
          text: `Only verified ${unit} count — the ones we can confirm came from you`,
          tone: 'default',
        },
        {
          id: 'reward',
          icon: 'reward',
          text: `${caption} ${seed.rewardCoins.toLocaleString('en-IN')} coins${
            seed.rewardsBadge ? ' and a badge for your shelf' : ''
          }`,
          tone: 'default',
        },
        {
          id: 'repeat',
          icon: 'repeat',
          text: `It resets every ${cadence}, so a ${cadence} you miss is a ${cadence} you can win back`,
          tone: 'default',
        },
        {
          id: 'integrity',
          icon: 'warning',
          text: 'Faked or tampered activity is not counted and can cost you the reward',
          tone: 'caution',
        },
      ],
      joined: 12_431,
      finished: standings.filter(p => p.completed).length,
      ranked: upcoming ? 0 : standings.length + 1,
      standings: upcoming ? [] : standings,
      me:
        upcoming || progress === 0
          ? null
          : {
              id: 'me',
              name: 'You',
              avatarUrl: null,
              rank: mine,
              progress,
              completed,
              isCurrentUser: true,
            },
      cta: upcoming
        ? { label: `Opens ${seed.startsAt}`, action: 'none' }
        : completed
        ? { label: 'Challenge Complete', action: 'view_board' }
        : seed.metric === 'workouts'
        ? { label: 'Start a Workout', action: 'go_home' }
        : { label: 'Continue Challenge', action: 'track_steps' },
      shareText: upcoming
        ? `${seed.title} opens on ${seed.startsAt} on VOKVE. ${seed.description}`
        : `I'm on day ${day} of ${days} of the ${
            seed.title
          } challenge on VOKVE — ${progress.toLocaleString(
            'en-IN',
          )} of ${seed.goal.toLocaleString('en-IN')} so far. Join me!`,
    });
  },
  async achievements() {
    await delay();
    return seedAchievements.map(a => achievementSchema.parse(a));
  },
  async achievement(id) {
    await delay();
    const seed = seedAchievements.find(a => a.id === id);
    if (!seed) {
      throw new ApiError(
        'not_found',
        'That achievement could not be found.',
        404,
      );
    }

    const unlocked = seed.achievedAt !== null;
    const target = seed.value;
    // The member's best on record. The mock has no history, so an unlocked
    // badge is shown just past its target and a locked one just short of it.
    const value = unlocked
      ? Math.round(target * 1.043)
      : Math.round(target * 0.84);
    const percent = Math.min(100, Math.round((value / target) * 100));

    const requirement =
      seed.metric === 'calories'
        ? `Burn ${target.toLocaleString('en-IN')} calories in a single day.`
        : seed.metric === 'minutes'
        ? `Stay active for ${target.toLocaleString(
            'en-IN',
          )} minutes in a single day.`
        : seed.metric === 'days'
        ? `Keep your streak going for ${target.toLocaleString(
            'en-IN',
          )} days in a row.`
        : seed.metric === 'workouts'
        ? `Finish ${target.toLocaleString('en-IN')} workouts.`
        : `Walk ${target.toLocaleString('en-IN')} steps in a single day.`;

    const left = Math.max(0, target - value);
    const remaining = `${left.toLocaleString('en-IN')} ${
      MOCK_METRIC_WORDS[seed.metric]
    } to go`;

    // Everything of the same metric, smallest first — the "Related" row.
    const family = seedAchievements
      .filter(a => a.metric === seed.metric)
      .sort((a, b) => a.value - b.value);
    const hasNext = family.some(
      a => a.value > seed.value && a.achievedAt === null,
    );

    return achievementDetailSchema.parse({
      achievement: achievementSchema.parse(seed),
      title: MOCK_ACHIEVEMENT_TITLES[seed.id] ?? seed.label,
      description: requirement,
      about: `This achievement is awarded when you ${requirement
        .charAt(0)
        .toLowerCase()}${requirement.slice(
        1,
        -1,
      )}. It shows your dedication towards an active lifestyle.`,
      note: unlocked
        ? 'You did it! Consistency leads to a healthier you.'
        : `${remaining} — keep moving and it is yours.`,
      unlocked,
      unlockedAt: seed.achievedAt,
      progress: {
        basis:
          seed.metric === 'days'
            ? 'longest_streak'
            : seed.metric === 'workouts'
            ? 'total_workouts'
            : 'best_day',
        label:
          seed.metric === 'days'
            ? 'Your longest streak'
            : seed.metric === 'workouts'
            ? 'Workouts finished'
            : 'Your best day',
        value,
        target,
        percent,
        caption: unlocked
          ? `Goal completed on ${seed.achievedAt!.slice(0, 10)}`
          : remaining,
        completedOn: unlocked ? seed.achievedAt!.slice(0, 10) : null,
      },
      reward: {
        coins: MOCK_ACHIEVEMENT_COINS[seed.id] ?? 50,
        via: 'achievement',
        // The mock mirrors the server's default: the flag is off, so the
        // figure is shown and nothing is claimed to have been paid.
        caption: 'Coins for badges start soon',
        paid: false,
      },
      cheer: unlocked
        ? {
            title: 'Great job!',
            message: "You're one step closer to a fitter, healthier you.",
          }
        : {
            title: 'Keep going',
            message: 'Every day you move brings this one closer.',
          },
      related: family.map(a => achievementSchema.parse(a)),
      cta:
        unlocked && !hasNext
          ? { label: 'View All Achievements', action: 'view_shelf' }
          : seed.metric === 'workouts'
          ? { label: 'Start a Workout', action: 'go_home' }
          : { label: 'Keep Going', action: 'track_steps' },
      shareText: unlocked
        ? `I just unlocked the ${
            MOCK_ACHIEVEMENT_TITLES[seed.id] ?? seed.label
          } badge on VOKVE. ${requirement} Your turn!`
        : `I'm ${percent}% of the way to the ${
            MOCK_ACHIEVEMENT_TITLES[seed.id] ?? seed.label
          } badge on VOKVE. ${requirement}`,
    });
  },
};

// ─── Streak ────────────────────────────────────────────────────────────────

/** The server's defaults (⚙ `streak`, `coins.streakMilestones`). */
const MOCK_STREAK_RULES = {
  restoreCost: 50,
  restoreWindowDays: 7,
  maxFreezes: 3,
  milestones: [
    { days: 7, coins: 50 },
    { days: 15, coins: 150 },
    { days: 30, coins: 300 },
    { days: 90, coins: 1000 },
    { days: 180, coins: 2000 },
  ],
} as const;

const mockFreshStreak = () => ({
  completed: new Set<string>(seedStreak.completedDays),
  protectedDays: new Set<string>(seedStreak.protectedDays),
  freezes: seedStreak.freezesAvailable,
});

let mockStreak = mockFreshStreak();

/** Local `YYYY-MM-DD` — the mock's today, in the phone's own zone. */
function mockToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate(),
  )}`;
}

function mockStreakDayShift(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The server's run arithmetic (RULES S2, S3, S6), on the mock's days. */
function mockRuns(days: Set<string>, today: string) {
  let cursor = days.has(today) ? today : mockStreakDayShift(today, -1);
  let current = 0;
  while (days.has(cursor)) {
    current += 1;
    cursor = mockStreakDayShift(cursor, -1);
  }

  const sorted = [...days].sort();
  let longest: StreakRun | null = null;
  let start = sorted[0];
  let length = 0;
  sorted.forEach((day, i) => {
    const follows = i > 0 && mockStreakDayShift(sorted[i - 1], 1) === day;
    start = follows ? start : day;
    length = follows ? length + 1 : 1;
    if (longest === null || length > longest.length) {
      longest = { length, start, end: day };
    }
  });

  const gap: string[] = [];
  if (current === 0) {
    let back = mockStreakDayShift(today, -2);
    for (let n = 2; n <= MOCK_STREAK_RULES.restoreWindowDays; n++) {
      if (days.has(back)) {
        for (
          let d = mockStreakDayShift(back, 1);
          d < today;
          d = mockStreakDayShift(d, 1)
        ) {
          gap.push(d);
        }
        break;
      }
      back = mockStreakDayShift(back, -1);
    }
  }
  return { current, longest: longest as StreakRun | null, gap };
}

function mockStreakSummary(): StreakSummary {
  const today = mockToday();
  const all = new Set([...mockStreak.completed, ...mockStreak.protectedDays]);
  const { current, longest, gap } = mockRuns(all, today);
  const milestones = MOCK_STREAK_RULES.milestones.map(m => ({
    days: m.days,
    coins: m.coins,
    achieved: (longest?.length ?? 0) >= m.days,
    paid: (longest?.length ?? 0) >= m.days,
  }));
  return streakSummarySchema.parse({
    today,
    currentStreak: current,
    longestStreak: longest,
    completedDays: [...mockStreak.completed].sort(),
    protectedDays: [...mockStreak.protectedDays].sort(),
    freezesAvailable: mockStreak.freezes,
    maxFreezes: MOCK_STREAK_RULES.maxFreezes,
    todayCovered: all.has(today),
    todayFrozen: mockStreak.protectedDays.has(today),
    canRestore: gap.length > 0,
    restoreGap: gap,
    restoreCostCoins: MOCK_STREAK_RULES.restoreCost,
    restoreWindowDays: MOCK_STREAK_RULES.restoreWindowDays,
    milestones,
    nextMilestone: milestones.find(m => m.days > current) ?? null,
    howToEarn: `Finish a workout or walk ${mockSettings.dailyStepGoal.toLocaleString(
      'en-IN',
    )} steps in a day.`,
  });
}

/**
 * The mock has no activity table, so a day's steps are derived from its date
 * — made up, but the same on every read, which is what a list and the day
 * behind it both need.
 */
const mockStepsOn = (date: string) =>
  7_800 + ((Number(date.slice(-2)) * 173) % 4_200);

/**
 * The streak's record, the way the server builds it: a walk over the
 * calendar rather than over the days that counted, so a day with no row
 * comes back as a missed one instead of simply not being there.
 */
function mockStreakHistory(cursor?: string, limit = 30): StreakHistoryPage {
  const today = mockToday();
  const all = new Set([...mockStreak.completed, ...mockStreak.protectedDays]);
  const days = [...all].sort();
  if (days.length === 0) {
    return streakHistoryPageSchema.parse({
      data: [],
      nextCursor: null,
      total: 0,
    });
  }

  const first = days[0];
  // Each day's place in its own run, counted forward from the first.
  const runIndex = new Map<string, number>();
  let run = 0;
  for (let day = first; day <= today; day = addMockDays(day, 1)) {
    run = all.has(day) ? run + 1 : 0;
    if (run > 0) {
      runIndex.set(day, run);
    }
  }

  const end = cursor ? addMockDays(cursor, -1) : today;
  const dates: string[] = [];
  for (
    let day = end;
    day >= first && dates.length < limit;
    day = addMockDays(day, -1)
  ) {
    dates.push(day);
  }

  const data = dates.map(date => {
    if (mockStreak.protectedDays.has(date)) {
      return {
        date,
        day: runIndex.get(date) ?? null,
        status: 'frozen' as const,
        detail: 'Freeze used',
        steps: 0,
      };
    }
    if (all.has(date)) {
      const steps = mockStepsOn(date);
      return {
        date,
        day: runIndex.get(date) ?? null,
        status: 'completed' as const,
        detail: `${steps.toLocaleString('en-IN')} steps`,
        steps,
      };
    }
    return {
      date,
      day: null,
      status: 'missed' as const,
      detail: 'No activity',
      steps: 0,
    };
  });

  const oldest = dates[dates.length - 1];
  return streakHistoryPageSchema.parse({
    data,
    nextCursor: oldest !== undefined && oldest > first ? oldest : null,
    total: mockDays(first, today) + 1,
  });
}

/** The run that covers `date`, however long ago it ended — the server's `runAt`. */
function mockRunAt(days: Set<string>, date: string): StreakRun | null {
  if (!days.has(date)) return null;
  let start = date;
  while (days.has(addMockDays(start, -1))) start = addMockDays(start, -1);
  let end = date;
  while (days.has(addMockDays(end, 1))) end = addMockDays(end, 1);
  return { length: mockDays(start, end) + 1, start, end };
}

/**
 * One day of the streak in full (`GET /streak/day`), worded as the server
 * words it — the same `detail` the record's row carries, so tapping a cell
 * cannot tell a different story from the list.
 *
 * The mock has no activity table, so the figures under the steps are derived
 * from them at the rates the server's rollup uses. Water and food are the
 * real mock diaries, which is what makes the screen worth looking at.
 */
function mockStreakDay(date: string): StreakDayDetail {
  const today = mockToday();
  const all = new Set([...mockStreak.completed, ...mockStreak.protectedDays]);
  const frozen = mockStreak.protectedDays.has(date);
  const counted = all.has(date);
  const upcoming = date > today;
  const steps = counted && !frozen ? mockStepsOn(date) : 0;

  const run = mockRunAt(all, date);
  const currentEnd = all.has(today) ? today : addMockDays(today, -1);
  const current = mockRunAt(all, currentEnd);
  const day = run ? mockDays(run.start, date) + 1 : null;

  const status = upcoming
    ? ('upcoming' as const)
    : frozen
    ? ('frozen' as const)
    : counted
    ? ('completed' as const)
    : ('missed' as const);

  const water = mockWaterEntries(date);
  const consumedMl = water.reduce((sum, entry) => sum + entry.ml, 0);
  const food = mockFoodDay(date);

  const metrics = upcoming
    ? []
    : [
        {
          id: 'distance',
          label: 'Distance',
          value: `${(steps / 1_312).toFixed(1)} km`,
          caption: null,
        },
        {
          id: 'activeMinutes',
          label: 'Active',
          value: `${Math.round(steps / 115)} min`,
          caption: null,
        },
        {
          id: 'calories',
          label: 'Calories',
          value: `${Math.round(steps * 0.04).toLocaleString('en-IN')} kcal`,
          caption: 'Walking and workouts',
        },
        { id: 'workouts', label: 'Workouts', value: '0', caption: null },
        ...(consumedMl > 0
          ? [
              {
                id: 'water',
                label: 'Water',
                value: `${consumedMl.toLocaleString('en-IN')} ml`,
                caption: `Goal ${mockSettings.dailyWaterGoalMl.toLocaleString(
                  'en-IN',
                )} ml`,
              },
            ]
          : []),
        ...(food.entries.length > 0
          ? [
              {
                id: 'food',
                label: 'Food',
                value: `${Math.round(food.totals.calories).toLocaleString(
                  'en-IN',
                )} kcal`,
                caption: `${food.entries.length} ${
                  food.entries.length === 1 ? 'item' : 'items'
                } logged`,
              },
            ]
          : []),
      ];

  const { gap } = mockRuns(all, today);
  const recorded = [...all].sort();
  const first = recorded[0] ?? today;
  const howToEarn = `Finish a workout or walk ${mockSettings.dailyStepGoal.toLocaleString(
    'en-IN',
  )} steps in a day.`;

  return streakDayDetailSchema.parse({
    date,
    today,
    status,
    title: upcoming
      ? 'Still to come'
      : run && day !== null
      ? current !== null && current.start === run.start
        ? `Day ${day} of your current streak`
        : `Day ${day} of a ${run.length}-day run`
      : date === today
      ? 'Not counted yet'
      : 'Day missed',
    detail: upcoming
      ? 'This day has not happened yet.'
      : frozen
      ? 'Freeze used'
      : counted
      ? `${steps.toLocaleString('en-IN')} steps`
      : 'No activity',
    day,
    run,
    counted,
    steps,
    stepGoal: mockSettings.dailyStepGoal,
    goalMet: steps >= mockSettings.dailyStepGoal,
    verified: counted && !frozen,
    metrics,
    coinsEarned: seedCoinTransactions
      .filter(entry => mockLocalDay(entry.createdAt) === date)
      .reduce((sum, entry) => sum + entry.amount, 0),
    note: upcoming
      ? null
      : gap.includes(date)
      ? `A restore would bring this day back for ${MOCK_STREAK_RULES.restoreCost} coins.`
      : counted
      ? null
      : howToEarn,
    previousDate: date > first ? addMockDays(date, -1) : null,
    nextDate: date < today ? addMockDays(date, 1) : null,
  });
}

/**
 * The day's log, newest first, paged on an offset into that one day
 * (`GET /streak/day/events`) — what decided the day, the coins it moved, the
 * water drunk and the food logged.
 */
function mockStreakDayEvents(
  date: string,
  cursor?: string,
  limit = 20,
): StreakDayEventsPage {
  const page = Math.min(100, Math.max(1, limit));
  const offset = Math.max(0, Number(cursor ?? 0));
  const all = new Set([...mockStreak.completed, ...mockStreak.protectedDays]);
  const frozen = mockStreak.protectedDays.has(date);
  const midnight = `${date}T00:00:00.000Z`;

  const events: StreakDayEvent[] = [];
  if (all.has(date)) {
    events.push({
      id: `streak:${date}`,
      kind: 'streak',
      title: frozen ? 'Streak Freeze used' : 'Step goal reached',
      detail: frozen
        ? 'Freeze used'
        : `${mockStepsOn(date).toLocaleString('en-IN')} steps`,
      at: midnight,
      coins: null,
    });
  }
  for (const entry of seedCoinTransactions.filter(
    row => mockLocalDay(row.createdAt) === date,
  )) {
    events.push({
      id: `coins:${entry.id}`,
      kind: 'coins',
      title: entry.title,
      detail: null,
      at: entry.createdAt,
      coins: entry.amount,
    });
  }
  for (const entry of mockWaterEntries(date)) {
    events.push({
      id: `water:${entry.id}`,
      kind: 'water',
      title: `${entry.ml.toLocaleString('en-IN')} ml of water`,
      detail: null,
      at: entry.at,
      coins: null,
    });
  }
  for (const entry of mockFoodDay(date).entries) {
    events.push({
      id: `meal:${entry.id}`,
      kind: 'meal',
      title: entry.name,
      detail: `${entry.slot[0].toUpperCase()}${entry.slot.slice(
        1,
      )} · ${Math.round(entry.calories).toLocaleString('en-IN')} kcal`,
      at: entry.loggedAt,
      coins: null,
    });
  }

  events.sort((a, b) => {
    if (a.at === b.at) return a.id < b.id ? 1 : -1;
    if (a.at === null) return 1;
    if (b.at === null) return -1;
    return a.at < b.at ? 1 : -1;
  });

  const rows = events.slice(offset, offset + page);
  return streakDayEventsPageSchema.parse({
    data: rows,
    nextCursor:
      offset + rows.length < events.length
        ? String(offset + rows.length)
        : null,
    total: events.length,
  });
}

export const mockStreakApi: StreakApi = {
  async get() {
    await delay();
    return mockStreakSummary();
  },
  async freeze() {
    await delay();
    const today = mockToday();
    if (
      mockStreak.completed.has(today) ||
      mockStreak.protectedDays.has(today)
    ) {
      throw new ApiError(
        'unknown',
        'Today already counts — save the freeze for a rest day.',
        409,
        null,
        'STREAK_ALREADY_COVERED',
      );
    }
    if (mockStreak.freezes <= 0) {
      throw new ApiError(
        'unknown',
        'No freezes left. Keep your streak going to earn another.',
        409,
        null,
        'NO_FREEZES_LEFT',
      );
    }
    mockStreak.freezes -= 1;
    mockStreak.protectedDays.add(today);
    return mockStreakSummary();
  },
  async history(cursor, limit) {
    await delay();
    return mockStreakHistory(cursor, limit);
  },
  async day(date) {
    await delay();
    return mockStreakDay(date);
  },
  async dayEvents(date, cursor, limit) {
    await delay();
    return mockStreakDayEvents(date, cursor, limit);
  },
  async restore() {
    await delay();
    const summary = mockStreakSummary();
    if (!summary.canRestore) {
      throw new ApiError(
        'validation',
        summary.currentStreak > 0
          ? 'Your streak is intact. Keep it going!'
          : 'Your last streak ended too long ago to bring back.',
        422,
        null,
        'NOTHING_TO_RESTORE',
      );
    }
    const balance = currentBalance();
    if (balance < MOCK_STREAK_RULES.restoreCost) {
      throw new ApiError(
        'validation',
        `You need ${
          MOCK_STREAK_RULES.restoreCost - balance
        } more coins for this.`,
        422,
        { required: MOCK_STREAK_RULES.restoreCost, balance },
        'INSUFFICIENT_COINS',
      );
    }
    mockBalance = balance - MOCK_STREAK_RULES.restoreCost;
    summary.restoreGap.forEach(day => mockStreak.protectedDays.add(day));
    return streakRestoreResultSchema.parse({
      streak: mockStreakSummary(),
      balance: mockBalance,
    });
  },
};

// ─── Leaderboard ───────────────────────────────────────────────────────────

/** The server's default prize tiers (⚙ `leaderboard.tiers`). */
const MOCK_TIERS = [
  {
    fromRank: 1,
    toRank: 1,
    coins: 5000,
    perks: ['Premium T-Shirt', 'Water Bottle'],
    label: '1st Place',
  },
  {
    fromRank: 2,
    toRank: 3,
    coins: 3000,
    perks: ['Premium T-Shirt', 'Fitness Mat'],
  },
  { fromRank: 4, toRank: 10, coins: 1000, perks: ['Fitness Mat'] },
];

/** What the mock serves as the board's own size (⚙ `leaderboard.boardSize`). */
const MOCK_BOARD_SIZE = 50;

export const mockLeaderboardApi: LeaderboardApi = {
  async board(page) {
    await delay();
    const today = mockToday();
    const [y, m, d] = today.split('-').map(Number);
    const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
    const start = mockStreakDayShift(today, -weekday);
    const end = mockStreakDayShift(start, 6);
    const total = Math.min(seedLeaderboard.length, MOCK_BOARD_SIZE);
    const offset = Math.min(Math.max(0, page?.offset ?? 0), MOCK_BOARD_SIZE);
    const limit = Math.min(
      Math.max(1, page?.limit ?? MOCK_BOARD_SIZE),
      MOCK_BOARD_SIZE - offset || 1,
    );
    return leaderboardBoardSchema.parse({
      period: {
        id: start,
        start,
        end,
        resetsAt: new Date(
          `${mockStreakDayShift(end, 1)}T00:00:00`,
        ).toISOString(),
        country: 'IN',
        status: 'live',
      },
      // Paged the way the server pages it: both clipped to the board's own
      // size, so no request walks past the last place it holds.
      entries: seedLeaderboard.slice(offset, offset + limit),
      // Outside the places the board lists, which is the case the full board
      // screen has to handle: the reader's own place is stated above the list
      // rather than found by scrolling it.
      me: { rank: 14, score: 1_240, coins: 0, percentile: 86 },
      ranked: 96,
      offset,
      limit,
      total,
      hasMore: offset + Math.min(limit, Math.max(0, total - offset)) < total,
    });
  },
  async history() {
    await delay();
    const {
      bestRank,
      bestRankAchievedOn,
      topTenFinishes,
      rewardCoinsEarned,
      rewardsWon,
    } = leaderboardHighlights;
    // Four closed weeks, one of each outcome (D-90): the question the card
    // answers is "did I get the coins", and a mock with only paid weeks would
    // never show the three ways a week pays nothing.
    const week = (ago: number) => {
      const end = mockStreakDayShift(mockToday(), -ago);
      return {
        id: mockStreakDayShift(end, -6),
        start: mockStreakDayShift(end, -6),
        end,
      };
    };
    return leaderboardHistorySchema.parse({
      bestRank,
      bestRankAchievedOn,
      topTenFinishes,
      rewardCoinsEarned,
      rewardsWon,
      rewardCoinsHeld: 3_000,
      prizesRunning: true,
      periods: [
        {
          ...week(7),
          rank: 1,
          score: 2_480,
          coins: 5_000,
          won: 5_000,
          perks: ['Premium T-Shirt', 'Water Bottle'],
          state: 'paid',
          reason: '5,000 coins are in your wallet.',
        },
        {
          ...week(14),
          rank: 18,
          score: 1_310,
          coins: 0,
          won: 0,
          perks: [],
          state: 'none',
          reason: 'Only the top 10 places win coins — you finished 18.',
        },
        {
          ...week(21),
          rank: 2,
          score: 2_240,
          coins: 0,
          won: 3_000,
          perks: ['Premium T-Shirt', 'Fitness Mat'],
          state: 'held',
          reason:
            'Place 2 pays 3,000 coins, and leaderboard prizes were not running when this week closed. Your place is on record.',
        },
        {
          ...week(28),
          rank: 7,
          score: 1_980,
          coins: 1_000,
          won: 1_000,
          perks: ['Fitness Mat'],
          state: 'paid',
          reason: '1,000 coins are in your wallet.',
        },
      ],
    });
  },
  async rules() {
    await delay();
    return leaderboardRulesSchema.parse({
      scope: 'India',
      tiers: MOCK_TIERS.map(t => ({
        id: `rank-${t.fromRank}-${t.toRank}`,
        ...t,
        // The operator's own label where the config carries one, the ranks
        // otherwise — the server's own rule (⚙ `leaderboard.tiers[].label`).
        label:
          'label' in t && t.label
            ? t.label
            : t.fromRank === t.toRank
            ? `Rank ${t.fromRank}`
            : `Rank ${t.fromRank} – ${t.toRank}`,
      })),
      // ⚙ `leaderboard.banner`, as the default config words it.
      banner: {
        kicker: 'Climb the leaderboard',
        title: 'Win Amazing Rewards!',
        subtitle: 'Perform. Compete. Earn.',
      },
      howItWorks: [
        {
          title: 'Compete every week',
          detail:
            'Verified steps, workouts and completed challenges all count: a point for every 100 steps, 50 for a workout and 100 for a challenge. The week runs Monday to Sunday.',
        },
        {
          title: 'Climb your country board',
          detail:
            'You are ranked against everyone in India, so a place is won against people in the same week as you. A tie goes to whoever reached the score first.',
        },
        {
          title: 'Finish in the top 10',
          detail:
            'Place 1 takes 5,000 coins and Premium T-Shirt + Water Bottle; places 2–3 take 3,000 coins and Premium T-Shirt + Fitness Mat; places 4–10 take 1,000 coins and Fitness Mat.',
        },
        {
          title: 'Rewards land on Monday',
          detail:
            'Coins are credited to your wallet automatically once the week closes. We will be in touch about any gear.',
        },
      ],
      note: 'Rewards are given every week based on leaderboard ranking.',
    });
  },
};

// ─── Hydration ─────────────────────────────────────────────────────────────

/** The server's default reminder plan (⚙ `hydration.defaultPlan`). */
function mockDefaultPlan(): HydrationReminderPlan {
  const times: [
    HydrationReminderPlan['reminders'][number]['slot'],
    string[],
  ][] = [
    ['morning', ['07:00', '08:30', '10:00']],
    ['afternoon', ['13:00', '15:30']],
    ['evening', ['18:00', '20:00']],
  ];
  return {
    enabled: true,
    sound: 'default',
    vibration: true,
    repeatDays: [0, 1, 2, 3, 4, 5, 6],
    reminders: times.flatMap(([slot, list]) =>
      list.map(time => ({ id: `${slot}-${time}`, time, slot, enabled: true })),
    ),
    // What each block takes (RULES Y5b). The real server sends ⚙
    // `hydration.reminderSlotPeriods` and `maxRemindersPerSlot`; the mock
    // sends this build's own copy of the same three rules, so a screen
    // driven by the mock behaves like one driven by a default config.
    slots: {
      morning: {
        period: SLOT_RULES.morning.period,
        maxTimes: SLOT_RULES.morning.maxTimes,
      },
      afternoon: {
        period: SLOT_RULES.afternoon.period,
        maxTimes: SLOT_RULES.afternoon.maxTimes,
      },
      evening: {
        period: SLOT_RULES.evening.period,
        maxTimes: SLOT_RULES.evening.maxTimes,
      },
      custom: {
        period: SLOT_RULES.custom.period,
        maxTimes: SLOT_RULES.custom.maxTimes,
      },
    },
  };
}

/**
 * The real list is the server's (`/hydration/reminders/sounds`); this is the
 * same shape so the picker and the scheduler can be worked on against the
 * mock. The ids match the audio the app bundles.
 */
const MOCK_REMINDER_SOUNDS: ReminderSound[] = [
  {
    id: 'default',
    label: 'Default',
    description: 'Your phone\u2019s notification sound',
  },
  { id: 'water_drop', label: 'Water Drop', description: 'A single drop' },
  { id: 'chime', label: 'Chime', description: 'Two soft notes' },
  { id: 'bell', label: 'Bell', description: 'A short bell' },
  {
    id: 'silent',
    label: 'Silent',
    description: 'No sound \u2014 vibration only',
  },
];

let mockWater = new Map<string, { ml: number; at: string; day: string }>();
let mockPlan: HydrationReminderPlan = mockDefaultPlan();

/** The phone's own local day of an instant — the mock's stand-in for the server's zone. */
function mockLocalDay(at: string): string {
  const date = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}`;
}

/**
 * The real server's ⚙ `hydration` limits (RULES Y1b), repeated here.
 *
 * Repeated rather than imported: the app must never read a limit from its
 * own constants, or it would go on enforcing a number the server has moved.
 * The mock is standing in for the server, so it is the one place a copy
 * belongs — and keeping it equal to the real default is what makes the
 * confirm sheet and the ceiling testable against the mock.
 */
const MOCK_WATER_LIMITS = {
  minMl: 10,
  maxMl: 3000,
  maxDailyMl: 10000,
  confirmAboveMl: 5000,
  hourlyMl: 1500,
  hourlyMinutes: 60,
};
const MOCK_WATER_CAUTION_ABOVE_ML = 6000;

/** The drinks of one day, newest first. */
function mockWaterEntries(day: string) {
  return [...mockWater.entries()]
    .filter(([, drink]) => drink.day === day)
    .map(([id, drink]) => ({ id, ml: drink.ml, at: drink.at }))
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** The same two notes the server words, under the same precedence. */
function mockWaterCaution(entries: { ml: number; at: string }[]) {
  const litres = (ml: number) =>
    ml >= 1000 ? `${(ml / 1000).toFixed(1)} L` : `${ml} ml`;
  const since = Date.now() - MOCK_WATER_LIMITS.hourlyMinutes * 60_000;
  const recent = entries
    .filter(entry => new Date(entry.at).getTime() >= since)
    .reduce((sum, entry) => sum + entry.ml, 0);
  if (recent > MOCK_WATER_LIMITS.hourlyMl) {
    return {
      kind: 'rate' as const,
      title: 'That is a lot of water very quickly',
      message: `You have logged ${litres(
        recent,
      )} in the last hour. Healthy kidneys clear about a litre an hour, so drinking faster than that for long can be harmful.`,
    };
  }
  const total = entries.reduce((sum, entry) => sum + entry.ml, 0);
  if (total > MOCK_WATER_CAUTION_ABOVE_ML) {
    return {
      kind: 'high' as const,
      title: 'That is a lot of water today',
      message: `You have logged ${litres(
        total,
      )} today. Most adults need 2–3 litres; well past that, water can dilute the salts your body runs on.`,
    };
  }
  return null;
}

function mockWaterDay(day: string) {
  const entries = mockWaterEntries(day);
  return hydrationDaySchema.parse({
    date: day,
    consumedMl: entries.reduce((sum, entry) => sum + entry.ml, 0),
    goalMl: mockSettings.dailyWaterGoalMl,
    entries,
    limits: MOCK_WATER_LIMITS,
    caution: mockWaterCaution(entries),
  });
}

export const mockHydrationApi: HydrationApi = {
  async today() {
    await delay();
    return mockWaterDay(mockToday());
  },
  async log(entry) {
    await delay();
    if (entry.ml < 10 || entry.ml > 3000) {
      throw new ApiError(
        'validation',
        'Log between 10 and 3000 ml.',
        422,
        { ml: 'Log between 10 and 3000 ml.' },
        'VALIDATION_FAILED',
      );
    }
    const day = mockLocalDay(entry.at);
    // The day's ceiling (RULES Y1b), refused the way the server refuses it —
    // excluding this id, so a retry of a drink that already landed is not
    // refused for its own litres.
    if (!mockWater.has(entry.id)) {
      const already = mockWaterEntries(day).reduce((sum, e) => sum + e.ml, 0);
      if (already + entry.ml > MOCK_WATER_LIMITS.maxDailyMl) {
        const remaining = Math.max(0, MOCK_WATER_LIMITS.maxDailyMl - already);
        throw new ApiError(
          'validation',
          remaining > 0
            ? `That would put you over 10 L today. You can still log ${remaining} ml.`
            : 'You have already logged 10 L today, which is as much as Vokve will record.',
          422,
          { maxDailyMl: MOCK_WATER_LIMITS.maxDailyMl, remainingMl: remaining },
          'HYDRATION_DAILY_LIMIT',
        );
      }
    }
    if (!mockWater.has(entry.id)) {
      mockWater.set(entry.id, { ml: entry.ml, at: entry.at, day });
    }
    return mockWaterDay(mockWater.get(entry.id)!.day);
  },
  async remove(id) {
    await delay();
    const drink = mockWater.get(id);
    if (!drink) {
      throw notFound('That drink');
    }
    mockWater.delete(id);
    return mockWaterDay(drink.day);
  },
  async stats() {
    await delay();
    return hydrationStatsSchema.parse({
      bestStreakDays: hydrationHighlights.bestStreakDays,
      dailyAverageMl: hydrationHighlights.dailyAverageMl,
      goalHitRatePercent: hydrationHighlights.goalHitRatePercent,
      reminderCount: mockPlan.enabled
        ? mockPlan.reminders.filter(r => r.enabled).length
        : 0,
    });
  },
  async days(from, to) {
    await delay();
    const days = [];
    for (let day = from; day <= to; day = mockStreakDayShift(day, 1)) {
      const { consumedMl, goalMl } = mockWaterDay(day);
      days.push({ date: day, consumedMl, goalMl });
    }
    return days;
  },
  async history(from, to) {
    await delay();
    const goalMl = mockSettings.dailyWaterGoalMl;
    const days = [];
    for (let day = from; day <= to; day = mockStreakDayShift(day, 1)) {
      const entries = mockWaterEntries(day);
      const consumedMl = entries.reduce((sum, entry) => sum + entry.ml, 0);
      days.push({
        date: day,
        consumedMl,
        goalMl,
        goalMet: consumedMl >= goalMl,
        entries: entries.length,
      });
    }
    const withWater = days.filter(day => day.entries > 0);
    const totalMl = withWater.reduce((sum, day) => sum + day.consumedMl, 0);
    const hit = withWater.filter(day => day.goalMet).length;
    let bestStreakDays = 0;
    let run = 0;
    for (const day of days) {
      run = day.goalMet ? run + 1 : 0;
      bestStreakDays = Math.max(bestStreakDays, run);
    }
    return hydrationHistorySchema.parse({
      from,
      to,
      days: [...days].reverse(),
      summary: {
        dailyAverageMl:
          withWater.length > 0 ? Math.round(totalMl / withWater.length) : 0,
        totalMl,
        daysLogged: withWater.length,
        daysInRange: Math.max(1, days.length),
        goalHitRatePercent:
          withWater.length > 0 ? Math.round((hit / withWater.length) * 100) : 0,
        bestStreakDays,
        bestDay: withWater.reduce<{ date: string; consumedMl: number } | null>(
          (best, day) =>
            best === null || day.consumedMl > best.consumedMl
              ? { date: day.date, consumedMl: day.consumedMl }
              : best,
          null,
        ),
      },
    });
  },
  async day(date) {
    await delay();
    return mockWaterDay(date);
  },
  async reminders() {
    await delay();
    return hydrationReminderPlanSchema.parse(mockPlan);
  },
  async reminderSounds() {
    await delay();
    return MOCK_REMINDER_SOUNDS.map(sound => reminderSoundSchema.parse(sound));
  },
  async saveReminders(plan) {
    await delay();
    const seen = new Set<string>();
    mockPlan = hydrationReminderPlanSchema.parse({
      ...plan,
      reminders: plan.reminders.filter(r => {
        const key = `${r.time}|${r.slot}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
      repeatDays: [...new Set(plan.repeatDays)].sort((a, b) => a - b),
    });
    return mockPlan;
  },
};

// ─── Nutrition ─────────────────────────────────────────────────────────────

/** The server's defaults (⚙ `nutrition.default*`, RULES N4). */
const mockDefaultNutrition = (): NutritionProfile => ({
  goals: { calories: 2200, proteinG: 120, carbsG: 300, fatsG: 70 },
  preferences: {
    dietType: 'vegetarian',
    mealPlan: 'balanced',
    goal: 'gain_weight',
  },
  selectedPlanId: null,
});

let mockNutritionProfile = mockDefaultNutrition();
/** The foods this member has added themselves (RULES N8) — nobody else sees them. */
let mockCustomFoods: FoodItem[] = [];
/** How many foods one page of the library holds (⚙ `nutrition.libraryPageSize`). */
const MOCK_LIBRARY_PAGE = 20;
/** The library is ordered, so a cursor is just where the last page ended. */
const mockCursorOffset = (cursor?: string) => {
  if (!cursor) return 0;
  const n = Number(cursor.replace(/^offset:/, ''));
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
};
const mockCursor = (offset: number) => `offset:${offset}`;
/** The diary, by id — today's plate from the seed to start with. */
let mockFood = new Map<string, FoodEntry>(
  seedFoodEntries.map(entry => [entry.id, entry]),
);

function mockFoodDay(date: string) {
  const entries = [...mockFood.values()]
    .filter(entry => mockLocalDay(entry.loggedAt) === date)
    .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
  const sum = (key: 'calories' | 'proteinG' | 'carbsG' | 'fatsG' | 'fiberG') =>
    Math.round(entries.reduce((total, entry) => total + entry[key], 0) * 10) /
    10;
  return nutritionDaySchema.parse({
    date,
    entries,
    totals: {
      calories: sum('calories'),
      proteinG: sum('proteinG'),
      carbsG: sum('carbsG'),
      fatsG: sum('fatsG'),
      fiberG: sum('fiberG'),
    },
    goals: mockNutritionProfile.goals,
  });
}

/**
 * How the server words the basis line. Its own wording, not the screen's
 * label maps: the mock stands in for the server, so it has to say what the
 * server says rather than what a card happens to print.
 */
const MOCK_DIET_WORD: Record<DietType, string> = {
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
  eggetarian: 'Eggetarian',
  non_vegetarian: 'Non-vegetarian',
};
const MOCK_PLAN_WORD: Record<MealPlan, string> = {
  balanced: 'Balanced',
  high_protein: 'High protein',
  low_carb: 'Low carb',
  keto: 'Keto',
};

/**
 * The plan library the mock offers (RULES N10) — the seed's rotation cut into
 * two named programmes, so the browse-and-choose screen has something to
 * choose between without a backend.
 */
const mockPlanLibrary: {
  id: string;
  name: string;
  description: string;
  emoji: string;
  dietTypes: DietType[];
  mealPlans: MealPlan[];
  days: PlannedMeal[][];
}[] = [
  {
    id: 'plan-everyday-veg',
    name: 'Everyday Veg',
    description:
      'A three-day vegetarian rotation built around dal, paneer and whole grains.',
    emoji: '🥗',
    dietTypes: ['vegetarian', 'eggetarian'],
    mealPlans: ['balanced', 'high_protein'],
    days: dietPlanRotation,
  },
  {
    id: 'plan-high-protein-nonveg',
    name: 'High-Protein Non-Veg',
    description:
      'Two days with eggs, chicken or fish at the main meals, and protein in every slot.',
    emoji: '🍗',
    dietTypes: ['non_vegetarian'],
    mealPlans: ['balanced', 'high_protein', 'low_carb'],
    days: dietPlanRotation.slice(0, 2),
  },
];

const mockPlanTotals = (meals: PlannedMeal[]) => ({
  calories: meals.reduce((sum, m) => sum + m.calories, 0),
  proteinG: meals.reduce((sum, m) => sum + m.proteinG, 0),
  carbsG: meals.reduce((sum, m) => sum + m.carbsG, 0),
  fatsG: meals.reduce((sum, m) => sum + m.fatsG, 0),
  fiberG: 0,
});

const mockPlanSuits = (plan: (typeof mockPlanLibrary)[number]) =>
  plan.dietTypes.includes(mockNutritionProfile.preferences.dietType) &&
  plan.mealPlans.includes(mockNutritionProfile.preferences.mealPlan);

/** The same resolution the server does: the chosen plan, else the first that suits. */
function mockPlanInForce() {
  const chosen = mockPlanLibrary.find(
    plan => plan.id === mockNutritionProfile.selectedPlanId,
  );
  if (chosen) return { plan: chosen, chosenByUser: true };
  const suited =
    mockPlanLibrary.find(mockPlanSuits) ??
    mockPlanLibrary.find(plan =>
      plan.dietTypes.includes(mockNutritionProfile.preferences.dietType),
    ) ??
    mockPlanLibrary[0];
  return { plan: suited, chosenByUser: false };
}

function mockPlanDayIndex(date: string, cycle: number) {
  const days = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  return ((days % cycle) + cycle) % cycle;
}

function mockPlanSummary(plan: (typeof mockPlanLibrary)[number]) {
  const perDay = (pick: (totals: NutritionTotals) => number) =>
    Math.round(
      plan.days.reduce((sum, meals) => sum + pick(mockPlanTotals(meals)), 0) /
        plan.days.length,
    );
  return dietPlanSummarySchema.parse({
    id: plan.id,
    name: plan.name,
    description: plan.description,
    emoji: plan.emoji,
    dietTypes: plan.dietTypes,
    mealPlans: plan.mealPlans,
    dayCount: plan.days.length,
    mealsPerDay: Math.round(
      plan.days.reduce((sum, meals) => sum + meals.length, 0) /
        plan.days.length,
    ),
    perDay: {
      calories: perDay(totals => totals.calories),
      proteinG: perDay(totals => totals.proteinG),
      carbsG: perDay(totals => totals.carbsG),
      fatsG: perDay(totals => totals.fatsG),
      fiberG: 0,
    },
    suitsPreferences: mockPlanSuits(plan),
    selected: plan.id === mockNutritionProfile.selectedPlanId,
  });
}

/** One decimal, for figures the member reads rather than adds up. */
const round1 = (value: number) => Math.round(value * 10) / 10;

export const mockNutritionApi: NutritionApi = {
  async profile() {
    await delay();
    return nutritionProfileSchema.parse(mockNutritionProfile);
  },
  /**
   * The same three rules the server applies, against the mock's own day
   * (RULES N12): nothing the member's diet refuses, nothing that does not
   * fit what is left, and the macro furthest behind answered first.
   *
   * Written out here rather than stubbed with a fixed list, because the
   * interesting states — the day already full, a library with nothing a
   * vegan may eat — are exactly the ones a developer needs to be able to
   * reach without a server.
   */
  async suggestions(date) {
    await delay();
    const day = await this.day(date);
    const remaining = {
      calories: round1(day.goals.calories - day.totals.calories),
      proteinG: round1(day.goals.proteinG - day.totals.proteinG),
      carbsG: round1(day.goals.carbsG - day.totals.carbsG),
      fatsG: round1(day.goals.fatsG - day.totals.fatsG),
    };

    if (remaining.calories < 120) {
      return foodSuggestionsSchema.parse({
        date,
        remaining,
        note:
          remaining.calories <= 0
            ? 'You have met today’s calorie goal. Nothing more to suggest.'
            : `Only ${Math.round(
                remaining.calories,
              )} kcal left today — not really enough to suggest anything.`,
        data: [],
      });
    }

    const diet = mockNutritionProfile.preferences.dietType;
    const fits = foodLibrary.filter(
      food =>
        food.calories > 0 &&
        food.calories <= remaining.calories * 1.1 &&
        // Optional chaining for the same reason the server's query checks
        // `$exists`: a food written before the tag existed has no list,
        // and that means "suits everyone", not "crash".
        ((food.dietTypes?.length ?? 0) === 0 || food.dietTypes.includes(diet)),
    );

    const gaps = [
      {
        gap: 'protein' as const,
        label: 'protein',
        key: 'proteinG' as const,
        goal: day.goals.proteinG,
      },
      {
        gap: 'carbs' as const,
        label: 'carbs',
        key: 'carbsG' as const,
        goal: day.goals.carbsG,
      },
      {
        gap: 'fats' as const,
        label: 'fats',
        key: 'fatsG' as const,
        goal: day.goals.fatsG,
      },
    ]
      .map(entry => ({
        ...entry,
        left: remaining[entry.key],
        share: entry.goal > 0 ? remaining[entry.key] / entry.goal : 0,
      }))
      .filter(entry => entry.share >= 0.25 && entry.left > 0)
      .sort((a, b) => b.share - a.share)[0];

    const data = [...fits]
      .sort((a, b) =>
        gaps
          ? b[gaps.key] / Math.max(1, b.calories) -
            a[gaps.key] / Math.max(1, a.calories)
          : 0,
      )
      .slice(0, 6)
      .map(food => ({
        food,
        gap: gaps?.gap ?? ('calories' as const),
        reason: gaps
          ? `${Math.round(gaps.left)}g of ${gaps.label} still to go today`
          : `Fits the ${Math.round(remaining.calories)} kcal you have left`,
      }));

    return foodSuggestionsSchema.parse({
      date,
      remaining,
      note:
        data.length === 0
          ? 'Nothing in the library fits what is left of today.'
          : null,
      data,
    });
  },
  async updateProfile(patch) {
    await delay();
    if (
      typeof patch.selectedPlanId === 'string' &&
      !mockPlanLibrary.some(plan => plan.id === patch.selectedPlanId)
    ) {
      throw notFound('That diet plan');
    }
    mockNutritionProfile = nutritionProfileSchema.parse({
      goals: { ...mockNutritionProfile.goals, ...patch.goals },
      preferences: {
        ...mockNutritionProfile.preferences,
        ...patch.preferences,
      },
      selectedPlanId:
        patch.selectedPlanId === undefined
          ? mockNutritionProfile.selectedPlanId
          : patch.selectedPlanId,
    });
    return mockNutritionProfile;
  },
  async day(date) {
    await delay();
    return mockFoodDay(date);
  },
  async days(from, to) {
    await delay();
    const days = [];
    for (let day = from; day <= to; day = mockStreakDayShift(day, 1)) {
      const { entries, totals } = mockFoodDay(day);
      days.push({
        date: day,
        items: entries.length,
        calories: totals.calories,
        proteinG: totals.proteinG,
        carbsG: totals.carbsG,
        fatsG: totals.fatsG,
      });
    }
    return days;
  },
  async log(entries) {
    await delay();
    for (const entry of entries) {
      if (entry.name.trim().length === 0) {
        throw new ApiError(
          'validation',
          'Say what it was.',
          422,
          { name: 'Say what it was.' },
          'VALIDATION_FAILED',
        );
      }
      if (!mockFood.has(entry.id)) {
        mockFood.set(entry.id, { ...entry, name: entry.name.trim() });
      }
    }
    return mockFoodDay(mockLocalDay(entries[0].loggedAt));
  },
  async remove(id) {
    await delay();
    const entry = mockFood.get(id);
    if (!entry) {
      throw notFound('That food');
    }
    mockFood.delete(id);
    return mockFoodDay(mockLocalDay(entry.loggedAt));
  },
  async searchFoods(query) {
    await delay();
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return [...mockCustomFoods, ...foodLibrary].filter(item =>
      words.every(word =>
        item.name
          .toLowerCase()
          .split(/[\s(]+/)
          .some(part => part.startsWith(word)),
      ),
    );
  },
  async quickAddFoods() {
    await delay();
    return quickAddFoodIds
      .map(id => foodLibrary.find(item => item.id === id))
      .filter((item): item is (typeof foodLibrary)[number] => !!item);
  },
  async foodLibrary({ q = '', cursor, limit = MOCK_LIBRARY_PAGE }) {
    await delay();
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matching = [...mockCustomFoods, ...foodLibrary].filter(item =>
      words.every(word =>
        item.name
          .toLowerCase()
          .split(/[\s(]+/)
          .some(part => part.startsWith(word)),
      ),
    );
    const offset = mockCursorOffset(cursor);
    const page = matching.slice(offset, offset + limit);
    const end = offset + page.length;
    return foodLibraryPageSchema.parse({
      data: page,
      nextCursor: end < matching.length ? mockCursor(end) : null,
      total: matching.length,
    });
  },
  async createCustomFood(input) {
    await delay();
    const name = input.name.trim();
    if (name.length === 0) {
      throw new ApiError(
        'validation',
        'Give it a name.',
        422,
        { name: 'Give it a name.' },
        'VALIDATION_FAILED',
      );
    }
    const food = foodItemSchema.parse({
      id: `food-${mockCustomFoods.length + 1}-${Date.now()}`,
      name,
      portion: input.portion.trim() || '1 serving',
      emoji: input.emoji ?? '🍽️',
      calories: Math.max(0, Math.round(input.calories)),
      proteinG: Math.max(0, input.proteinG ?? 0),
      carbsG: Math.max(0, input.carbsG ?? 0),
      fatsG: Math.max(0, input.fatsG ?? 0),
      fiberG: Math.max(0, input.fiberG ?? 0),
    });
    // The member's own foods lead the library, as the server sorts them.
    mockCustomFoods.unshift(food);
    return food;
  },
  async plan(date) {
    await delay();
    const { plan, chosenByUser } = mockPlanInForce();
    const dayNumber = mockPlanDayIndex(date, plan.days.length) + 1;
    const meals = plan.days[dayNumber - 1];
    return dietPlanDaySchema.parse({
      date,
      meals,
      totals: mockPlanTotals(meals),
      cycleLength: plan.days.length,
      basis: `${MOCK_DIET_WORD[mockNutritionProfile.preferences.dietType]} · ${
        MOCK_PLAN_WORD[mockNutritionProfile.preferences.mealPlan]
      }`,
      planId: plan.id,
      planName: plan.name,
      dayNumber,
      chosenByUser,
    });
  },
  async planDays(from, to) {
    await delay();
    const { plan } = mockPlanInForce();
    const days = [];
    for (let day = from; day <= to; day = mockStreakDayShift(day, 1)) {
      const meals = plan.days[mockPlanDayIndex(day, plan.days.length)];
      days.push({
        date: day,
        meals: meals.length,
        calories: meals.reduce((sum, m) => sum + m.calories, 0),
      });
    }
    return days;
  },
  async dietPlans() {
    await delay();
    return [...mockPlanLibrary]
      .map(mockPlanSummary)
      .sort((a, b) => Number(b.suitsPreferences) - Number(a.suitsPreferences));
  },
  async dietPlan(id) {
    await delay();
    const plan = mockPlanLibrary.find(candidate => candidate.id === id);
    if (!plan) {
      throw notFound('That diet plan');
    }
    return dietPlanDetailSchema.parse({
      ...mockPlanSummary(plan),
      days: plan.days.map((meals, index) => ({
        dayNumber: index + 1,
        label: '',
        meals,
        totals: mockPlanTotals(meals),
      })),
    });
  },
};

// ─── Vitals ────────────────────────────────────────────────────────────────

const MOCK_DISCLAIMER =
  'VOKVE is not a medical device. These figures are for general wellness, not medical advice.';

let mockVitals = new Map<string, VitalReading>(
  seedVitals
    .filter(reading => reading.kind !== 'bmi')
    .map(reading => [reading.id, reading]),
);

const mockVitalsNewestFirst = () =>
  [...mockVitals.values()].sort((a, b) =>
    b.recordedAt.localeCompare(a.recordedAt),
  );

export const mockVitalsApi: VitalsApi = {
  async list({ kind, limit = 20 }) {
    await delay();
    return mockVitalsNewestFirst()
      .filter(reading => kind === undefined || reading.kind === kind)
      .slice(0, limit);
  },
  async latest() {
    await delay();
    const newest = (kind: VitalReading['kind']) =>
      mockVitalsNewestFirst().find(reading => reading.kind === kind) ?? null;
    const weight = newest('weight');
    const heightCm = currentUser?.heightCm ?? 175;
    return vitalsLatestSchema.parse({
      heart_rate: newest('heart_rate'),
      blood_pressure: newest('blood_pressure'),
      weight,
      bmi: weight
        ? {
            id: 'bmi',
            kind: 'bmi',
            value: Math.round((weight.value / (heightCm / 100) ** 2) * 10) / 10,
            secondary: null,
            recordedAt: weight.recordedAt,
          }
        : null,
      disclaimer: MOCK_DISCLAIMER,
    });
  },
  async log(reading) {
    await delay();
    if (reading.kind === 'bmi') {
      throw new ApiError(
        'validation',
        'BMI is worked out from your weight and height.',
        422,
        { kind: 'BMI is worked out from your weight and height.' },
        'VALIDATION_FAILED',
      );
    }
    if (!mockVitals.has(reading.id)) {
      mockVitals.set(reading.id, vitalReadingSchema.parse(reading));
    }
    return mockVitals.get(reading.id)!;
  },
  async remove(id) {
    await delay();
    if (!mockVitals.delete(id)) {
      throw notFound('That reading');
    }
    return { ok: true };
  },
  async score() {
    await delay();
    return healthScoreSchema.parse({
      score: healthHighlights.score,
      outOf: healthHighlights.outOf,
      band: 'Good',
      factors: [
        {
          id: 'activity',
          label: 'Activity',
          weight: 30,
          points: 24,
          detail:
            'A 7-day average of 8,000 verified steps against your 10,000 goal.',
        },
        {
          id: 'hydration',
          label: 'Hydration',
          weight: 20,
          points: 17,
          detail: 'Your water goal was reached on 6 of the last 7 days.',
        },
        {
          id: 'vitals',
          label: 'Vitals',
          weight: 20,
          points: 20,
          detail: 'Heart rate normal, blood pressure normal.',
        },
        {
          id: 'bmi',
          label: 'BMI',
          weight: 15,
          points: 15,
          detail: 'BMI 22.9 — healthy.',
        },
        {
          id: 'consistency',
          label: 'Consistency',
          weight: 15,
          points: 6,
          detail: 'A current streak of 3 days, of the 7 that count in full.',
        },
      ],
      disclaimer: MOCK_DISCLAIMER,
    });
  },
};

// ─── Content ───────────────────────────────────────────────────────────────

const MOCK_TIPS: Record<ContentTopic, { title: string | null; text: string }> =
  {
    motivation: {
      title: null,
      text: 'Small steps every day lead to big results.',
    },
    hydration: { title: null, text: hydrationTip },
    reminders: {
      title: 'Small sips, big difference',
      text: 'A glass every couple of hours beats a litre in one go — your body can only take in so much at a time.',
    },
    nutrition: { title: null, text: nutritionTip },
    health: { title: null, text: healthTip },
    heart_rate: {
      title: 'Keep Your Heart Healthy',
      text: 'Regular exercise, good sleep and a balanced diet',
    },
    blood_pressure: {
      title: 'Keep Your BP In Check',
      text: 'Stay active, sleep well and monitor regularly',
    },
  };

/**
 * The invite card each screen opens with, as the seeded campaign writes them.
 *
 * `{coins}` is already filled here: the real server fills it from
 * `coins.referral` as it is paying, and a mock that left the placeholder in
 * would be the one place in the app where a reader sees the braces.
 */
const MOCK_REFERRAL_CARDS: Record<string, Omit<ReferralCard, 'screen'>> = {
  home: {
    id: 'home-invite-1',
    title: 'Walk together, earn together',
    message:
      'Invite a friend and you each get 20 coins once they log their first workout.',
    ctaLabel: 'Invite friends',
    accent: 'brand',
    position: 'middle',
    emoji: '🤝',
    inviterCoins: 20,
    inviteeCoins: 20,
  },
  wallet: {
    id: 'wallet-invite-1',
    title: 'The quickest 20 coins here',
    message:
      'No walking needed. Share your code and collect 20 coins for every friend who joins.',
    ctaLabel: 'Share your code',
    accent: 'gold',
    position: 'middle',
    emoji: '🪙',
    inviterCoins: 20,
    inviteeCoins: 20,
  },
  shop: {
    id: 'shop-invite-1',
    title: 'Short of coins?',
    message:
      'Every friend who joins is 20 coins towards whatever is in your basket.',
    ctaLabel: 'Invite friends',
    accent: 'primary',
    position: 'middle',
    emoji: '🛍',
    inviterCoins: 20,
    inviteeCoins: 20,
  },
  challenges: {
    id: 'challenges-invite-1',
    title: 'Challenges are better with company',
    message:
      'Bring a friend in and you both pick up 20 coins before the week even starts.',
    ctaLabel: 'Invite friends',
    accent: 'brand',
    position: 'bottom',
    emoji: '🏆',
    inviterCoins: 20,
    inviteeCoins: 20,
  },
  nutrition: {
    id: 'nutrition-invite-1',
    title: 'Eating well is easier shared',
    message: 'Invite a friend to track theirs too and you each earn 20 coins.',
    ctaLabel: 'Invite friends',
    accent: 'success',
    position: 'bottom',
    emoji: '🥬',
    inviterCoins: 20,
    inviteeCoins: 20,
  },
  health: {
    id: 'health-invite-1',
    title: 'Keep each other honest',
    message: 'A friend logging their own numbers earns you both 20 coins.',
    ctaLabel: 'Invite friends',
    accent: 'primary',
    position: 'middle',
    emoji: '🫂',
    inviterCoins: 20,
    inviteeCoins: 20,
  },
  hydration: {
    id: 'hydration-invite-1',
    title: 'Drink up, and bring a friend',
    message: 'Invite someone to Vokve and 20 coins land in both wallets.',
    ctaLabel: 'Invite friends',
    accent: 'primary',
    position: 'bottom',
    emoji: '💧',
    inviterCoins: 20,
    inviteeCoins: 20,
  },
  streak: {
    id: 'streak-invite-1',
    title: 'Streaks love a rival',
    message: 'Invite a friend, earn 20 coins each, then see who breaks first.',
    ctaLabel: 'Invite friends',
    accent: 'brand',
    position: 'bottom',
    emoji: '🔥',
    inviterCoins: 20,
    inviteeCoins: 20,
  },
  analytics: {
    id: 'analytics-invite-1',
    title: 'Numbers worth comparing',
    message:
      'Get a friend on board and you each collect 20 coins to start with.',
    ctaLabel: 'Invite friends',
    accent: 'brand',
    position: 'bottom',
    emoji: '📈',
    inviterCoins: 20,
    inviteeCoins: 20,
  },
  account: {
    id: 'account-invite-1',
    title: 'Invite friends, earn 20 coins',
    message:
      'They get 20 coins to start and you get 20 once they log a workout.',
    ctaLabel: 'Share your code',
    accent: 'gold',
    position: 'top',
    emoji: '🎁',
    inviterCoins: 20,
    inviteeCoins: 20,
  },
};

export const mockContentApi: ContentApi = {
  async tip(topic) {
    await delay();
    return contentTipSchema.parse({
      id: `${topic}-1`,
      topic,
      ...MOCK_TIPS[topic],
    });
  },
  async referralCards() {
    await delay();
    return referralCardsSchema.parse({
      cards: Object.fromEntries(
        Object.entries(MOCK_REFERRAL_CARDS).map(([screen, card]) => [
          screen,
          { ...card, screen },
        ]),
      ),
    });
  },
  // No campaign is written against the mock: a banner is the operator's,
  // and the demo has no operator.
  async campaignBanners() {
    await delay();
    return { banners: [] };
  },
  async campaignBannerAction() {
    await delay();
    return { ok: true };
  },
  // The layout an untouched panel serves: the demo has no operator to move a block.
  async homeLayout() {
    await delay();
    return DEFAULT_APP_HOME_LAYOUT;
  },
  // Nor is a pop-up: the demo opens on Home with nothing in the way.
  async popups() {
    await delay();
    return {
      mode: 'carousel',
      autoAdvanceSeconds: 5,
      resumeAfterMinutes: 30,
      popups: [],
    };
  },
  async popupAction() {
    await delay();
    return { ok: true };
  },
};

/**
 * The days the mock has been sent, by date — what `today` and `weekly`
 * answer from, so the server's side of a synced day is the one that was
 * synced and an unsynced day is honestly empty.
 */
let mockActivityDays = new Map<string, DailyActivity>();
let mockNonces = new Map<string, number>();
/** Every snapshot taken, by hash, with the answer it got. */
let mockIngested = new Map<string, StepIngestResult>();
/** The latest snapshot of each day, and when it came — what `sources` explains. */
let mockSnapshots = new Map<
  string,
  { payload: MockSnapshotPayload; at: string }
>();
/** When a Play Integrity verdict last arrived; 0 before the first. */
let mockIntegrityAt = 0;

/** The server's idea of a fresh verdict: older than this and it asks again. */
const MOCK_INTEGRITY_FRESH_MS = 6 * 3_600_000;
/**
 * Stands in for the project the server decodes tokens with. Not a real one,
 * so a debug build's token request fails and reports why — the path a phone
 * without the Play Store takes.
 */
export const MOCK_CLOUD_PROJECT_NUMBER = 123_456_789_012;
/** How far back a day can still be sent, as the server bounds it. */
const MOCK_INGEST_MAX_AGE_DAYS = 7;
/** Steps in a minute that make it an active one. */
const MOCK_ACTIVE_MINUTE_STEPS = 60;

/** Local `YYYY-MM-DD`, `days` before today. */
function mockDateDaysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}`;
}

const emptyDay = (date: string): DailyActivity =>
  dailyActivitySchema.parse({ date });

/** The parts of a signed snapshot the mock reads. */
interface MockSnapshotPayload {
  date?: unknown;
  nonce?: unknown;
  deviceSteps?: unknown;
  recoveredSteps?: unknown;
  suspectSteps?: unknown;
  /** What the phone's vehicle gate held back, already out of `resolved` (A29). */
  gatedSteps?: unknown;
  resolved?: { steps?: unknown; usedExternal?: unknown };
  minutes?: { steps?: unknown }[];
  sources?: {
    packageName?: unknown;
    appName?: unknown;
    kind?: unknown;
    steps?: unknown;
    manualSteps?: unknown;
    isWearable?: unknown;
    isPlatform?: unknown;
    isSelf?: unknown;
  }[];
}

/** The tracker set-up the mock hands out — the real server's defaults. */
const MOCK_ACTIVITY_CONFIG = {
  tracker: {
    healthConnectReadTypes: ['steps', 'distance'],
    healthConnectWriteEnabled: false,
    healthConnectIgnoreManualEntries: true,
    wearableTrust: 'catalog',
    wearableAllowlist: ['com.google.android.apps.fitness'],
    gapRecovery: 'drop',
    historyRetentionDays: 400,
    motionWindowRetention: 864,
    fraudDetection: { enabled: true, mode: 'flag' },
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
    include: ['minutes', 'motionWindows', 'healthConnectRecords'],
    healthConnectRecordTypes: ['steps', 'distance'],
  },
};

/** `YYYY-MM-DD` arithmetic on local calendar days. */
function mockAddDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}`;
}

/** The days of a range grouped as the server groups them. */
function mockBuckets(
  from: string,
  to: string,
  granularity: 'day' | 'week' | 'month',
): { start: string; end: string; days: string[] }[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = mockAddDays(day, 1)) days.push(day);
  if (granularity === 'day') {
    return days.map(day => ({ start: day, end: day, days: [day] }));
  }
  const out: { start: string; end: string; days: string[] }[] = [];
  days.forEach((day, index) => {
    const last = out[out.length - 1];
    const startsNew =
      granularity === 'week'
        ? index % 7 === 0
        : !last || last.start.slice(0, 7) !== day.slice(0, 7);
    if (startsNew || !last) {
      out.push({ start: day, end: day, days: [day] });
    } else {
      last.days.push(day);
      last.end = day;
    }
  });
  return out;
}

const num = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

/**
 * The day a snapshot describes, judged the simple way: the phone's own count
 * — less what a vehicle shook out of it, what it recovered in one go and
 * what it flagged — is what verifies. The real server weighs a trusted
 * watch, the motion windows and the device's history as well; this is enough
 * for every screen to have a number.
 */
function mockDayFrom(
  date: string,
  payload: MockSnapshotPayload,
): DailyActivity {
  const steps = Math.max(0, Math.round(num(payload.resolved?.steps)));
  const clean =
    num(payload.deviceSteps) -
    num(payload.gatedSteps) -
    num(payload.recoveredSteps) -
    num(payload.suspectSteps);
  const verifiedSteps = Math.max(0, Math.min(steps, Math.round(clean)));
  const activeMinutes = (payload.minutes ?? []).filter(
    minute => num(minute.steps) >= MOCK_ACTIVE_MINUTE_STEPS,
  ).length;
  return dailyActivitySchema.parse({
    date,
    steps,
    verifiedSteps,
    distanceKm: Math.round(steps * 0.00075 * 100) / 100,
    activeMinutes,
    caloriesBurned: Math.round(steps * 0.04),
    source:
      payload.resolved?.usedExternal === true ? 'health_connect' : 'device',
    verified: verifiedSteps > 0,
  });
}

export const mockActivityApi: ActivityApi = {
  async today(): Promise<DailyActivity> {
    await delay();
    const date = mockDateDaysAgo(0);
    return mockActivityDays.get(date) ?? emptyDay(date);
  },

  async weekly(): Promise<DailyActivity[]> {
    await delay();
    return Array.from({ length: 7 }, (_, index) => {
      const date = mockDateDaysAgo(6 - index);
      return mockActivityDays.get(date) ?? emptyDay(date);
    });
  },

  async day(date) {
    await delay();
    return mockActivityDays.get(date) ?? emptyDay(date);
  },

  async config() {
    await delay();
    return activityConfigSchema.parse({
      ...MOCK_ACTIVITY_CONFIG,
      playIntegrity: { cloudProjectNumber: MOCK_CLOUD_PROJECT_NUMBER },
    });
  },

  /**
   * The server's suggestion, abridged: where the user walks now (the days
   * synced, or their activity level), one stretch on, up to the target for
   * their age and BMI.
   */
  async goal() {
    await delay();
    const user = currentUser;
    const recent = Array.from(
      { length: MOCK_GOAL.historyDays },
      (_, index) =>
        mockActivityDays.get(mockDateDaysAgo(index + 1))?.steps ?? 0,
    ).filter(steps => steps > 0);
    const recentSteps = recent.length >= MOCK_GOAL.minDaysWithSteps;
    const age = user?.dateOfBirth
      ? new Date().getFullYear() - Number(user.dateOfBirth.slice(0, 4))
      : null;
    const bmi =
      user?.heightCm && user.weightKg
        ? user.weightKg / (user.heightCm / 100) ** 2
        : null;
    const now = recentSteps
      ? recent.reduce((sum, steps) => sum + steps, 0) / recent.length
      : MOCK_GOAL.typicalByLevel[user?.activityLevel ?? 'moderate'];
    const target =
      (age === null || (age >= 18 && age < 60)
        ? 10_000
        : age < 18
        ? 12_000
        : age < 70
        ? 8000
        : 7000) + (bmi !== null && bmi >= 25 ? 1000 : 0);
    const suggested =
      now >= target ? now : Math.min(target, now + MOCK_GOAL.stretch);
    const recommended = Math.min(
      MOCK_GOAL.max,
      Math.max(
        MOCK_GOAL.min,
        Math.round(suggested / MOCK_GOAL.increment) * MOCK_GOAL.increment,
      ),
    );
    return stepGoalSchema.parse({
      goal: mockSettings.dailyStepGoal,
      recommended,
      basedOn: { age: age !== null, bmi: bmi !== null, recentSteps },
      min: MOCK_GOAL.min,
      max: MOCK_GOAL.max,
      increment: MOCK_GOAL.increment,
      chosenAt: mockGoalChosenAt,
    });
  },

  /** The real range's arithmetic, over the days the mock has been sent. */
  async range({ from, to, granularity }) {
    await delay();
    if (from > to || (granularity === 'hour' && from !== to)) {
      throw new ApiError('validation', 'Check the highlighted fields.', 422);
    }
    const dayOf = (date: string) =>
      mockActivityDays.get(date) ?? emptyDay(date);
    const pad = (n: number) => String(n).padStart(2, '0');
    let points;
    if (granularity === 'hour') {
      // The mock keeps no hours; a synced day's steps are put at noon.
      const day = dayOf(from);
      points = Array.from({ length: 24 }, (_, hour) => ({
        start: `${from}T${pad(hour)}:00`,
        end: `${from}T${pad(hour)}:59`,
        steps: hour === 12 ? day.steps : 0,
        verifiedSteps: hour === 12 ? day.verifiedSteps : 0,
      }));
    } else {
      points = mockBuckets(from, to, granularity).map(bucket => ({
        start: bucket.start,
        end: bucket.end,
        steps: bucket.days.reduce((sum, date) => sum + dayOf(date).steps, 0),
        verifiedSteps: bucket.days.reduce(
          (sum, date) => sum + dayOf(date).verifiedSteps,
          0,
        ),
      }));
    }
    const days = [...mockActivityDays.values()].filter(
      day => day.date >= from && day.date <= to,
    );
    const best = days.reduce<{ date: string; steps: number } | null>(
      (top, day) =>
        day.steps > (top?.steps ?? 0)
          ? { date: day.date, steps: day.steps }
          : top,
      null,
    );
    return activityRangeSchema.parse({
      from,
      to,
      granularity,
      points,
      totals: {
        steps: days.reduce((sum, day) => sum + day.steps, 0),
        verifiedSteps: days.reduce((sum, day) => sum + day.verifiedSteps, 0),
        distanceKm: days.reduce((sum, day) => sum + day.distanceKm, 0),
        caloriesBurned: days.reduce((sum, day) => sum + day.caloriesBurned, 0),
        activeMinutes: days.reduce((sum, day) => sum + day.activeMinutes, 0),
        activeDays: days.filter(day => day.steps > 0).length,
      },
      best,
    });
  },

  /**
   * The day's latest snapshot, explained the simple way the mock judges it:
   * the phone's own count less what it recovered or flagged. Every Health
   * Connect source is listed and none of them is used — the real server's
   * matching is what the sources page exists to show.
   */
  async sources(date) {
    await delay();
    const day = mockActivityDays.get(date) ?? emptyDay(date);
    const latest = mockSnapshots.get(date);
    if (!latest) {
      return stepSourcesReportSchema.parse({
        date,
        scoredAt: null,
        day,
        explanation: ['Nothing has been synced for this day yet.'],
        devices: [],
        records: [],
        uploads: [],
        checks: null,
      });
    }
    const { payload, at } = latest;
    // What the phone counted as steps: the sensor's total less what the
    // vehicle gate held back (A29), which is in no minute and in nothing
    // the phone showed.
    const counted = Math.round(
      num(payload.deviceSteps) - num(payload.gatedSteps),
    );
    const gated = Math.max(0, Math.round(num(payload.gatedSteps)));
    const recovered = Math.round(num(payload.recoveredSteps));
    const flagged = Math.round(num(payload.suspectSteps));
    const clean = Math.max(0, counted - recovered - flagged);
    const sources = (payload.sources ?? [])
      .filter(source => source.isSelf !== true)
      .map(source => {
        const steps = Math.max(0, Math.round(num(source.steps)));
        const manualSteps = Math.max(0, Math.round(num(source.manualSteps)));
        const countable = Math.max(0, steps - manualSteps);
        return {
          packageName: String(source.packageName ?? 'unknown'),
          appName: String(source.appName ?? source.packageName ?? 'Unknown'),
          kind: String(source.kind ?? 'app'),
          isWearable: source.isWearable === true,
          isPlatform: source.isPlatform === true,
          steps,
          manualSteps,
          countable,
          ratioToPhone:
            counted > 0 ? Math.round((countable / counted) * 100) / 100 : null,
          status: 'lower' as const,
          note: 'Listed by the mock backend, which counts the phone alone.',
        };
      });
    return stepSourcesReportSchema.parse({
      date,
      scoredAt: at,
      day,
      explanation: [
        `This phone counted ${counted.toLocaleString('en-IN')} steps.`,
        `${clean.toLocaleString(
          'en-IN',
        )} of them count, once steps added in one go or flagged are left out.`,
      ],
      devices: [
        {
          deviceId: 'dev_mock',
          name: 'This phone',
          isCurrent: true,
          answeredForDay: true,
          syncedAt: at,
          phone: { counted, recovered, flagged, gated, clean },
          counted: clean,
          source: 'device',
          verified: day.verified,
          sourcesNote: null,
          sources,
          proof: { keyAttested: true, bootVerified: true, playIntegrity: null },
        },
      ],
      records: [],
      uploads: [
        {
          at,
          deviceName: 'This phone',
          phoneSteps: counted,
          shownSteps: Math.round(num(payload.resolved?.steps)),
          playIntegrity: null,
        },
      ],
      checks: null,
    });
  },

  async ingestNonce() {
    await delay();
    const nonce = nextId('nonce');
    const expiresAt = Date.now() + MOCK_CHALLENGE_TTL_MS;
    mockNonces.set(nonce, expiresAt);
    return { nonce, expiresAt: new Date(expiresAt).toISOString() };
  },

  /**
   * The real ingest's checks, in its order: a snapshot seen before is
   * answered as it was the first time; then the key, the nonce and the
   * integrity verdict, every one of them before the nonce is spent — so a
   * refusal can be answered with the same snapshot.
   */
  async ingest(payload) {
    await delay();
    if (!currentUser) {
      throw new ApiError(
        'unauthorized',
        'Your session has expired.',
        401,
        null,
        'UNAUTHORIZED',
      );
    }

    const seen = mockIngested.get(payload.snapshot.payloadSha256);
    if (seen) {
      return { ...seen, duplicate: true };
    }

    let signed: MockSnapshotPayload;
    try {
      signed = JSON.parse(
        payload.snapshot.signedPayload,
      ) as MockSnapshotPayload;
    } catch {
      throw new ApiError(
        'validation',
        'That step snapshot could not be read.',
        422,
        null,
        'SNAPSHOT_INVALID',
      );
    }

    if (!mockAttestedKeys.has(payload.snapshot.keyId)) {
      throw new ApiError(
        'forbidden',
        'This phone needs to confirm it is genuine before steps can sync.',
        403,
        null,
        'ATTESTATION_REQUIRED',
      );
    }

    const nonce = typeof signed.nonce === 'string' ? signed.nonce : '';
    const nonceExpiresAt = mockNonces.get(nonce);
    if (nonceExpiresAt === undefined || nonceExpiresAt < Date.now()) {
      throw new ApiError(
        'unknown',
        'That sync ran out of time. Trying again.',
        409,
        null,
        'NONCE_INVALID',
      );
    }

    if (
      !payload.integrity &&
      Date.now() - mockIntegrityAt > MOCK_INTEGRITY_FRESH_MS
    ) {
      throw new ApiError(
        'forbidden',
        'This phone needs a fresh integrity check.',
        403,
        { cloudProjectNumber: MOCK_CLOUD_PROJECT_NUMBER },
        'INTEGRITY_REQUIRED',
      );
    }
    if (payload.integrity) {
      mockIntegrityAt = Date.now();
    }

    mockNonces.delete(nonce);

    const oldest = mockDateDaysAgo(MOCK_INGEST_MAX_AGE_DAYS);
    const today = mockDateDaysAgo(0);
    if (
      signed.date !== payload.date ||
      payload.date < oldest ||
      payload.date > today
    ) {
      throw new ApiError(
        'validation',
        'That day can no longer be synced.',
        422,
        null,
        'SNAPSHOT_DATE_OUT_OF_RANGE',
      );
    }

    const day = mockDayFrom(payload.date, signed);
    mockActivityDays.set(payload.date, day);
    mockSnapshots.set(payload.date, {
      payload: signed,
      at: new Date().toISOString(),
    });
    const result = stepIngestResultSchema.parse({ day });
    mockIngested.set(payload.snapshot.payloadSha256, result);
    return result;
  },
};

/**
 * The same chip-per-topic map the notifications store keeps; repeated here
 * rather than imported so the mock does not pull a store into the API layer.
 */
const MOCK_FEED_CATEGORY: Record<
  AppNotification['topic'],
  'activity' | 'reward' | 'system'
> = {
  steps: 'activity',
  workout: 'activity',
  streak: 'activity',
  hydration: 'activity',
  coins: 'reward',
  challenge: 'reward',
  reward: 'reward',
  health: 'system',
  system: 'system',
};

/** Read state lives here across calls, so a row read stays read until sign-out. */
let mockFeed: AppNotification[] = seedNotifications.map(entry => ({
  ...entry,
}));

export const mockNotificationApi: NotificationApi = {
  async list(query = {}) {
    await delay();
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const rows = query.category
      ? mockFeed.filter(n => MOCK_FEED_CATEGORY[n.topic] === query.category)
      : mockFeed;
    const after = query.cursor
      ? rows.findIndex(n => n.id === query.cursor)
      : -1;
    const data = rows.slice(after + 1, after + 1 + limit).map(n => ({ ...n }));
    const last = data[data.length - 1];
    const hasMore =
      last !== undefined &&
      rows.findIndex(n => n.id === last.id) < rows.length - 1;
    return { data, nextCursor: hasMore ? last.id : null };
  },
  async counts() {
    await delay();
    const counts = {
      all: mockFeed.length,
      activity: 0,
      reward: 0,
      system: 0,
      unread: 0,
    };
    for (const n of mockFeed) {
      counts[MOCK_FEED_CATEGORY[n.topic]] += 1;
      if (!n.read) counts.unread += 1;
    }
    return counts;
  },
  async markRead(id) {
    await delay();
    mockFeed = mockFeed.map(n => (n.id === id ? { ...n, read: true } : n));
    return { ok: true };
  },
  async markAllRead() {
    await delay();
    mockFeed = mockFeed.map(n => (n.read ? n : { ...n, read: true }));
    return { ok: true };
  },
};

/** The server's defaults: everything on but health, quiet 22:00–07:00, SMS on, email off. */
let mockPreferences: NotificationPreferences = {
  categories: {
    activity: true,
    coins: true,
    challenges: true,
    orders: true,
    offers: true,
    announcements: true,
    referrals: true,
    health: false,
    motivation: true,
  },
  quietHours: { enabled: true, start: '22:00', end: '07:00' },
  sms: true,
  email: false,
};

export const mockNotificationPreferencesApi: NotificationPreferencesApi = {
  async get() {
    await delay();
    return mockPreferences;
  },
  async update(patch) {
    await delay();
    mockPreferences = {
      categories: { ...mockPreferences.categories, ...patch.categories },
      quietHours: { ...mockPreferences.quietHours, ...patch.quietHours },
      sms: patch.sms ?? mockPreferences.sms,
      email: patch.email ?? mockPreferences.email,
    };
    return mockPreferences;
  },
};

// ─── Commerce ──────────────────────────────────────────────────────────────

/** The till's rules the mock charges by — the server's defaults, so the sums agree with the backend tests. */
export const MOCK_SHOP_CONFIG: ShopConfig = {
  currency: 'INR',
  coinValuePaise: 25,
  coinShareMax: 0.3,
  shippingFeePaise: 4900,
  freeShippingAbovePaise: 99900,
  maxQuantityPerLine: 5,
  paymentProvider: 'mock',
  paymentKeyId: null,
  paymentMethods: ['coins', 'coins_upi', 'upi', 'card', 'netbanking'],
  stepUpThreshold: 1000,
  deliveryEstimate: '2–4 working days',
  returnPolicy: 'Free cancellation until it ships',
  paymentMode: 'mixed',
  coinShareMin: 0,
  couponsEnabled: true,
  deliveryNotice: 'Delivery partners may call you for verification if needed.',
  // The mock, like a server outside production, logs WhatsApp updates.
  offersWhatsAppUpdates: true,
};

/**
 * The server's `resolveMethod`, mirrored: the method and the sums have to
 * agree, or the member is told to look again rather than charged a way
 * they did not pick. No method at all is the older client, read from the
 * sums.
 */
function mockResolveMethod(
  chosen: PaymentMethod | undefined,
  quote: Quote,
): PaymentMethod | null {
  const menu = MOCK_SHOP_CONFIG.paymentMethods;
  if (!chosen) {
    const implied: PaymentMethod =
      quote.payable === 0
        ? 'coins'
        : quote.coinsApplied > 0
        ? 'coins_upi'
        : 'upi';
    return quote.paymentMethods.includes(implied)
      ? implied
      : quote.paymentMethods[0] ?? null;
  }
  if (!menu.includes(chosen)) {
    throw new ApiError(
      'validation',
      'That way of paying is not available right now.',
      422,
      { method: chosen, offered: quote.paymentMethods },
      'PAYMENT_METHOD_UNAVAILABLE',
    );
  }
  const spendsCoins = chosen === 'coins' || chosen === 'coins_upi';
  const wrong = (message: string) =>
    new ApiError(
      'validation',
      message,
      422,
      { method: chosen, coins: quote.coinsApplied, payable: quote.payable },
      'PAYMENT_METHOD_MISMATCH',
    );
  if (chosen === 'coins' && quote.payable > 0) {
    throw wrong(
      'Your coins do not cover this order. Pick coins with UPI or a card.',
    );
  }
  if (
    chosen === 'coins_upi' &&
    (quote.coinsApplied === 0 || quote.payable === 0)
  ) {
    throw wrong(
      'This order is not part coins and part money. Pick another way to pay.',
    );
  }
  if (!spendsCoins && quote.coinsApplied > 0) {
    throw wrong(
      'This order is set to spend coins. Pick a way to pay that uses them.',
    );
  }
  if (!spendsCoins && quote.payable === 0) {
    throw wrong('There is nothing left to pay for this order.');
  }
  return chosen;
}

/** The coins at and above which the mock, like the server, asks for a step-up. */
export const MOCK_STEP_UP_THRESHOLD = MOCK_SHOP_CONFIG.stepUpThreshold;
/** How long the mock holds an unpaid order. */
const MOCK_PAYMENT_WINDOW_MS = 30 * 60_000;

let mockStock = new Map(
  shopItems.map(item => [item.id, item.inStock ? 25 : 0]),
);
let mockOrders: Order[] = [];

/**
 * When each mock order reached each state — the server's events in
 * miniature, and the only way the timeline can say *when* a parcel was
 * packed rather than only that it was.
 */
const mockOrderEvents = new Map<string, Partial<Record<OrderStatus, string>>>();

/** The stops an order makes on its way to the door, in order (RULES R5). */
const MOCK_JOURNEY: readonly OrderStatus[] = [
  'placed',
  'confirmed',
  'shipped',
  'delivered',
];

const MOCK_STOP_TITLE: Record<OrderStatus, string> = {
  pending_payment: 'Awaiting Payment',
  placed: 'Order Placed',
  confirmed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

const MOCK_HEADLINE: Record<OrderStatus, string> = {
  pending_payment: 'Your order is held, waiting for payment.',
  placed: 'Your order is being prepared.',
  confirmed: 'Your order is packed and ready to ship.',
  shipped: 'Your order is on the way!',
  delivered: 'Your order has been delivered.',
  cancelled: 'Your order was cancelled.',
  refunded: 'Your order was refunded.',
};

/** Which states each tab of the orders list holds — the server's grouping. */
const MOCK_FILTER_STATUSES: Record<OrderFilter, readonly OrderStatus[] | null> =
  {
    all: null,
    processing: ['pending_payment', 'placed', 'confirmed'],
    shipped: ['shipped'],
    delivered: ['delivered'],
    cancelled: ['cancelled', 'refunded'],
  };

/** The window the mock's returns promise runs for, as the server's ⚙ has it. */
const MOCK_RETURN_WINDOW_DAYS = 7;

/**
 * Recomputes everything the order page reads off a state change: the
 * timeline, the line it leads with, the courier's link and the returns
 * promise. The server does this on every read, so the mock does too rather
 * than letting a paid or cancelled order keep the journey it was born with.
 */
function withJourney(order: Order): Order {
  const at = mockOrderEvents.get(order.id) ?? {};
  const reached = MOCK_JOURNEY.indexOf(order.status);
  const stops = MOCK_JOURNEY.map((status, index) => ({
    status,
    title: MOCK_STOP_TITLE[status],
    at: at[status] ?? null,
    done: index <= reached,
  }));
  const timeline =
    order.status === 'cancelled' || order.status === 'refunded'
      ? [
          ...stops
            .filter(stop => stop.at !== null)
            .map(stop => ({ ...stop, done: true })),
          {
            status: order.status,
            title: MOCK_STOP_TITLE[order.status],
            at: at[order.status] ?? order.updatedAt,
            done: true,
          },
        ]
      : order.status === 'pending_payment'
      ? [
          {
            status: order.status,
            title: MOCK_STOP_TITLE[order.status],
            at: order.placedAt,
            done: true,
          },
          ...stops,
        ]
      : stops;
  const deliveredAt = at.delivered ?? null;
  const until = deliveredAt
    ? new Date(
        new Date(deliveredAt).getTime() + MOCK_RETURN_WINDOW_DAYS * 86_400_000,
      )
    : null;
  return {
    ...order,
    timeline,
    headline: MOCK_HEADLINE[order.status],
    trackingUrl: order.trackingRef
      ? `https://track.vokve.com/${encodeURIComponent(order.trackingRef)}`
      : null,
    returns: {
      eligible:
        order.status === 'delivered' &&
        until !== null &&
        until.getTime() > Date.now(),
      windowDays: MOCK_RETURN_WINDOW_DAYS,
      until: until?.toISOString() ?? null,
      note: `Easy returns within ${MOCK_RETURN_WINDOW_DAYS} days (as per policy).`,
    },
    addressChangeable:
      order.status === 'pending_payment' || order.status === 'placed',
  };
}

/** Records the moment an order reached a state, then redraws its journey. */
function markReached(order: Order, at: string): Order {
  mockOrderEvents.set(order.id, {
    ...mockOrderEvents.get(order.id),
    [order.status]: at,
  });
  return withJourney(order);
}
let mockAddresses: Address[] = [];
let mockCart: {
  itemId: string;
  quantity: number;
  size: string | null;
  color: string | null;
  addedAt: string;
}[] = [];
let mockWishlist: { itemId: string; addedAt: string }[] = [];
let mockReviews: (Review & { userId: string })[] = [];
/** `<userId>:<reviewId>` — what each member has reported (D-140). */
let mockReportedReviews = new Set<string>();
/** What this member opened, newest first (RULES R21). */
let mockViews: { itemId: string; at: string }[] = [];
/**
 * Questions about products (RULES R22): a few the team wrote, so a page
 * has answers to show without a server, and whatever this member asks —
 * which waits, since there is no team here to answer it.
 */
const MOCK_TEAM_QUESTIONS: readonly (ShopQuestion & { userId: null })[] = [
  {
    id: 'qst_tee_wash',
    itemId: 'tee',
    question: 'Can it go in the washing machine?',
    authorName: 'VOKVE team',
    askedAt: '2026-11-20T10:00:00.000Z',
    answer: 'Yes — 30°C, inside out, and skip the dryer to keep the print sharp.',
    answeredBy: 'VOKVE team',
    answeredAt: '2026-11-20T10:00:00.000Z',
    status: 'answered',
    mine: false,
    userId: null,
  },
  {
    id: 'qst_tee_fit',
    itemId: 'tee',
    question: 'Is it a slim fit or a regular fit?',
    authorName: 'Riya',
    askedAt: '2026-11-22T08:30:00.000Z',
    answer: 'Regular fit. If you like it close to the body, take one size down.',
    answeredBy: 'VOKVE team',
    answeredAt: '2026-11-22T12:00:00.000Z',
    status: 'answered',
    mine: false,
    userId: null,
  },
  {
    id: 'qst_bottle_cold',
    itemId: 'steel-bottle',
    question: 'How long does it keep water cold?',
    authorName: 'Arjun',
    askedAt: '2026-11-18T09:00:00.000Z',
    answer: 'Around 24 hours cold and 12 hours hot, with the lid closed.',
    answeredBy: 'VOKVE team',
    answeredAt: '2026-11-18T15:00:00.000Z',
    status: 'answered',
    mine: false,
    userId: null,
  },
];
let mockQuestions: (ShopQuestion & { userId: string | null })[] =
  MOCK_TEAM_QUESTIONS.map(row => ({ ...row }));
/** The banners an operator might put on a product page (RULES R21). */
const MOCK_BANNERS: readonly (ShopBanner & { departments: string[] })[] = [
  {
    id: 'bnr_welcome',
    kind: 'offer',
    imageUrl: null,
    title: '10% off your first order',
    subtitle: 'Up to ₹150 on orders of ₹499 or more',
    ctaLabel: 'Shop now',
    couponCode: 'WELCOME10',
    link: 'shop',
    tone: 'brand',
    departments: [],
  },
  {
    id: 'bnr_fit50',
    kind: 'offer',
    imageUrl: null,
    title: '₹50 off orders of ₹799+',
    subtitle: 'Use it up to three times',
    ctaLabel: null,
    couponCode: 'FIT50',
    link: null,
    tone: 'success',
    departments: [],
  },
  {
    id: 'bnr_kids',
    kind: 'promotion',
    imageUrl: null,
    title: 'Kids sports week',
    subtitle: 'Balls, rackets and goggles for the little ones',
    ctaLabel: 'See Kids',
    couponCode: null,
    link: 'department:kids',
    tone: 'dark',
    departments: [],
  },
  {
    id: 'bnr_walk',
    kind: 'promotion',
    imageUrl: null,
    title: 'Walk more, pay less',
    subtitle: 'Every step earns coins you can spend here',
    ctaLabel: null,
    couponCode: null,
    link: 'wallet',
    tone: 'accent',
    departments: [],
  },
];
/** The product page's parts, as the server ships them (⚙ `productPage.sections`). */
const MOCK_PRODUCT_SECTIONS = [
  { id: 'offers', title: null },
  { id: 'delivery', title: 'Delivery details' },
  { id: 'details', title: 'Product highlights' },
  { id: 'priceDetails', title: 'Price details' },
  { id: 'similar', title: 'Similar products' },
  { id: 'ads', title: null },
  { id: 'reviews', title: 'Ratings & reviews' },
  { id: 'questions', title: 'Questions & answers' },
  { id: 'promotions', title: null },
  { id: 'moreForYou', title: 'More products for you' },
  { id: 'recommended', title: 'Recommended for you' },
  { id: 'recentlyViewed', title: 'Recently viewed' },
] as const;
/**
 * The mock's sponsored products (D-130): the featured shelf's first two,
 * drawn as their own ads, shown everywhere the server would show them.
 */
const MOCK_AD_ITEMS = ['tee', 'yoga-mat'] as const;
const MOCK_AD_LABEL = 'Sponsored';

/** The photos members attached to reviews, by id, as data URLs (D-130). */
let mockReviewPhotos: Record<string, string> = {};

/**
 * The mock's own wallet balance for purchases, seeded from the ledger the
 * first time it is needed. Null until then so a sign-out resets it with the
 * rest, and so the figure the wallet shows and the one the shop spends
 * against start out equal.
 */
let mockBalance: number | null = null;

/** The starter coupons, as the server seeds them (RULES R16). */
const MOCK_COUPONS: readonly {
  code: string;
  title: string;
  kind: 'percent' | 'flat';
  value: number;
  maxDiscount: number | null;
  minSubtotal: number;
  perUserLimit: number;
}[] = [
  {
    code: 'WELCOME10',
    title: '10% off, up to ₹150',
    kind: 'percent',
    value: 10,
    maxDiscount: 15000,
    minSubtotal: 49900,
    perUserLimit: 1,
  },
  {
    code: 'FIT50',
    title: '₹50 off orders of ₹799 or more',
    kind: 'flat',
    value: 5000,
    maxDiscount: null,
    minSubtotal: 79900,
    perUserLimit: 3,
  },
];
/** How many of the signed-in member's live orders hold each coupon. */
let mockCouponUses = new Map<string, number>();
let mockCartCoupon: string | null = null;

const NO_DELIVERY_PREFERENCES: DeliveryPreferences = {
  instructions: '',
  whatsappUpdates: false,
  leaveAtDoor: false,
};
let mockDelivery: DeliveryPreferences = { ...NO_DELIVERY_PREFERENCES };

/** The server's settling of delivery preferences (RULES R17): trimmed, WhatsApp only where offered. */
function settleDelivery(
  patch: Partial<DeliveryPreferences> | undefined,
): DeliveryPreferences {
  const asked = { ...mockDelivery, ...patch };
  if (asked.instructions.trim().length > 120) {
    throw new ApiError(
      'validation',
      'Keep delivery instructions to 120 characters.',
      422,
      { instructions: 'Keep it to 120 characters.' },
      'VALIDATION',
    );
  }
  return {
    instructions: asked.instructions.trim(),
    whatsappUpdates:
      asked.whatsappUpdates && MOCK_SHOP_CONFIG.offersWhatsAppUpdates,
    leaveAtDoor: asked.leaveAtDoor,
  };
}

/** `paise` in whole coins, rounded up — what it costs when coins pay all of it. */
const mockCoinsFor = (paise: number) =>
  Math.ceil(paise / MOCK_SHOP_CONFIG.coinValuePaise);

/** The share of the goods coins must and may cover, as the mode means it. */
function mockShares(): { min: number; max: number } {
  if (MOCK_SHOP_CONFIG.paymentMode === 'coins') return { min: 1, max: 1 };
  if (MOCK_SHOP_CONFIG.paymentMode === 'money') return { min: 0, max: 0 };
  return {
    min: MOCK_SHOP_CONFIG.coinShareMin,
    max: MOCK_SHOP_CONFIG.coinShareMax,
  };
}

/**
 * How one item may be bought (RULES R11). The catalogue resolves each
 * item's own mode; `mixed` is the one that still follows the shop, so a
 * shop-wide mode and an item's own both land here.
 */
function mockModeOf(item: { paymentMode?: PaymentMode }): PaymentMode {
  const own = item.paymentMode ?? 'mixed';
  return own === 'mixed' ? MOCK_SHOP_CONFIG.paymentMode : own;
}

function mockCoinsCap(paise: number, mode: PaymentMode): number {
  if (mode === 'coins') return mockCoinsFor(paise);
  if (mode === 'money') return 0;
  return Math.floor(
    (paise * mockShares().max) / MOCK_SHOP_CONFIG.coinValuePaise,
  );
}

function mockCoinsFloor(paise: number, mode: PaymentMode): number {
  if (mode === 'coins') return mockCoinsFor(paise);
  if (mode === 'money') return 0;
  return Math.min(
    mockCoinsCap(paise, mode),
    Math.floor((paise * mockShares().min) / MOCK_SHOP_CONFIG.coinValuePaise),
  );
}

/**
 * The server's `coinGoalFor` (RULES R20): what one unit ordered on its own
 * takes in coins at the most coins allowed — the delivery too for a
 * coins-only item.
 */
function mockCoinGoal(paise: number, mode: PaymentMode): number {
  if (mode === 'money') return 0;
  const cfg = MOCK_SHOP_CONFIG;
  const shipping =
    cfg.freeShippingAbovePaise !== null && paise >= cfg.freeShippingAbovePaise
      ? 0
      : cfg.shippingFeePaise;
  if (mode === 'coins') return mockCoinsFor(paise) + mockCoinsFor(shipping);
  return Math.min(
    mockCoinsCap(paise, mode),
    Math.ceil((paise + shipping) / cfg.coinValuePaise),
  );
}

/** The server's pro-rata split, with the last part carrying the rounding. */
/**
 * How the coins a member spends fall across the lines, and what money is
 * left on each — the server's `spreadCoins` / `settleMoney` in miniature,
 * so a mocked order carries the same per-product split as a real one.
 */
function mockSpreadCoins(
  amount: number,
  floors: number[],
  caps: number[],
): number[] {
  const sum = (parts: number[]) =>
    parts.reduce((total, part) => total + part, 0);
  const given = floors.map((floor, index) => Math.min(floor, caps[index]));
  const left = amount - sum(given);
  if (left > 0) {
    const headroom = caps.map((cap, index) => Math.max(0, cap - given[index]));
    const extra = mockApportion(Math.min(left, sum(headroom)), headroom);
    extra.forEach((part, index) => {
      given[index] = Math.min(caps[index], given[index] + part);
    });
  }
  let residue = amount - sum(given);
  for (let index = 0; index < given.length && residue !== 0; index += 1) {
    const room = residue > 0 ? caps[index] - given[index] : given[index];
    const step = Math.min(Math.abs(residue), Math.max(0, room));
    given[index] += residue > 0 ? step : -step;
    residue += residue > 0 ? -step : step;
  }
  return given;
}

function mockSettleMoney(goods: number[], coinsValue: number[]): number[] {
  const settled = goods.map((amount, index) =>
    Math.max(0, amount - coinsValue[index]),
  );
  let over = goods.reduce(
    (sum, amount, index) => sum + Math.max(0, coinsValue[index] - amount),
    0,
  );
  for (let index = 0; index < settled.length && over > 0; index += 1) {
    const take = Math.min(settled[index], over);
    settled[index] -= take;
    over -= take;
  }
  return settled;
}

function mockApportion(amount: number, weights: number[]): number[] {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0 || amount <= 0) return weights.map(() => 0);
  const parts = weights.map(w => Math.floor((amount * w) / total));
  const given = parts.reduce((sum, part) => sum + part, 0);
  if (parts.length > 0) parts[parts.length - 1] += amount - given;
  return parts;
}

/** The ways one order can be paid — the server's `methodsForOrder`. */
function mockMethodsForOrder(order: {
  coinsMin: number;
  coinsMax: number;
  total: number;
}): PaymentMethod[] {
  const value = MOCK_SHOP_CONFIG.coinValuePaise;
  const leastSpent = Math.max(order.coinsMin, 1);
  return MOCK_SHOP_CONFIG.paymentMethods.filter(method => {
    if (method === 'coins') {
      return order.coinsMax > 0 && order.total <= order.coinsMax * value;
    }
    if (method === 'coins_upi') {
      return order.coinsMax >= leastSpent && order.total > leastSpent * value;
    }
    return order.coinsMin === 0 && order.total > 0;
  });
}

/** The server's coupon checks, for the one member the mock knows. */
function checkMockCoupon(
  code: string,
  subtotal: number,
): { applied: AppliedCoupon; errorCode: string | null } {
  const row = MOCK_COUPONS.find(entry => entry.code === code);
  const refuse = (errorCode: string, problem: string) => ({
    applied: { code, title: row?.title ?? code, discount: 0, problem },
    errorCode,
  });
  if (!row) return refuse('COUPON_INVALID', "That code isn't valid.");
  if ((mockCouponUses.get(code) ?? 0) >= row.perUserLimit) {
    return refuse(
      'COUPON_ALREADY_USED',
      row.perUserLimit === 1
        ? "You've already used this coupon."
        : `You've used this coupon ${row.perUserLimit} times already.`,
    );
  }
  if (subtotal < row.minSubtotal) {
    const short = row.minSubtotal - subtotal;
    return refuse(
      'COUPON_MIN_ORDER',
      `Add ${
        MOCK_SHOP_CONFIG.paymentMode === 'coins'
          ? `${formatCoins(mockCoinsFor(short))} coins`
          : formatMoney(short)
      } more to use ${code}.`,
    );
  }
  const off =
    row.kind === 'percent'
      ? Math.floor((subtotal * row.value) / 100)
      : row.value;
  const discount = Math.min(
    subtotal,
    row.maxDiscount === null ? off : Math.min(off, row.maxDiscount),
  );
  return {
    applied: { code, title: row.title, discount, problem: null },
    errorCode: null,
  };
}
/** Step-up tokens handed out and not yet spent. */
const mockStepUps = new Set<string>();

function currentBalance(): number {
  if (mockBalance === null) {
    mockBalance = seedCoinTransactions.reduce((sum, t) => sum + t.amount, 0);
  }
  return mockBalance;
}

/** A review as the app sees it: the row without the account that wrote it. */
function stripUser(review: Review & { userId: string }): Review {
  const visible: Review & { userId?: string } = { ...review };
  delete visible.userId;
  return visible;
}

/** The star average and count the item carries, from the mock's reviews. */
function ratingOf(itemId: string): ShopItem['rating'] {
  const mine = mockReviews.filter(r => r.itemId === itemId);
  if (mine.length === 0) return { average: 0, count: 0 };
  const sum = mine.reduce((total, r) => total + r.rating, 0);
  return {
    average: Math.round((sum / mine.length) * 10) / 10,
    count: mine.length,
  };
}

function withStock(item: (typeof shopItems)[number]): ShopItem {
  const mode = mockModeOf(item);
  return {
    ...item,
    inStock: (mockStock.get(item.id) ?? 0) > 0,
    paymentMode: mode,
    coinsMax: mockCoinsCap(item.price, mode),
    coinsMin: mockCoinsFloor(item.price, mode),
    coinPrice: mockCoinsFor(item.price),
    coinGoal: mockCoinGoal(item.price, mode),
    rating: ratingOf(item.id),
  };
}

const snapshotOf = (address: Address): Order['address'] => ({
  label: address.label,
  name: address.name,
  phone: address.phone,
  line1: address.line1,
  line2: address.line2,
  city: address.city,
  state: address.state,
  postalCode: address.postalCode,
  country: address.country,
});

const notFound = (what: string) =>
  new ApiError('not_found', `${what} could not be found.`, 404);

/**
 * The server's search, sort and paging, on the seed. The seed is already in
 * "popular" order; price and newest sorts reorder it, and a cursor is where
 * the last page ended — the same opaque `offset:` the server hands out.
 */
/** The mock's sponsored products, each its product drawn as the ad (D-130). */
function mockAds(): ShopAd[] {
  return MOCK_AD_ITEMS.map(id => shopItems.find(entry => entry.id === id))
    .filter((entry): entry is ShopItem => Boolean(entry && entry.inStock))
    .map(entry => ({
      id: `ad_${entry.id}`,
      imageUrl: null,
      title: null,
      subtitle: null,
      ctaLabel: 'Shop now',
      link: `product:${entry.id}`,
      tone: 'brand' as const,
      item: withStock(entry),
    }));
}

export const mockShopApi: ShopApi = {
  /**
   * The same weighting the server applies (RULES R19), against the mock's
   * own catalogue and wallet.
   *
   * Written out rather than stubbed with a fixed list, because the state
   * worth reaching without a server is the one the rule is about: a shelf
   * where the affordable things come first and the dear ones are still
   * on it.
   */
  async suggestions() {
    await delay();
    const coins = Math.floor(currentBalance());

    const data = shopItems
      .map(item => {
        const coinPrice = mockCoinsFor(item.price);
        const affordable = coins >= coinPrice && coinPrice > 0;
        let score = 0;
        let reason = 'Picked for you';
        if (affordable) {
          score += 2;
          reason = 'Your coins cover this';
        }
        if (item.isDeal) {
          score += 1.5;
          if (!affordable) reason = 'On offer right now';
        }
        if (item.featured) score += 1;
        return {
          suggestion: {
            itemId: item.id,
            title: item.title,
            emoji: item.emoji ?? null,
            imageUrl: item.images?.[0] ?? null,
            price: item.price,
            coinPrice,
            category: item.category,
            affordable,
            reason,
          },
          score,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(row => row.suggestion);

    return shopSuggestionsSchema.parse({ data });
  },
  async items(query = {}) {
    await delay();
    const words = (query.q ?? '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const matches = (item: (typeof shopItems)[number]) =>
      words.every(word =>
        [item.title, item.description, item.subcategory ?? '', ...item.tags]
          .join(' ')
          .toLowerCase()
          .includes(word),
      );
    // Where an item is listed, not only where it is filed (D-127).
    const listed = (item: (typeof shopItems)[number]) =>
      shopPlacesOf(item).some(
        place =>
          (!query.category || place.category === query.category) &&
          (!query.subcategory || place.subcategory === query.subcategory),
      );
    let rows = shopItems
      .filter(listed)
      .filter(
        item =>
          !query.department || item.departments.includes(query.department),
      )
      .filter(item => !query.deals || item.isDeal)
      .filter(item => !query.featured || item.featured)
      .filter(
        item => query.minPrice === undefined || item.price >= query.minPrice,
      )
      .filter(
        item => query.maxPrice === undefined || item.price <= query.maxPrice,
      )
      .filter(matches)
      .map(withStock)
      .filter(
        item =>
          query.minRating === undefined ||
          item.rating.average >= query.minRating,
      )
      .filter(item => !query.inStock || item.inStock);
    if (query.sort === 'price_asc')
      rows = [...rows].sort((a, b) => a.price - b.price);
    if (query.sort === 'price_desc')
      rows = [...rows].sort((a, b) => b.price - a.price);
    if (query.sort === 'newest') rows = [...rows].reverse();
    if (query.sort === 'rating')
      rows = [...rows].sort(
        (a, b) =>
          b.rating.average - a.rating.average ||
          b.rating.count - a.rating.count,
      );
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const offset = query.cursor
      ? Number(query.cursor.replace(/^offset:/, '')) || 0
      : 0;
    const data = rows.slice(offset, offset + limit);
    const end = offset + data.length;
    return {
      data,
      nextCursor: end < rows.length ? `offset:${end}` : null,
      total: rows.length,
    };
  },
  async categories() {
    await delay();
    // The tree as the backend seeds it (D-127): a label and a glyph per
    // shelf and department, since the real ones are rows an operator
    // writes and the app draws whatever it is sent. Counts are of where an
    // item is listed, the way the server counts them.
    const categories = shopShelves.map((shelf, index) => {
      const mine = shopItems.filter(item =>
        shopPlacesOf(item).some(place => place.category === shelf.category),
      );
      const subcategories: { name: string; count: number }[] = [];
      for (const item of mine) {
        for (const place of shopPlacesOf(item)) {
          if (place.category !== shelf.category || !place.subcategory) continue;
          const found = subcategories.find(sc => sc.name === place.subcategory);
          if (found) found.count += 1;
          else subcategories.push({ name: place.subcategory, count: 1 });
        }
      }
      return shopCategorySummarySchema.parse({
        category: shelf.category,
        label: shelf.label,
        icon: shelf.icon,
        sort: index + 1,
        department: shelf.department,
        count: mine.length,
        inStock: mine.filter(item => (mockStock.get(item.id) ?? 0) > 0).length,
        subcategories,
      });
    });
    const departments = shopDepartmentRows.map((row, index) =>
      shopDepartmentSummarySchema.parse({
        ...row,
        sort: index + 1,
        count: shopItems.filter(item =>
          item.departments.includes(row.department),
        ).length,
        categories: categories
          .filter(
            shelf => shelf.department === row.department && shelf.count > 0,
          )
          .map(shelf => shelf.category),
      }),
    );
    return { categories, departments };
  },
  async config() {
    await delay();
    return MOCK_SHOP_CONFIG;
  },
  async item(id) {
    await delay();
    const item = shopItems.find(entry => entry.id === id);
    if (!item) throw notFound('That item');
    return withStock(item);
  },
  async reviews(itemId, query = {}) {
    await delay();
    if (!shopItems.some(entry => entry.id === itemId))
      throw notFound('That item');
    const readerId = currentUser?.id ?? null;
    const all = mockReviews
      .filter(r => r.itemId === itemId)
      // A review the reader reported is gone for them (D-140).
      .filter(r => !mockReportedReviews.has(`${readerId}:${r.id}`))
      .sort((a, b) =>
        query.sort === 'top'
          ? b.rating - a.rating || b.createdAt.localeCompare(a.createdAt)
          : b.createdAt.localeCompare(a.createdAt),
      )
      .map(({ userId, ...r }) => ({ ...r, mine: userId === readerId }));
    const histogram = [0, 0, 0, 0, 0];
    for (const r of all) histogram[r.rating - 1] += 1;
    const limit = query.limit ?? 10;
    const offset = query.cursor
      ? Number(query.cursor.replace(/^offset:/, '')) || 0
      : 0;
    const data = all.slice(offset, offset + limit);
    return {
      data,
      nextCursor:
        offset + data.length < all.length
          ? `offset:${offset + data.length}`
          : null,
      summary: { ...ratingOf(itemId), histogram },
      mine: all.find(r => r.mine) ?? null,
      // The mock publishes photos at once, so the strip is every photo.
      photos: all.flatMap(r =>
        r.photos.map(photo => ({ url: photo.url, reviewId: r.id })),
      ),
      photoCount: all.reduce((sum, r) => sum + r.photos.length, 0),
      photoRules: { max: 5, maxKb: 1024, needsApproval: false },
    };
  },
  async writeReview(itemId, input) {
    await delay();
    if (!currentUser)
      throw new ApiError(
        'unauthorized',
        'Your session has expired.',
        401,
        null,
        'UNAUTHORIZED',
      );
    if (!shopItems.some(entry => entry.id === itemId))
      throw notFound('That item');
    if (input.body.trim().length < 10) {
      throw new ApiError(
        'validation',
        'Say a little more — at least ten characters.',
        422,
        { body: 'Say a little more — at least ten characters.' },
      );
    }
    const now = new Date().toISOString();
    const existing = mockReviews.find(
      r => r.itemId === itemId && r.userId === currentUser!.id,
    );
    const bought = mockOrders.some(
      o =>
        o.status !== 'cancelled' &&
        o.status !== 'pending_payment' &&
        o.items.some(l => l.itemId === itemId),
    );
    const review: Review & { userId: string } = {
      id: existing?.id ?? nextId('rev'),
      itemId,
      userId: currentUser.id,
      rating: input.rating,
      title: input.title?.trim() || null,
      body: input.body.trim(),
      authorName: currentUser.name?.trim().split(/\s+/)[0] || 'A VOKVE member',
      verified: bought,
      mine: true,
      photos:
        input.photos === undefined
          ? existing?.photos ?? []
          : input.photos
              .filter(id => mockReviewPhotos[id])
              .map(id => ({
                id,
                url: mockReviewPhotos[id],
                status: 'approved' as const,
              })),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    mockReviews = [review, ...mockReviews.filter(r => r.id !== review.id)];
    return stripUser(review);
  },
  async deleteReview(itemId) {
    await delay();
    const before = mockReviews.length;
    mockReviews = mockReviews.filter(
      r => !(r.itemId === itemId && r.userId === currentUser?.id),
    );
    if (mockReviews.length === before) throw notFound('Your review');
    return { ok: true };
  },
  async reportReview(itemId, reviewId) {
    await delay();
    const review = mockReviews.find(
      r => r.id === reviewId && r.itemId === itemId,
    );
    if (!review) throw notFound('That review');
    if (review.userId === currentUser?.id) {
      const message = 'This is your own review. Edit or delete it instead.';
      throw new ApiError('validation', message, 422, { reason: message });
    }
    mockReportedReviews.add(`${currentUser?.id ?? null}:${reviewId}`);
    return { ok: true };
  },
  /**
   * The same rules the server applies (RULES R21), against the mock's own
   * catalogue: similar by where things are listed and how close the price
   * is, then the shop's best sellers, then the member's picks — no product
   * on two of those three shelves — and what they opened lately.
   */
  async related(itemId) {
    await delay();
    const item = shopItems.find(entry => entry.id === itemId);
    if (!item) throw notFound('That item');
    const limit = 10;
    const places = shopPlacesOf(item);
    const shelves = new Set(places.map(place => place.category));
    const subs = new Set(
      places
        .filter(place => place.subcategory)
        .map(place => `${place.category}/${place.subcategory}`),
    );
    const others = shopItems.filter(entry => entry.id !== itemId);
    const similar = others
      .map(entry => {
        const theirs = shopPlacesOf(entry);
        let score = 0;
        if (theirs.some(p => subs.has(`${p.category}/${p.subcategory}`)))
          score += 6;
        if (theirs.some(p => shelves.has(p.category))) score += 3;
        if (entry.departments.some(d => item.departments.includes(d)))
          score += 1;
        score +=
          2 *
          Math.max(
            0,
            1 - Math.abs(entry.price - item.price) / Math.max(item.price, 1),
          );
        return { entry, score };
      })
      .filter(row => row.score >= 3)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(row => row.entry);
    const taken = new Set([itemId, ...similar.map(entry => entry.id)]);
    const moreForYou = others
      .filter(entry => !taken.has(entry.id))
      .filter(entry => entry.departments.some(d => item.departments.includes(d)))
      .slice(0, limit);
    for (const entry of moreForYou) taken.add(entry.id);
    const picks = (await mockShopApi.suggestions()).data;
    const recommended = picks
      .map(pick => shopItems.find(entry => entry.id === pick.itemId))
      .filter((entry): entry is ShopItem => Boolean(entry))
      .filter(entry => !taken.has(entry.id))
      .slice(0, limit);
    const recentlyViewed = mockViews
      .filter(view => view.itemId !== itemId)
      .map(view => shopItems.find(entry => entry.id === view.itemId))
      .filter((entry): entry is ShopItem => Boolean(entry))
      .slice(0, limit);
    mockViews = [
      { itemId, at: new Date().toISOString() },
      ...mockViews.filter(view => view.itemId !== itemId),
    ].slice(0, 40);
    const banner = ({ departments: _aim, ...row }: (typeof MOCK_BANNERS)[number]) => row;
    return productRelatedSchema.parse({
      sections: MOCK_PRODUCT_SECTIONS,
      bannerSeconds: 4,
      offers: MOCK_BANNERS.filter(row => row.kind === 'offer').map(banner),
      promotions: MOCK_BANNERS.filter(row => row.kind === 'promotion').map(
        banner,
      ),
      similar: similar.map(withStock),
      moreForYou: moreForYou.map(withStock),
      recommended: recommended.map(withStock),
      recentlyViewed: recentlyViewed.map(withStock),
      questionsShown: 3,
      reviewsShown: 2,
      ads: mockAds().filter(ad => ad.item?.id !== itemId),
      adLabel: MOCK_AD_LABEL,
    });
  },
  async tapBanner() {
    await delay();
    return { ok: true };
  },
  /** The server's rules at its defaults (D-130): 4–7 days, the company sells it, the item's own returns. */
  async delivery(itemId, addressId) {
    await delay();
    const item = shopItems.find(entry => entry.id === itemId);
    if (!item) throw notFound('That item');
    const sorted = [...mockAddresses].sort(
      (a, b) => Number(b.isDefault) - Number(a.isDefault),
    );
    const address =
      (addressId ? sorted.find(entry => entry.id === addressId) : undefined) ??
      sorted[0] ??
      null;
    const day = (days: number) =>
      new Date(Date.now() + days * 86_400_000).toISOString();
    const days = item.returnDays ?? 7;
    return productDeliverySchema.parse({
      address,
      window: { from: day(4), to: day(7) },
      zone: null,
      seller: item.seller
        ? { name: item.seller, note: 'Packed and shipped by VOKVE' }
        : null,
      returns: {
        days,
        note:
          days > 0
            ? 'Easy returns within 7 days (as per policy).'
            : 'This item cannot be returned once delivered.',
      },
      warranty: item.warranty,
    });
  },
  async ads(query) {
    await delay();
    return shopAdsSchema.parse({
      ads: query.placement === 'search' && !query.q ? [] : mockAds(),
      label: MOCK_AD_LABEL,
      every: 6,
      seconds: 5,
    });
  },
  async uploadReviewPhoto(itemId, photo) {
    await delay();
    if (!shopItems.some(entry => entry.id === itemId))
      throw notFound('That item');
    const id = nextId('rvp');
    mockReviewPhotos = {
      ...mockReviewPhotos,
      [id]: `data:${photo.contentType};base64,${photo.data}`,
    };
    return { id, url: mockReviewPhotos[id] };
  },
  async questions(itemId, query = {}) {
    await delay();
    if (!shopItems.some(entry => entry.id === itemId))
      throw notFound('That item');
    const readerId = currentUser?.id ?? null;
    const offset = query.cursor
      ? Number(query.cursor.replace(/^offset:/, '')) || 0
      : 0;
    const limit = query.limit ?? 10;
    const answered = mockQuestions
      .filter(row => row.itemId === itemId && row.status === 'answered')
      .sort((a, b) => (b.answeredAt ?? '').localeCompare(a.answeredAt ?? ''));
    const mine =
      offset === 0 && readerId
        ? mockQuestions.filter(
            row =>
              row.itemId === itemId &&
              row.userId === readerId &&
              row.status !== 'answered',
          )
        : [];
    const page = answered.slice(offset, offset + limit);
    return {
      data: [...mine, ...page].map(({ userId, ...row }) => ({
        ...row,
        mine: Boolean(readerId && userId === readerId),
      })),
      nextCursor:
        offset + page.length < answered.length
          ? `offset:${offset + page.length}`
          : null,
      total: answered.length,
    };
  },
  async askQuestion(itemId, question) {
    await delay();
    if (!currentUser)
      throw new ApiError(
        'unauthorized',
        'Your session has expired.',
        401,
        null,
        'UNAUTHORIZED',
      );
    if (!shopItems.some(entry => entry.id === itemId))
      throw notFound('That item');
    const words = question.trim();
    if (words.length < 10) {
      throw new ApiError(
        'validation',
        'Ask in a sentence — at least 10 characters.',
        422,
        { question: 'Ask in a sentence — at least 10 characters.' },
      );
    }
    const row: ShopQuestion & { userId: string } = {
      id: nextId('qst'),
      itemId,
      question: words,
      authorName: currentUser.name?.trim().split(/\s+/)[0] || 'A VOKVE member',
      askedAt: new Date().toISOString(),
      answer: null,
      answeredBy: null,
      answeredAt: null,
      status: 'pending',
      mine: true,
      userId: currentUser.id,
    };
    mockQuestions = [row, ...mockQuestions];
    const shown: ShopQuestion & { userId?: string } = { ...row };
    delete shown.userId;
    return shown;
  },
  async deleteQuestion(itemId, questionId) {
    await delay();
    const before = mockQuestions.length;
    mockQuestions = mockQuestions.filter(
      row =>
        !(
          row.id === questionId &&
          row.itemId === itemId &&
          row.userId === currentUser?.id
        ),
    );
    if (mockQuestions.length === before) throw notFound('Your question');
    return { ok: true };
  },
};

export const mockWishlistApi: WishlistApi = {
  async list() {
    await delay();
    return mockWishlist
      .map(entry => shopItems.find(item => item.id === entry.itemId))
      .filter((item): item is (typeof shopItems)[number] => item !== undefined)
      .map(withStock);
  },
  async ids() {
    await delay();
    return mockWishlist.map(entry => entry.itemId);
  },
  async add(itemId) {
    await delay();
    if (!shopItems.some(entry => entry.id === itemId))
      throw notFound('That item');
    if (!mockWishlist.some(entry => entry.itemId === itemId)) {
      mockWishlist = [
        { itemId, addedAt: new Date().toISOString() },
        ...mockWishlist,
      ];
    }
    return { ok: true };
  },
  async remove(itemId) {
    await delay();
    mockWishlist = mockWishlist.filter(entry => entry.itemId !== itemId);
    return { ok: true };
  },
};

/** The server's line checks: the item, its size and colour, the per-line cap. */
function priceLine(line: PurchaseLine): {
  item: ShopItem;
  quantity: number;
  size: string | null;
  color: string | null;
} {
  const raw = shopItems.find(entry => entry.id === line.itemId);
  if (!raw)
    throw new ApiError(
      'not_found',
      'One of the items is no longer available.',
      404,
      { itemId: line.itemId },
      'ITEM_UNAVAILABLE',
    );
  const item = withStock(raw);
  let size: string | null = null;
  if (item.sizes.length > 0) {
    if (!line.size)
      throw new ApiError(
        'validation',
        `Pick a size for ${item.title}.`,
        422,
        { itemId: item.id, sizes: item.sizes },
        'SIZE_REQUIRED',
      );
    if (!item.sizes.includes(line.size))
      throw new ApiError(
        'validation',
        `${item.title} does not come in ${line.size}.`,
        422,
        { itemId: item.id, sizes: item.sizes },
        'SIZE_INVALID',
      );
    size = line.size;
  }
  let color: string | null = null;
  if (item.colors.length > 0) {
    const names = item.colors.map(c => c.name);
    if (!line.color)
      throw new ApiError(
        'validation',
        `Pick a colour for ${item.title}.`,
        422,
        { itemId: item.id, colors: names },
        'COLOR_REQUIRED',
      );
    if (!names.includes(line.color))
      throw new ApiError(
        'validation',
        `${item.title} does not come in ${line.color}.`,
        422,
        { itemId: item.id, colors: names },
        'COLOR_INVALID',
      );
    color = line.color;
  }
  if (line.quantity > MOCK_SHOP_CONFIG.maxQuantityPerLine) {
    throw new ApiError(
      'validation',
      `You can order up to ${MOCK_SHOP_CONFIG.maxQuantityPerLine} of ${item.title} at a time.`,
      422,
      { itemId: item.id, max: MOCK_SHOP_CONFIG.maxQuantityPerLine },
      'QUANTITY_LIMIT',
    );
  }
  return { item, quantity: line.quantity, size, color };
}

/**
 * The server's quote arithmetic (RULES R11–R13, R16), on the mock's
 * balance: the coupon off the goods, shipping on what is left, then the
 * mode's split — coins between the share floor and cap, all of it in
 * coins line by line, or none.
 */
function quoteFor(
  lines: PurchaseLine[],
  coins: number | 'max',
  couponCode: string | null = null,
): Quote {
  const priced = lines.map(priceLine);
  const cfg = MOCK_SHOP_CONFIG;
  const subtotal = priced.reduce(
    (sum, l) => sum + l.item.price * l.quantity,
    0,
  );
  const mrpTotal = priced.reduce(
    (sum, l) => sum + (l.item.mrp ?? l.item.price) * l.quantity,
    0,
  );
  const coupon =
    cfg.couponsEnabled && couponCode
      ? checkMockCoupon(couponCode.trim().toUpperCase(), subtotal).applied
      : null;
  const couponOff =
    coupon && !coupon.problem ? Math.min(coupon.discount, subtotal) : 0;
  const goods = subtotal - couponOff;
  const shipping =
    priced.length === 0 ||
    (cfg.freeShippingAbovePaise !== null && goods >= cfg.freeShippingAbovePaise)
      ? 0
      : cfg.shippingFeePaise;
  const total = goods + shipping;

  // The coupon reaches each line in proportion to what it costs, so the
  // coins a line then takes are of the price actually paid for it.
  const offPerLine = mockApportion(
    couponOff,
    priced.map(l => l.item.price * l.quantity),
  );
  const perLine = priced.map((l, index) => ({
    mode: mockModeOf(l.item),
    goods: l.item.price * l.quantity - offPerLine[index],
  }));
  const allCoins = perLine.length > 0 && perLine.every(l => l.mode === 'coins');

  let floor: number;
  let cap: number;
  let inCoins: Quote['inCoins'] = null;
  if (allCoins) {
    const goodsCoins = priced.reduce(
      (sum, l) => sum + mockCoinsFor(l.item.price) * l.quantity,
      0,
    );
    const discountCoins = Math.min(
      goodsCoins,
      Math.floor(couponOff / cfg.coinValuePaise),
    );
    const shippingCoins = mockCoinsFor(shipping);
    const totalCoins = goodsCoins - discountCoins + shippingCoins;
    // The list prices in coins, as the server works them out (D-130).
    const mrpCoins = priced.reduce(
      (sum, l) =>
        sum +
        (l.item.mrp !== null && l.item.mrp > l.item.price
          ? Math.round((mockCoinsFor(l.item.price) * l.item.mrp) / l.item.price)
          : mockCoinsFor(l.item.price)) *
          l.quantity,
      0,
    );
    inCoins = {
      mrp: Math.max(mrpCoins, goodsCoins),
      goods: goodsCoins,
      discount: discountCoins,
      shipping: shippingCoins,
      total: totalCoins,
    };
    floor = cap = totalCoins;
  } else {
    cap = Math.min(
      perLine.reduce((sum, l) => sum + mockCoinsCap(l.goods, l.mode), 0),
      Math.ceil(total / cfg.coinValuePaise),
    );
    floor = Math.min(
      perLine.reduce((sum, l) => sum + mockCoinsFloor(l.goods, l.mode), 0),
      cap,
    );
  }
  const balance = Math.floor(currentBalance());
  const coinsMax = Math.max(0, Math.min(cap, balance));
  const coinsShort = Math.max(0, floor - balance);
  const coinsApplied =
    coinsShort > 0
      ? floor
      : coins === 'max'
      ? coinsMax
      : Math.max(floor, Math.min(Math.floor(coins), coinsMax));
  const coinsValue = coinsApplied * cfg.coinValuePaise;

  // What each line is actually paid with, at these coins (RULES R11).
  const lineCoinsUsed = allCoins
    ? (() => {
        const goodsCoins = priced.map(
          l => mockCoinsFor(l.item.price) * l.quantity,
        );
        const off = mockApportion(inCoins!.discount, goodsCoins);
        return goodsCoins.map((amount, index) => amount - off[index]);
      })()
    : mockSpreadCoins(
        coinsApplied,
        perLine.map(l => mockCoinsFloor(l.goods, l.mode)),
        perLine.map(l => mockCoinsCap(l.goods, l.mode)),
      );
  const lineCoinsValue = lineCoinsUsed.map(used => used * cfg.coinValuePaise);
  const lineMoney = allCoins
    ? priced.map(() => 0)
    : mockSettleMoney(
        perLine.map(l => l.goods),
        lineCoinsValue,
      );

  return {
    currency: cfg.currency,
    paymentMode:
      perLine.length === 0
        ? cfg.paymentMode
        : allCoins
        ? 'coins'
        : perLine.every(l => l.mode === 'money')
        ? 'money'
        : 'mixed',
    lines: priced.map((l, index) => ({
      itemId: l.item.id,
      title: l.item.title,
      emoji: l.item.emoji,
      image: l.item.images[0] ?? null,
      quantity: l.quantity,
      size: l.size,
      color: l.color,
      price: l.item.price,
      mrp: l.item.mrp,
      lineTotal: l.item.price * l.quantity,
      coinPrice: mockCoinsFor(l.item.price),
      lineCoins: mockCoinsFor(l.item.price) * l.quantity,
      coinsUsed: lineCoinsUsed[index],
      coinsValue: lineCoinsValue[index],
      moneyPaid: lineMoney[index],
      paymentMode: mockModeOf(l.item),
      inStock: (mockStock.get(l.item.id) ?? 0) >= l.quantity,
    })),
    mrpTotal,
    discount: mrpTotal - subtotal,
    subtotal,
    coupon: coupon ? { ...coupon, discount: couponOff } : null,
    shipping,
    total,
    coinValuePaise: cfg.coinValuePaise,
    coinsMax,
    coinsMin: floor,
    coinsShort,
    coinsApplied,
    coinsValue,
    paymentMethods: mockMethodsForOrder({ coinsMin: floor, coinsMax, total }),
    payable: Math.max(0, total - coinsValue),
    inCoins,
  };
}

function cartView(): Cart {
  mockCart = mockCart.filter(line =>
    shopItems.some(item => item.id === line.itemId),
  );
  return {
    lines: mockCart.map(line => ({
      item: withStock(shopItems.find(item => item.id === line.itemId)!),
      quantity: line.quantity,
      size: line.size,
      color: line.color,
      addedAt: line.addedAt,
    })),
    count: mockCart.reduce((sum, line) => sum + line.quantity, 0),
    quote: quoteFor(
      mockCart.map(l => ({
        itemId: l.itemId,
        quantity: l.quantity,
        size: l.size,
        color: l.color,
      })),
      'max',
      mockCartCoupon,
    ),
  };
}

export const mockCartApi: CartApi = {
  async get() {
    await delay();
    return cartView();
  },
  async setLine(line) {
    await delay();
    const size = line.size ?? null;
    const color = line.color ?? null;
    if (line.quantity > 0) {
      const priced = priceLine({
        itemId: line.itemId,
        quantity: line.quantity,
        size,
        color,
      });
      const index = mockCart.findIndex(
        l =>
          l.itemId === priced.item.id &&
          l.size === priced.size &&
          l.color === priced.color,
      );
      if (index >= 0)
        mockCart[index] = { ...mockCart[index], quantity: priced.quantity };
      else
        mockCart = [
          ...mockCart,
          {
            itemId: priced.item.id,
            quantity: priced.quantity,
            size: priced.size,
            color: priced.color,
            addedAt: new Date().toISOString(),
          },
        ];
    } else {
      mockCart = mockCart.filter(
        l =>
          !(l.itemId === line.itemId && l.size === size && l.color === color),
      );
    }
    return cartView();
  },
  async removeLine(itemId, size, color) {
    return mockCartApi.setLine({
      itemId,
      quantity: 0,
      size: size ?? null,
      color: color ?? null,
    });
  },
  async applyCoupon(code) {
    await delay();
    if (!MOCK_SHOP_CONFIG.couponsEnabled) {
      throw new ApiError(
        'validation',
        'Coupons are not available right now.',
        422,
        null,
        'COUPONS_DISABLED',
      );
    }
    const normalised = code.trim().toUpperCase();
    const cart = cartView();
    if (cart.lines.length === 0) {
      throw new ApiError(
        'validation',
        'Add something to your cart before applying a coupon.',
        422,
        null,
        'CART_EMPTY',
      );
    }
    const check = checkMockCoupon(normalised, cart.quote.subtotal);
    if (check.errorCode) {
      throw new ApiError(
        'validation',
        check.applied.problem ?? "That code isn't valid.",
        422,
        { code: normalised },
        check.errorCode,
      );
    }
    mockCartCoupon = normalised;
    return cartView();
  },
  async removeCoupon() {
    await delay();
    mockCartCoupon = null;
    return cartView();
  },
  async clear() {
    await delay();
    mockCart = [];
    mockCartCoupon = null;
    return cartView();
  },
};

export const mockCheckoutApi: CheckoutApi = {
  async quote(lines, coins, couponCode) {
    await delay();
    return quoteFor(lines, coins, couponCode ?? null);
  },
  async place(payload) {
    await delay();
    if (!currentUser)
      throw new ApiError(
        'unauthorized',
        'Your session has expired.',
        401,
        null,
        'UNAUTHORIZED',
      );
    const address = mockAddresses.find(entry => entry.id === payload.addressId);
    if (!address) {
      throw new ApiError(
        'validation',
        'Add a delivery address to place an order.',
        422,
        { addressId: payload.addressId },
        'ADDRESS_REQUIRED',
      );
    }
    const lines = payload.fromCart
      ? mockCart.map(l => ({
          itemId: l.itemId,
          quantity: l.quantity,
          size: l.size,
          color: l.color,
        }))
      : payload.lines ?? [];
    if (lines.length === 0)
      throw new ApiError(
        'validation',
        'There is nothing to order yet.',
        422,
        null,
        'CART_EMPTY',
      );
    // Settled first, so a refusal leaves the stock and the wallet alone.
    const delivery = settleDelivery(payload.delivery);
    const couponCode = payload.couponCode
      ? payload.couponCode.trim().toUpperCase()
      : null;
    if (couponCode) {
      const subtotal = lines
        .map(priceLine)
        .reduce((sum, l) => sum + l.item.price * l.quantity, 0);
      const check = checkMockCoupon(couponCode, subtotal);
      if (check.errorCode) {
        throw new ApiError(
          'validation',
          check.applied.problem ?? "That code isn't valid.",
          422,
          { code: couponCode },
          check.errorCode,
        );
      }
    }
    const q = quoteFor(lines, payload.coins, couponCode);
    if (q.coinsShort > 0) {
      throw new ApiError(
        'validation',
        `You have ${Math.floor(currentBalance())} coins; this order needs ${
          q.coinsMin
        }.`,
        422,
        { required: q.coinsMin, balance: Math.floor(currentBalance()) },
        'INSUFFICIENT_COINS',
      );
    }
    if (payload.coins > q.coinsMax) {
      throw new ApiError(
        'validation',
        `Up to ${q.coinsMax} coins can go towards this order.`,
        422,
        { coinsMax: q.coinsMax, requested: payload.coins },
        'COINS_OVER_LIMIT',
      );
    }
    if (payload.coins < q.coinsMin) {
      throw new ApiError(
        'validation',
        q.paymentMode === 'coins'
          ? `This order takes ${q.coinsMin} coins.`
          : `At least ${q.coinsMin} coins must go towards this order.`,
        422,
        { coinsMin: q.coinsMin, requested: payload.coins },
        'COINS_UNDER_MINIMUM',
      );
    }
    const soldOut = q.lines.find(l => !l.inStock);
    if (soldOut)
      throw new ApiError(
        'unknown',
        `${soldOut.title} is sold out.`,
        409,
        { itemId: soldOut.itemId },
        'OUT_OF_STOCK',
      );
    const paymentMethod = mockResolveMethod(payload.paymentMethod, q);
    // Spending coins asks for no code (D-66): the app confirms the
    // deduction with the member before it sends anything. A token sent
    // anyway is spent, so the mock's single-use rule still holds.
    if (payload.stepUpToken) mockStepUps.delete(payload.stepUpToken);

    for (const line of q.lines)
      mockStock.set(
        line.itemId,
        (mockStock.get(line.itemId) ?? 0) - line.quantity,
      );
    mockBalance = currentBalance() - q.coinsApplied;
    if (q.coupon) {
      mockCouponUses.set(
        q.coupon.code,
        (mockCouponUses.get(q.coupon.code) ?? 0) + 1,
      );
    }
    if (payload.fromCart) {
      mockCart = [];
      mockCartCoupon = null;
    }
    const now = new Date();
    const pending = q.payable > 0;
    const orderId = nextId('ord');
    const day = [
      String(now.getFullYear() % 100).padStart(2, '0'),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('');
    const order: Order = {
      id: orderId,
      number: `VKV${day}${String(mockOrders.length + 1001).padStart(4, '0')}`,
      status: pending ? 'pending_payment' : 'placed',
      items: q.lines.map(l => ({
        itemId: l.itemId,
        title: l.title,
        emoji: l.emoji,
        image: l.image,
        coinPrice: l.coinPrice,
        quantity: l.quantity,
        size: l.size,
        color: l.color,
        price: l.price,
        mrp: l.mrp,
        coinsUsed: l.coinsUsed,
        coinsValue: l.coinsValue,
        moneyPaid: l.moneyPaid,
      })),
      currency: q.currency,
      subtotal: q.subtotal,
      discount: q.discount,
      shipping: q.shipping,
      coupon: q.coupon
        ? {
            code: q.coupon.code,
            title: q.coupon.title,
            discount: q.coupon.discount,
          }
        : null,
      total: q.total,
      inCoins: q.inCoins,
      coinsUsed: q.coinsApplied,
      coinsValue: q.coinsValue,
      payable: q.payable,
      payment: {
        provider: pending ? 'mock' : null,
        method: paymentMethod,
        status: pending ? 'pending' : 'not_required',
        amount: q.payable,
        currency: q.currency,
        providerOrderId: pending ? `mockord_${orderId}` : null,
        paidAt: null,
        expiresAt: pending
          ? new Date(now.getTime() + MOCK_PAYMENT_WINDOW_MS).toISOString()
          : null,
      },
      address: snapshotOf(address),
      delivery,
      // The server's window at its defaults: four to seven days out.
      estimatedDelivery: {
        from: new Date(now.getTime() + 4 * 86_400_000).toISOString(),
        to: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
      },
      // The mock, like a server outside production, can reach both.
      trackingChannels: delivery.whatsappUpdates
        ? ['email', 'whatsapp']
        : ['email'],
      placedAt: now.toISOString(),
      updatedAt: now.toISOString(),
      trackingRef: null,
      trackingUrl: null,
      timeline: [],
      headline: '',
      returns: null,
      addressChangeable: true,
      cancellable: true,
    };
    mockOrders = [markReached(order, now.toISOString()), ...mockOrders];
    const result: CheckoutResult = {
      order: mockOrders[0],
      balance: mockBalance,
      payment: pending
        ? {
            provider: 'mock',
            method: paymentMethod,
            orderId,
            providerOrderId: `mockord_${orderId}`,
            amount: q.payable,
            currency: q.currency,
            keyId: null,
            expiresAt: order.payment.expiresAt!,
          }
        : null,
    };
    return result;
  },
  async pay(orderId, proof) {
    await delay();
    const order = mockOrders.find(entry => entry.id === orderId);
    if (!order) throw notFound('That order');
    if (order.payment.status === 'paid')
      return { order, balance: currentBalance() };
    if (order.status !== 'pending_payment') {
      throw new ApiError(
        'unknown',
        `This order is ${order.status.replace(
          '_',
          ' ',
        )} and has no payment to take.`,
        409,
        { status: order.status },
        'ORDER_NOT_PENDING',
      );
    }
    if (!proof.providerPaymentId)
      throw new ApiError(
        'validation',
        'That payment could not be verified.',
        422,
        null,
        'PAYMENT_INVALID',
      );
    const now = new Date().toISOString();
    const paid = markReached(
      {
        ...order,
        status: 'placed',
        updatedAt: now,
        payment: { ...order.payment, status: 'paid', paidAt: now },
      },
      now,
    );
    mockOrders = mockOrders.map(entry => (entry.id === orderId ? paid : entry));
    return { order: paid, balance: currentBalance() };
  },
};

export const mockOrderApi: OrderApi = {
  async list(cursor, filter = 'all') {
    await delay();
    const statuses = MOCK_FILTER_STATUSES[filter];
    const tab = statuses
      ? mockOrders.filter(order => statuses.includes(order.status))
      : mockOrders;
    const after = cursor ? tab.findIndex(o => o.id === cursor) : -1;
    const data = tab.slice(after + 1, after + 1 + 20);
    const last = data[data.length - 1];
    const hasMore = last !== undefined && tab.indexOf(last) < tab.length - 1;
    return { data, nextCursor: hasMore ? last.id : null };
  },
  async get(id) {
    await delay();
    const order = mockOrders.find(entry => entry.id === id);
    if (!order) throw notFound('That order');
    return order;
  },
  async count() {
    await delay();
    return mockOrders.filter(o => o.status !== 'pending_payment').length;
  },
  async cancel(id) {
    await delay();
    const order = mockOrders.find(entry => entry.id === id);
    if (!order) throw notFound('That order');
    if (order.status === 'cancelled')
      return { order, balance: currentBalance() };
    if (!order.cancellable) {
      throw new ApiError(
        'unknown',
        `An order that is ${order.status} can no longer be cancelled.`,
        409,
        { status: order.status },
        'ORDER_NOT_CANCELLABLE',
      );
    }
    for (const line of order.items) {
      mockStock.set(
        line.itemId,
        (mockStock.get(line.itemId) ?? 0) + line.quantity,
      );
    }
    mockBalance = currentBalance() + order.coinsUsed;
    if (order.coupon) {
      mockCouponUses.set(
        order.coupon.code,
        Math.max(0, (mockCouponUses.get(order.coupon.code) ?? 0) - 1),
      );
    }
    const now = new Date().toISOString();
    const cancelled = markReached(
      {
        ...order,
        status: 'cancelled',
        cancellable: false,
        addressChangeable: false,
        updatedAt: now,
        payment:
          order.payment.status === 'paid'
            ? { ...order.payment, status: 'refunded' }
            : order.payment,
      },
      now,
    );
    mockOrders = mockOrders.map(entry => (entry.id === id ? cancelled : entry));
    return { order: cancelled, balance: mockBalance };
  },
  async changeAddress(id, addressId) {
    await delay();
    const order = mockOrders.find(entry => entry.id === id);
    if (!order) throw notFound('That order');
    if (!order.addressChangeable) {
      throw new ApiError(
        'unknown',
        `An order that is ${order.status.replace(
          '_',
          ' ',
        )} is already on its way — contact support to change where it goes.`,
        409,
        { status: order.status },
        'ORDER_ADDRESS_LOCKED',
      );
    }
    const address = mockAddresses.find(entry => entry.id === addressId);
    if (!address) throw notFound('That address');
    const moved = withJourney({ ...order, address: snapshotOf(address) });
    mockOrders = mockOrders.map(entry => (entry.id === id ? moved : entry));
    return moved;
  },
  async reorder(id) {
    await delay();
    const order = mockOrders.find(entry => entry.id === id);
    if (!order) throw notFound('That order');
    const skipped: { title: string; reason: string }[] = [];
    let added = 0;
    for (const line of order.items) {
      const item = shopItems.find(entry => entry.id === line.itemId);
      if (!item) {
        skipped.push({
          title: line.title,
          reason: 'One of the items is no longer available.',
        });
        continue;
      }
      const index = mockCart.findIndex(
        entry =>
          entry.itemId === line.itemId &&
          entry.size === line.size &&
          (entry.color ?? null) === line.color,
      );
      if (index >= 0) mockCart[index].quantity = line.quantity;
      else
        mockCart.push({
          itemId: line.itemId,
          quantity: line.quantity,
          size: line.size,
          color: line.color,
          addedAt: new Date().toISOString(),
        });
      added += 1;
    }
    return { cart: await mockCartApi.get(), added, skipped };
  },
};

export const mockAddressApi: AddressApi = {
  async list() {
    await delay();
    return [...mockAddresses].sort(
      (a, b) => Number(b.isDefault) - Number(a.isDefault),
    );
  },
  async create(input) {
    await delay();
    const isDefault = mockAddresses.length === 0 || input.isDefault;
    if (isDefault)
      mockAddresses = mockAddresses.map(a => ({ ...a, isDefault: false }));
    const created: Address = { ...input, id: nextId('adr'), isDefault };
    mockAddresses = [created, ...mockAddresses];
    return created;
  },
  async update(id, patch) {
    await delay();
    const existing = mockAddresses.find(a => a.id === id);
    if (!existing)
      throw new ApiError('not_found', 'That address could not be found.', 404);
    const isDefault = existing.isDefault || (patch.isDefault ?? false);
    if (patch.isDefault)
      mockAddresses = mockAddresses.map(a => ({ ...a, isDefault: false }));
    const updated: Address = { ...existing, ...patch, isDefault };
    mockAddresses = mockAddresses.map(a => (a.id === id ? updated : a));
    return updated;
  },
  async setDefault(id) {
    return mockAddressApi.update(id, { isDefault: true });
  },
  async remove(id) {
    await delay();
    const removed = mockAddresses.find(a => a.id === id);
    if (!removed)
      throw new ApiError('not_found', 'That address could not be found.', 404);
    mockAddresses = mockAddresses.filter(a => a.id !== id);
    if (removed.isDefault && mockAddresses[0]) {
      mockAddresses = mockAddresses.map((a, index) => ({
        ...a,
        isDefault: index === 0,
      }));
    }
    return { ok: true };
  },
  async deliveryPreferences() {
    await delay();
    return { ...mockDelivery };
  },
  async setDeliveryPreferences(patch) {
    await delay();
    mockDelivery = settleDelivery(patch);
    return { ...mockDelivery };
  },
};

// ─── Referrals ─────────────────────────────────────────────────────────────

/** The code this mock user has applied, if any — the invitee's side. */
let mockApplied: ReferralProgram['applied'] = null;

/** A code a friend could plausibly have — anything but the user's own. */
const MOCK_FRIEND_CODES = new Set(['ASHA2K7', 'RAVI9XB']);

function mockProgram(): ReferralProgram {
  const rewarded = seedReferrals.filter(r => r.status === 'rewarded');
  return {
    code: referralCode,
    shareUrl: `https://vokve.com/r/${referralCode}`,
    shareMessage: `Join me on VOKVE — walk, train and earn coins for real rewards. Use my code ${referralCode} when you sign up and you get ${REFERRAL_REWARD_COINS} coins after your first workout: https://vokve.com/r/${referralCode}`,
    rewards: {
      inviter: REFERRAL_REWARD_COINS,
      invitee: REFERRAL_REWARD_COINS,
      qualifier: "your friend's first workout",
      monthlyInviterCap: 10,
    },
    stats: {
      successful: rewarded.length,
      pending: seedReferrals.length - rewarded.length,
      coinsEarned: rewarded.reduce((sum, r) => sum + r.rewardCoins, 0),
      rewardedThisMonth: Math.min(rewarded.length, 3),
    },
    referrals: seedReferrals.slice(0, 20),
    applied: mockApplied,
    canApply: mockApplied === null,
    applyBy:
      mockApplied === null
        ? new Date(Date.now() + 5 * 86_400_000).toISOString()
        : null,
  };
}

export const mockReferralApi: ReferralApi = {
  async me() {
    await delay();
    return mockProgram();
  },
  async list(cursor) {
    await delay();
    const after = cursor ? seedReferrals.findIndex(r => r.id === cursor) : -1;
    const data = seedReferrals.slice(after + 1, after + 1 + 20);
    const last = data[data.length - 1];
    const hasMore =
      last !== undefined &&
      seedReferrals.indexOf(last) < seedReferrals.length - 1;
    return { data, nextCursor: hasMore ? last.id : null };
  },
  async apply(rawCode) {
    await delay();
    const code = rawCode.toUpperCase().replace(/[\s-]/g, '');
    if (mockApplied) {
      throw new ApiError(
        'unknown',
        'You have already joined on a code.',
        409,
        { code: mockApplied.code },
        'REFERRAL_ALREADY_APPLIED',
      );
    }
    if (code === referralCode) {
      throw new ApiError(
        'validation',
        'That is your own code — share it with a friend instead.',
        422,
        null,
        'REFERRAL_SELF',
      );
    }
    if (!MOCK_FRIEND_CODES.has(code)) {
      throw new ApiError(
        'not_found',
        'That code does not match anyone. Check it and try again.',
        404,
        { code },
        'REFERRAL_CODE_INVALID',
      );
    }
    mockApplied = {
      code,
      inviterName: code === 'ASHA2K7' ? 'Asha' : 'Ravi',
      status: 'pending',
      rewardCoins: REFERRAL_REWARD_COINS,
      appliedAt: new Date().toISOString(),
    };
    return mockProgram();
  },
};

// ─── Account, support and about ────────────────────────────────────────────

/** The password the mock account is signed up with; anything else is refused. */
export const MOCK_CURRENT_PASSWORD = 'walk1000steps';
/** How long the mock holds a scheduled deletion, matching the server's default. */
const MOCK_DELETION_GRACE_DAYS = 14;

let mockPrivacy: PrivacySettings = {
  analytics: true,
  personalisedOffers: true,
  shareNameWithReferrer: true,
};
let mockDeletion: {
  scheduledAt: string | null;
  purgeAt: string | null;
  reason: string | null;
} = {
  scheduledAt: null,
  purgeAt: null,
  reason: null,
};
let mockTickets: SupportTicket[] = [];
let mockSessions: AccountSession[] = [
  {
    id: 'dev-current',
    platform: 'android',
    model: 'Pixel 8',
    brand: 'Google',
    osVersion: '14',
    appVersion: config.appVersion,
    firstSeenAt: daysAgoIso(40),
    lastSeenAt: new Date().toISOString(),
    isCurrent: true,
  },
  {
    id: 'dev-old',
    platform: 'ios',
    model: 'iPhone 13',
    brand: 'Apple',
    osVersion: '17.4',
    appVersion: '1.0.0',
    firstSeenAt: daysAgoIso(120),
    lastSeenAt: daysAgoIso(9),
    isCurrent: false,
  },
];

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

/**
 * The same shape the server computes, on the mock's own figures: the level
 * from the seeded ledger, the badges from the seeded streak and the synced
 * steps. It
 * is deliberately a *calculation* rather than a fixture — a screen that
 * only ever sees one hand-written profile never exercises its own maths.
 */
function mockProfile(): ProfileSummary {
  const lifetimeCoins = seedCoinTransactions
    .filter(t => t.amount > 0)
    .reduce((sum, t) => sum + t.amount, 0);
  const level = Math.max(1, Math.floor(Math.sqrt(lifetimeCoins / 100)));
  const levelStart = level * level * 100;
  const nextAt = (level + 1) * (level + 1) * 100;
  const titles = [
    'Athlo Rookie',
    'Athlo Runner',
    'Athlo Strider',
    'Athlo Warrior',
    'Athlo Champion',
    'Athlo Legend',
  ];
  // Only what this phone has synced: the mock has no history before that.
  const totalSteps = [...mockActivityDays.values()].reduce(
    (sum, day) => sum + day.steps,
    0,
  );
  const streak = 12;
  const workouts = 34;
  const badge = (
    id: string,
    label: string,
    description: string,
    icon: ProfileBadge['icon'],
    value: number,
    goal: number,
  ): ProfileBadge => ({
    id,
    label,
    description,
    icon,
    unlocked: value >= goal,
    // The server cannot date a milestone either: it is judged against a
    // running total, which carries no history.
    unlockedAt: null,
    progress: Math.min(1, value / goal),
    value: Math.min(value, goal),
    goal,
  });

  return {
    level,
    tierTitle: titles[Math.min(Math.floor(level / 5), titles.length - 1)],
    xp: lifetimeCoins,
    xpIntoLevel: Math.max(0, lifetimeCoins - levelStart),
    xpForNextLevel: nextAt - levelStart,
    levelProgress: Math.max(
      0,
      Math.min(1, (lifetimeCoins - levelStart) / (nextAt - levelStart)),
    ),
    memberSince: daysAgoIso(260),
    rank: 412,
    totalMembers: 18_940,
    stats: {
      coins: currentBalance(),
      lifetimeCoins,
      currentStreak: streak,
      longestStreak: 21,
      totalSteps,
      activeDays: 96,
      totalWorkouts: workouts,
      totalWorkoutMinutes: workouts * 48,
      orders: mockOrders.filter(o => o.status !== 'pending_payment').length,
      referrals: seedReferrals.filter(r => r.status === 'rewarded').length,
    },
    badges: [
      badge('streak-7', 'Week One', 'A seven-day streak', 'flame', 21, 7),
      badge(
        'streak-30',
        'Month Strong',
        'A thirty-day streak',
        'flame',
        21,
        30,
      ),
      badge(
        'steps-100k',
        'Hundred K',
        '100,000 steps walked',
        'footprints',
        totalSteps,
        100_000,
      ),
      badge(
        'workouts-25',
        'Regular',
        '25 workouts finished',
        'dumbbell',
        workouts,
        25,
      ),
      badge(
        'coins-5000',
        'Earner',
        '5,000 coins earned',
        'coins',
        lifetimeCoins,
        5_000,
      ),
      badge(
        'orders-1',
        'First Order',
        'Something bought with coins',
        'package',
        mockOrders.length,
        1,
      ),
      badge(
        'referrals-3',
        'Recruiter',
        'Three friends brought along',
        'users',
        seedReferrals.length,
        3,
      ),
    ],
    completeness: currentUser?.avatarUrl ? 100 : 90,
    gaps: currentUser?.avatarUrl
      ? []
      : [{ field: 'avatarUrl', label: 'Add a profile photo', weight: 10 }],
    trustTier: 'normal',
  };
}

/**
 * A pending challenge for a contact the member is moving to. The code goes
 * to the *new* address, as the server sends it, so the OTP screen's copy
 * names where to look.
 */
function contactChallenge(
  next: string,
  channel: 'sms' | 'email',
  purpose: 'change_email' | 'change_phone',
): VerificationChallenge {
  if (!currentUser)
    throw new ApiError(
      'unauthorized',
      'Your session has expired.',
      401,
      null,
      'UNAUTHORIZED',
    );
  const id = nextId('ver');
  const pending: PendingSignUp = {
    payload: {
      email: channel === 'email' ? next : currentUser.email,
      phone: channel === 'sms' ? next : currentUser.phone ?? '',
      password: '',
      dateOfBirth: currentUser.dateOfBirth ?? '',
      gender: currentUser.gender ?? 'other',
    },
    channel,
    purpose,
    expiresAt: Date.now() + OTP_LIFETIME_SECONDS * 1000,
    resendAt: Date.now() + RESEND_COOLDOWN_SECONDS * 1000,
  };
  pendingSignUps.set(id, pending);
  return makeChallenge(id, pending);
}

const MOCK_FAQS: SupportFaq[] = [
  {
    id: 'faq-coins-earn',
    category: 'coins',
    question: 'How do I earn coins?',
    answer:
      'Walking, finishing a workout, keeping a streak and inviting friends all pay coins. There is a daily ceiling across everything.',
  },
  {
    id: 'faq-coins-expiry',
    category: 'coins',
    question: 'Do my coins expire?',
    answer:
      'Coins expire after 90 days without a step sync. Every time your phone sends its steps the window starts again; earning coins another way, and spending them, do not.',
  },
  {
    id: 'faq-orders-pay',
    category: 'payments',
    question: 'How much can I pay with coins?',
    answer:
      'Coins cover up to 30% of the items in an order, at ₹0.25 a coin. The checkout shows the split before you pay.',
  },
  {
    id: 'faq-orders-track',
    category: 'orders',
    question: 'Where is my order?',
    answer:
      'My Orders shows every order and where it is. Once it ships you get a tracking reference there.',
  },
  {
    id: 'faq-tracking-steps',
    category: 'tracking',
    question: 'My steps are not being counted',
    answer:
      'Check that VOKVE still has permission to read your health data and that battery optimisation is not stopping it in the background.',
  },
  {
    id: 'faq-account-delete',
    category: 'account',
    question: 'How do I delete my account?',
    answer:
      'Account → Privacy → Delete account. Deletion is scheduled 14 days ahead so you can change your mind.',
  },
  {
    id: 'faq-privacy-health',
    category: 'privacy',
    question: 'Who can see my health data?',
    answer:
      'Only you. The leaderboard shows a rank and a first name, never the readings behind it, and health data is never sold.',
  },
];

/** The help centre's rows, as the server's ⚙ orders them (RULES P12). */
const MOCK_TOPICS: readonly Omit<SupportTopic, 'count'>[] = [
  {
    id: 'faq',
    title: 'Frequently Asked Questions',
    subtitle: 'Find quick answers to common questions',
    kind: 'faq',
    category: null,
    icon: 'question',
    tint: 'destructive',
  },
  {
    id: 'contact',
    title: 'Contact Us',
    subtitle: 'Get in touch with our support team',
    kind: 'contact',
    category: null,
    icon: 'mail',
    tint: 'primary',
  },
  {
    id: 'report',
    title: 'Report an Issue',
    subtitle: 'Facing a problem? Let us know',
    kind: 'report',
    category: null,
    icon: 'alert',
    tint: 'success',
  },
  {
    id: 'orders',
    title: 'Orders & Shipping',
    subtitle: 'Track orders, returns and replacements',
    kind: 'faq',
    category: 'orders',
    icon: 'package',
    tint: 'brandAccent',
  },
  {
    id: 'coins',
    title: 'Coins & Rewards',
    subtitle: 'Learn about earning, redemption and expiry',
    kind: 'faq',
    category: 'coins',
    icon: 'coins',
    tint: 'gold',
  },
  {
    id: 'account',
    title: 'Account & Login',
    subtitle: 'Manage your account, login issues',
    kind: 'faq',
    category: 'account',
    icon: 'user',
    tint: 'destructive',
  },
  {
    id: 'privacy',
    title: 'Privacy & Security',
    subtitle: 'Your data and account safety',
    kind: 'faq',
    category: 'privacy',
    icon: 'shield',
    tint: 'purple',
  },
  {
    id: 'guide',
    title: 'App Guide',
    subtitle: 'How to use VOKVE (step by step)',
    kind: 'guide',
    category: null,
    icon: 'guide',
    tint: 'success',
  },
];

/** The guide the mock serves — the same chapters the seed writes. */
const MOCK_GUIDE: AppGuide = {
  title: 'App Guide',
  subtitle: 'How to use VOKVE, step by step',
  sections: [
    {
      id: 'guide-start',
      title: 'Getting started',
      summary: 'Set the app up once and it keeps count for you.',
      icon: 'guide',
      tint: 'primary',
      steps: [
        {
          title: 'Create your account',
          body: 'Sign up with your phone and email; both are verified with a code.',
        },
        {
          title: 'Allow step tracking',
          body: 'VOKVE reads steps from your phone’s health service. Without it the app works, but cannot pay you for walking.',
        },
        {
          title: 'Set your daily goal',
          body: 'Pick something you will actually hit — you can change it any day.',
        },
      ],
    },
    {
      id: 'guide-earn',
      title: 'Earning coins',
      summary: 'Every coin comes from something you did.',
      icon: 'coins',
      tint: 'gold',
      steps: [
        {
          title: 'Walk',
          body: 'Steps pay a little for every 100 you walk, up to a daily ceiling.',
        },
        {
          title: 'Keep a streak',
          body: 'Consecutive days at your goal pay a bonus at each milestone.',
        },
        {
          title: 'Finish a challenge',
          body: 'Challenges pay a fixed reward, and some pay a badge.',
        },
      ],
    },
    {
      id: 'guide-spend',
      title: 'Spending coins',
      summary: 'Coins come off the bill at the till.',
      icon: 'package',
      tint: 'brandAccent',
      steps: [
        {
          title: 'Find something in the shop',
          body: 'Every product shows what it costs and how much of that coins can cover.',
        },
        {
          title: 'Choose how to pay',
          body: 'Coins only, or coins for part of the bill and card or UPI for the rest.',
        },
        {
          title: 'Confirm',
          body: 'A coins-only order asks you to confirm the deduction; one with money opens the payment sheet.',
        },
      ],
    },
  ],
};

/** The mock member signed up with a password; no provider starts connected. */
const mockLinked: Record<SignInProvider, boolean> = {
  google: false,
  apple: false,
  facebook: false,
};

function mockConfirmWith(): DeletionConfirmation {
  return mockLinked.apple ? 'apple' : 'password';
}

function mockSignInMethods(): SignInMethods {
  const ways =
    1 +
    Number(mockLinked.google) +
    Number(mockLinked.apple) +
    Number(mockLinked.facebook);
  return {
    password: true,
    confirmChangesWith: 'password',
    providers: (['google', 'apple', 'facebook'] as const).map(provider => ({
      provider,
      linked: mockLinked[provider],
      canDisconnect: mockLinked[provider] && ways > 1,
    })),
  };
}

export const mockAccountApi: AccountApi = {
  async profile() {
    await delay();
    if (!currentUser)
      throw new ApiError(
        'unauthorized',
        'Your session has expired.',
        401,
        null,
        'UNAUTHORIZED',
      );
    return mockProfile();
  },
  async privacy() {
    await delay();
    return mockPrivacy;
  },
  async updatePrivacy(patch) {
    await delay();
    mockPrivacy = { ...mockPrivacy, ...patch };
    return mockPrivacy;
  },
  async changePassword({ currentPassword, newPassword }) {
    await delay();
    if (currentPassword !== MOCK_CURRENT_PASSWORD) {
      throw new ApiError(
        'validation',
        'That is not your current password.',
        422,
        { currentPassword: 'That is not your current password.' },
        'PASSWORD_INCORRECT',
      );
    }
    if (newPassword === currentPassword) {
      throw new ApiError(
        'validation',
        'Choose a password you have not used here before.',
        422,
        { newPassword: 'Choose a different password.' },
        'PASSWORD_UNCHANGED',
      );
    }
    const others = mockSessions.filter(s => !s.isCurrent).length;
    mockSessions = mockSessions.filter(s => s.isCurrent);
    return { ok: true, signedOutSessions: others };
  },
  async changeEmail({ email, password }) {
    await delay();
    if (password !== MOCK_CURRENT_PASSWORD) {
      throw new ApiError(
        'validation',
        'That is not your password.',
        422,
        { password: 'That is not your password.' },
        'PASSWORD_INCORRECT',
      );
    }
    if (email.includes(MOCK_RULES.takenMarker)) {
      throw new ApiError('validation', 'Check the highlighted fields.', 422, {
        email: 'That is already registered.',
      });
    }
    return contactChallenge(email, 'email', 'change_email');
  },
  async changePhone({ phone, password }) {
    await delay();
    if (password !== MOCK_CURRENT_PASSWORD) {
      throw new ApiError(
        'validation',
        'That is not your password.',
        422,
        { password: 'That is not your password.' },
        'PASSWORD_INCORRECT',
      );
    }
    if (phone.includes(MOCK_RULES.takenMarker)) {
      throw new ApiError('validation', 'Check the highlighted fields.', 422, {
        phone: 'That is already registered.',
      });
    }
    return contactChallenge(phone, 'sms', 'change_phone');
  },
  /**
   * The server's rules for a number (RULES O14), on the mock member: a
   * number carrying the taken marker is someone else's, and replacing the
   * number on file asks for the password.
   */
  async checkPhone({ phone, password }) {
    await delay();
    if (phone.includes(MOCK_RULES.takenMarker)) {
      throw new ApiError('validation', 'Check the highlighted fields.', 422, {
        phone: 'That number is already registered to another account.',
      });
    }
    const onFile = currentUser?.phone ?? null;
    if (onFile && onFile !== phone && password !== MOCK_CURRENT_PASSWORD) {
      throw new ApiError('validation', 'Check the highlighted fields.', 422, {
        password: password
          ? 'That is not your password.'
          : 'Enter your password to change your number.',
      });
    }
    return { ok: true as const };
  },
  /**
   * The mock cannot read a Firebase token, so it takes the number from the
   * last check — what matters here is the shape: the account comes back
   * with the number on it, verified.
   */
  async verifyPhone({ idToken }) {
    await delay();
    if (!idToken) {
      throw new ApiError(
        'unauthorized',
        'That number could not be confirmed. Please send a new code.',
        401,
      );
    }
    currentUser = currentUser ?? makeUser();
    currentUser = {
      ...currentUser,
      phone: currentUser.phone ?? '+919876543210',
      phoneVerifiedAt: new Date().toISOString(),
    };
    return currentUser;
  },
  async signInMethods() {
    await delay();
    return mockSignInMethods();
  },
  async connectGoogle(idToken) {
    await delay();
    if (!idToken)
      throw new ApiError(
        'unauthorized',
        'That Google sign-in could not be verified.',
        401,
      );
    mockLinked.google = true;
    return mockSignInMethods();
  },
  async connectApple({ idToken, nonce }) {
    await delay();
    if (!idToken || !nonce)
      throw new ApiError(
        'unauthorized',
        'That Apple sign-in could not be verified.',
        401,
      );
    mockLinked.apple = true;
    return mockSignInMethods();
  },
  async connectFacebook(proof) {
    await delay();
    if (
      !('accessToken' in proof ? proof.accessToken : proof.authenticationToken)
    )
      throw new ApiError(
        'unauthorized',
        'That Facebook sign-in could not be verified.',
        401,
      );
    mockLinked.facebook = true;
    return mockSignInMethods();
  },
  async connectIdentity(linkToken) {
    await delay();
    if (!linkToken) {
      throw new ApiError(
        'unknown',
        'That sign-in has expired. Connect it again from Account → Security.',
        410,
        null,
        'IDENTITY_LINK_EXPIRED',
      );
    }
    mockLinked.apple = true;
    return mockSignInMethods();
  },
  /** The server's one rule, on the mock member: never the last way in. */
  async disconnect(provider, apple) {
    await delay();
    if (provider === 'apple' && mockLinked.apple && !apple) {
      throw new ApiError(
        'validation',
        'Confirm with Apple to disconnect it.',
        422,
        { confirmWith: 'apple' },
        'CONFIRMATION_REQUIRED',
      );
    }
    const methods = mockSignInMethods();
    if (
      !methods.providers.find(p => p.provider === provider)?.canDisconnect &&
      mockLinked[provider]
    ) {
      throw new ApiError(
        'unknown',
        'That is the only way into this account. Set a password first — sign out and use Forgot password — so you can still sign in.',
        409,
        null,
        'LAST_SIGN_IN_METHOD',
      );
    }
    mockLinked[provider] = false;
    return mockSignInMethods();
  },
  async sessions() {
    await delay();
    return mockSessions;
  },
  async revokeOtherSessions() {
    await delay();
    const others = mockSessions.filter(s => !s.isCurrent).length;
    mockSessions = mockSessions.filter(s => s.isCurrent);
    return { signedOut: others };
  },
  async exportData() {
    await delay();
    return {
      exportedAt: new Date().toISOString(),
      format: 'vokve.account.v1',
      profile: currentUser,
      privacy: mockPrivacy,
      coinTransactions: seedCoinTransactions,
      orders: mockOrders,
      addresses: mockAddresses,
      notifications: mockFeed,
      supportTickets: mockTickets,
    };
  },
  async deletion() {
    await delay();
    return {
      ...mockDeletion,
      graceDays: MOCK_DELETION_GRACE_DAYS,
      confirmWith: mockConfirmWith(),
    };
  },
  /** The server's proof rule (RULES O16): Apple wherever it is connected. */
  async scheduleDeletion({ password, apple, reason }) {
    await delay();
    if (mockConfirmWith() === 'apple') {
      if (!apple?.idToken || !apple.authorizationCode) {
        throw new ApiError(
          'validation',
          'Confirm with Apple — it is how this account signs in.',
          422,
          { confirmWith: 'apple' },
          'CONFIRMATION_REQUIRED',
        );
      }
    } else if (password !== MOCK_CURRENT_PASSWORD) {
      throw new ApiError(
        'validation',
        'That is not your password.',
        422,
        { password: 'That is not your password.' },
        'PASSWORD_INCORRECT',
      );
    }
    const now = new Date();
    mockDeletion = {
      scheduledAt: now.toISOString(),
      purgeAt: new Date(
        now.getTime() + MOCK_DELETION_GRACE_DAYS * 86_400_000,
      ).toISOString(),
      reason: reason ?? null,
    };
    return {
      ...mockDeletion,
      graceDays: MOCK_DELETION_GRACE_DAYS,
      confirmWith: mockConfirmWith(),
    };
  },
  async cancelDeletion() {
    await delay();
    mockDeletion = { scheduledAt: null, purgeAt: null, reason: null };
    return {
      ...mockDeletion,
      graceDays: MOCK_DELETION_GRACE_DAYS,
      confirmWith: mockConfirmWith(),
    };
  },
  async blocks() {
    await delay();
    return mockBlocks.map(row => row.member);
  },
  async block({ kind, id }) {
    await delay();
    // The mock has no accounts behind its reviews and questions, so what was
    // shown stands in for who wrote it.
    const key = `${kind}:${id}`;
    const known = mockBlocks.find(row => row.key === key);
    if (known) return known.member;
    const member: BlockedMember = {
      id: `blk_${Date.now().toString(36)}`,
      name: 'VOKVE member',
      avatarUrl: null,
      blockedAt: new Date().toISOString(),
    };
    mockBlocks = [{ key, member }, ...mockBlocks];
    return member;
  },
  async unblock(blockId) {
    await delay();
    mockBlocks = mockBlocks.filter(row => row.member.id !== blockId);
    return { ok: true };
  },
  async reportMember() {
    await delay();
    return { ok: true };
  },
};

/** Who the mock reader has blocked (D-144), with what they were blocked from. */
let mockBlocks: { key: string; member: BlockedMember }[] = [];

export const mockSupportApi: SupportApi = {
  async home() {
    await delay();
    // A row whose shelf is empty is not offered — the same rule the server
    // reads by, so the mock cannot show a door onto nothing.
    const topics = MOCK_TOPICS.flatMap(topic => {
      const count =
        topic.kind === 'faq'
          ? topic.category
            ? MOCK_FAQS.filter(faq => faq.category === topic.category).length
            : MOCK_FAQS.length
          : null;
      return count === 0 ? [] : [{ ...topic, count }];
    });
    const open = mockTickets.find(
      ticket => ticket.status === 'open' || ticket.status === 'in_progress',
    );
    return {
      topics,
      chat: {
        title: 'Chat with our Support Team',
        subtitle: 'Still need help?',
        responseTime: 'We usually reply within 24 hours.',
        openTicketId: open?.id ?? null,
      },
      channels: [
        {
          kind: 'email',
          label: 'Email us',
          value: 'support@vokve.com',
          url: 'mailto:support@vokve.com',
          note: 'We usually reply within 24 hours.',
        },
        {
          kind: 'phone',
          label: 'Call us',
          value: '+918000000000',
          url: 'tel:+918000000000',
          note: 'Mon–Sat, 9 am – 7 pm IST',
        },
      ],
      hours: 'Mon–Sat, 9 am – 7 pm IST',
    };
  },
  async guide() {
    await delay();
    return MOCK_GUIDE;
  },
  async faqs(query = {}) {
    await delay();
    const words = (query.q ?? '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    return MOCK_FAQS.filter(
      faq => !query.category || faq.category === query.category,
    ).filter(faq =>
      words.every(word =>
        `${faq.question} ${faq.answer}`.toLowerCase().includes(word),
      ),
    );
  },
  async tickets() {
    await delay();
    return mockTickets;
  },
  async ticket(id) {
    await delay();
    const found = mockTickets.find(t => t.id === id);
    if (!found)
      throw new ApiError('not_found', 'That ticket could not be found.', 404);
    return found;
  },
  async createTicket({ subject, category, message }) {
    await delay();
    const now = new Date().toISOString();
    const ticket: SupportTicket = {
      id: nextId('tkt'),
      reference: `VK-${nextId('r').slice(-4).toUpperCase()}`,
      subject,
      category,
      status: 'open',
      messages: [
        { id: nextId('msg'), from: 'user', body: message, createdAt: now },
      ],
      createdAt: now,
      updatedAt: now,
    };
    mockTickets = [ticket, ...mockTickets];
    return ticket;
  },
  async reply(id, message) {
    await delay();
    const found = mockTickets.find(t => t.id === id);
    if (!found)
      throw new ApiError('not_found', 'That ticket could not be found.', 404);
    if (found.status === 'closed') {
      throw new ApiError(
        'unknown',
        'This ticket is closed. Open a new one and we will pick it up there.',
        409,
        null,
        'TICKET_CLOSED',
      );
    }
    const replied: SupportTicket = {
      ...found,
      status: found.status === 'resolved' ? 'open' : found.status,
      messages: [
        ...found.messages,
        {
          id: nextId('msg'),
          from: 'user',
          body: message,
          createdAt: new Date().toISOString(),
        },
      ],
      updatedAt: new Date().toISOString(),
    };
    mockTickets = mockTickets.map(t => (t.id === id ? replied : t));
    return replied;
  },
};

export const mockAppApi: AppApi = {
  /**
   * The everyday icon and nothing festive: a mock session should never
   * change the launcher icon behind the developer's back. Point
   * `config.apiBaseUrl` at a real server and set one from the panel to see
   * a switch.
   */
  async icon() {
    await delay();
    return { base: 'classic', festive: null };
  },

  /**
   * Never in maintenance: the mock has no panel to switch it on from. Point
   * `config.apiBaseUrl` at a real server and switch it on from the panel's
   * Maintenance page to see the screen, or the strip as a tester.
   */
  async status() {
    await delay();
    return {
      maintenance: {
        active: false,
        bypass: false,
        title: "We'll be right back",
        message: 'VOKVE is getting some upkeep and will be back shortly.',
        endsAt: null,
      },
    };
  },

  /**
   * Silence, like a build that is current. The mock has no releases behind
   * it, and an app that nagged about an update nobody published would make
   * every mock session start with a popup. `MOCK_RULES` says how to see the
   * other two: point `config.apiBaseUrl` at the real server.
   */
  async update() {
    await delay();
    return {
      status: 'none' as const,
      installed: { version: config.appVersion, build: '1' },
      latest: {
        version: config.appVersion,
        build: '1',
        releasedAt: daysAgoIso(3),
        notes: null,
      },
      minVersion: '1.0.0',
      storeUrl:
        'https://play.google.com/store/apps/details?id=com.vokve.fitness',
      title: 'A new VOKVE is out',
      message: `Version ${config.appVersion} is ready.`,
      actionLabel: 'Update now',
      laterLabel: 'Later',
      dismissible: true,
      remindAfterHours: null,
      reason: null,
    };
  },

  async about() {
    await delay();
    return {
      name: 'VOKVE',
      company: 'VOKVE Fitness',
      version: config.appVersion,
      build: '1',
      latestVersion: config.appVersion,
      minVersion: '1.0.0',
      updateRequired: false,
      updateAvailable: false,
      storeUrl:
        'https://play.google.com/store/apps/details?id=com.vokve.fitness',
      releaseNotes: [
        {
          version: config.appVersion,
          releasedAt: daysAgoIso(3),
          notes: 'Shop, cart and checkout with coins.',
        },
        {
          version: '1.0.0',
          releasedAt: daysAgoIso(60),
          notes: 'First release.',
        },
      ],
      links: {
        privacy: 'https://vokve.com/privacy',
        terms: 'https://vokve.com/terms',
        licenses: 'https://vokve.com/licenses',
        photoCredits: 'https://vokve.com/photo-credits',
        website: 'https://vokve.com',
      },
      supportEmail: 'support@vokve.com',
    };
  },
};

/**
 * The sink with nothing behind it: a mock build has no server to file a
 * trail with, and swallowing the batch is exactly what the real one does
 * for a member who has turned analytics off (RULES P7). The events are
 * logged instead, which is what anyone running against mocks wants to see.
 */
export const mockTelemetryApi: TelemetryApi = {
  async ackPush(ack) {
    await delay();
    logger.debug(
      'push',
      `Acked ${ack.type ?? 'a notification'} (${ack.state})`,
    );
    // Nothing to measure against: the mock backend never sent it.
    return { deliveryMs: null };
  },
  async sendEvents(events) {
    await delay();
    for (const event of events) {
      logger.debug('analytics', `${event.name}`, event.props);
    }
    return { accepted: events.length };
  },
  async reportErrors(errors) {
    await delay();
    // Loud on purpose: in a mock build the console is the operator.
    for (const error of errors) {
      logger.warn('errors', `${error.kind}: ${error.message}`, {
        scope: error.scope,
        screen: error.screen,
        fatal: error.fatal,
      });
    }
    return { accepted: errors.length };
  },
  async reportDeviceHealth(report) {
    await delay();
    logger.debug('deviceHealth', 'Reported', report.tracking);
    return { ...report, deviceId: 'dev_mock', at: new Date().toISOString() };
  },
  async reportPermissions(permissions) {
    await delay();
    const now = new Date().toISOString();
    return {
      deviceId: 'dev_mock',
      permissions: permissions.map(p => ({ ...p, since: now, checkedAt: now })),
      updatedAt: now,
    };
  },
  async permissions() {
    await delay();
    return { deviceId: 'dev_mock', permissions: [], updatedAt: null };
  },
};
