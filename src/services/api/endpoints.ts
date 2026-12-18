import { z } from 'zod';
import {
  accountDeletionSchema,
  blockedMemberSchema,
  signInMethodsSchema,
  achievementDetailSchema,
  achievementSchema,
  accountSessionSchema,
  activityConfigSchema,
  activityRangeSchema,
  addressSchema,
  deliveryPreferencesSchema,
  appAboutSchema,
  appIconSchema,
  appStatusSchema,
  appNotificationSchema,
  attestationChallengeSchema,
  authResponseSchema,
  cartSchema,
  challengeDetailSchema,
  challengeSchema,
  checkoutResultSchema,
  coinTransactionSchema,
  contentTipSchema,
  referralCardsSchema,
  campaignBannersSchema,
  appHomeLayoutSchema,
  launchPopupsSchema,
  notificationCountsSchema,
  notificationPreferencesSchema,
  nutritionDaySchema,
  nutritionDayTotalSchema,
  nutritionProfileSchema,
  orderSchema,
  privacySettingsSchema,
  profileSummarySchema,
  quoteSchema,
  referralProgramSchema,
  reorderResultSchema,
  referralSchema,
  productDeliverySchema,
  productRelatedSchema,
  shopAdsSchema,
  reviewPageSchema,
  reviewSchema,
  shopQuestionPageSchema,
  shopQuestionSchema,
  shopCategorySummarySchema,
  shopDepartmentSummarySchema,
  shopConfigSchema,
  shopItemSchema,
  appGuideSchema,
  supportFaqSchema,
  supportHomeSchema,
  supportTicketSchema,
  dailyActivitySchema,
  deviceAttestationResultSchema,
  dietPlanDaySchema,
  dietPlanDaySummarySchema,
  dietPlanDetailSchema,
  dietPlanSummarySchema,
  foodLibraryPageSchema,
  foodItemSchema,
  deviceRegistrationSchema,
  earnRuleSchema,
  healthScoreSchema,
  hydrationDaySchema,
  hydrationHistorySchema,
  hydrationReminderPlanSchema,
  hydrationStatsSchema,
  ingestNonceSchema,
  leaderboardBoardSchema,
  leaderboardHistorySchema,
  leaderboardRulesSchema,
  pageSchema,
  stepGoalSchema,
  stepIngestResultSchema,
  reminderSoundSchema,
  stepSourcesReportSchema,
  streakDayDetailSchema,
  streakDayEventsPageSchema,
  streakHistoryPageSchema,
  streakRestoreResultSchema,
  streakSummarySchema,
  verificationChallengeSchema,
  appUpdateSchema,
  appErrorIntakeSchema,
  deviceHealthSnapshotSchema,
  foodSuggestionsSchema,
  pushAckResultSchema,
  shopSuggestionsSchema,
  eventIntakeSchema,
  permissionSnapshotSchema,
  userSchema,
  userSettingsSchema,
  vitalReadingSchema,
  vitalsLatestSchema,
  walletSchema,
  workoutSchema,
  workoutTemplateSchema,
  type AuthResponse,
  type DailyActivity,
  type VerificationChallenge,
  type User,
  type Workout,
  type WorkoutTemplate,
} from '../../types/models';
import type { CompleteProfilePayload, SignUpPayload } from '../../types/forms';
import { config } from '../../constants/config';
import { logger } from '../../utils/logger';
import { request } from './client';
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
  DeviceApi,
  HydrationApi,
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
  SignOutHow,
} from './contracts';
type MockApis = typeof import('./mockApi');

/**
 * The mock backend, in a development build only.
 *
 * A `require` behind `__DEV__` rather than an `import`, and that is the
 * whole point: Metro bundles every module a file imports whether or not it
 * is ever called, so an import shipped six thousand lines of fake API and
 * its seed data — about 130 KB — in a release build that can never reach
 * them (`shouldUseMockApi` is false there). `__DEV__` is the literal
 * `false` in a release bundle, the branch is folded away before Metro
 * collects dependencies, and neither file is in it.
 *
 * Required here, as the module loads, and not inside `pick`: a `require`
 * that first runs from a late promise can land after a test's environment
 * has been torn down, which Jest treats as a crash of the whole worker.
 */
const mockApis: MockApis | null = __DEV__ ? require('./mockApi') : null;

/**
 * Whether this call is served from `mockApi` instead of the network.
 *
 * `__DEV__` is the actual guard, exactly as it is for `bypassAuthInDev`: it
 * compiles to `false` in a release build, so a config flag left switched on
 * cannot ship an app that signs people in against fake data.
 *
 * Evaluated per call rather than once at module scope, so the choice stays
 * assertable in a test instead of being frozen at import time.
 */
export function shouldUseMockApi(): boolean {
  return __DEV__ && config.useMockApi;
}

/**
 * One function per endpoint, each returning parsed and validated data.
 * Screens and stores call these; nothing else should touch `apiClient`.
 */
const realAuthApi: AuthApi = {
  google: (idToken, ifNew) =>
    request(authResponseSchema, client =>
      client.post('/auth/google', ifNew ? { idToken, ifNew } : { idToken }),
    ),
  apple: payload =>
    request(authResponseSchema, client => client.post('/auth/apple', payload)),
  facebook: (proof, ifNew) =>
    request(authResponseSchema, client =>
      client.post('/auth/facebook', ifNew ? { ...proof, ifNew } : proof),
    ),
  createFromIdentity: linkToken =>
    request(authResponseSchema, client =>
      client.post('/auth/identity/create', { linkToken }),
    ),
  signIn: (email: string, password: string): Promise<AuthResponse> =>
    request(authResponseSchema, client =>
      client.post('/auth/sign-in', { email, password }),
    ),

  // Takes the whole payload rather than positional arguments: sign-up collects
  // six fields, and six positional strings is a call nobody can read or safely
  // reorder.
  //
  // Returns a verification challenge, not a session. The account is not usable
  // until the number is proven, so issuing tokens here would hand a working
  // login to anyone who typed a number they do not own.
  signUp: (payload: SignUpPayload): Promise<VerificationChallenge> =>
    request(verificationChallengeSchema, client =>
      client.post('/auth/sign-up', payload),
    ),

  verifyOtp: (verificationId: string, code: string): Promise<AuthResponse> =>
    request(authResponseSchema, client =>
      client.post('/auth/verify-otp', { verificationId, code }),
    ),

  // Returns a fresh challenge rather than nothing: the new code has its own
  // lifetime and its own resend cooldown, and the screen's two clocks are only
  // honest if the server is the one setting them.
  resendOtp: (verificationId: string): Promise<VerificationChallenge> =>
    request(verificationChallengeSchema, client =>
      client.post('/auth/resend-otp', { verificationId }),
    ),

  sendEmailOtp: (): Promise<VerificationChallenge> =>
    request(verificationChallengeSchema, client =>
      client.post('/auth/email/send-otp'),
    ),

  stepUp: (): Promise<VerificationChallenge> =>
    request(verificationChallengeSchema, client =>
      client.post('/auth/step-up'),
    ),

  forgotPassword: (identifier: string): Promise<VerificationChallenge> =>
    request(verificationChallengeSchema, client =>
      client.post('/auth/forgot-password', { identifier }),
    ),

  resetPassword: (verificationId, code, password): Promise<{ ok: boolean }> =>
    request(z.object({ ok: z.boolean() }), client =>
      client.post('/auth/reset-password', { verificationId, code, password }),
    ),

  signOut: (how?: SignOutHow): Promise<{ ok: boolean }> =>
    request(z.object({ ok: z.boolean() }), client =>
      client.post('/auth/sign-out', how ?? {}),
    ),
};

const okSchema = z.object({ ok: z.boolean() });
/** What a review photo upload hands back (D-130): the id the review names, and where it is served. */
const uploadedPhotoSchema = z.object({ id: z.string(), url: z.string() });

const realDeviceApi: DeviceApi = {
  register: (profile, refreshToken) =>
    request(deviceRegistrationSchema, client =>
      client.post('/devices/register', profile, {
        // Lets the server bind the session that just started to this device.
        headers: refreshToken ? { 'X-Vokve-Refresh-Token': refreshToken } : {},
      }),
    ),
  setPushToken: (deviceId, pushToken) =>
    request(okSchema, client =>
      client.patch(`/devices/${encodeURIComponent(deviceId)}`, { pushToken }),
    ),
  setLocalReminders: (deviceId, scheduled) =>
    request(okSchema, client =>
      client.patch(`/devices/${encodeURIComponent(deviceId)}`, {
        localReminders: scheduled,
      }),
    ),
  setAppIcon: (deviceId, icon) =>
    request(okSchema, client =>
      client.patch(`/devices/${encodeURIComponent(deviceId)}`, {
        appIcon: icon,
      }),
    ),
  attestationChallenge: deviceId =>
    request(attestationChallengeSchema, client =>
      client.post(
        `/devices/${encodeURIComponent(deviceId)}/attestation/challenge`,
      ),
    ),
  submitAttestation: (deviceId, attestation) =>
    request(deviceAttestationResultSchema, client =>
      client.post(
        `/devices/${encodeURIComponent(deviceId)}/attestation`,
        attestation,
      ),
    ),
};

/**
 * The trail and the permission snapshot (PRD ADV2, RULES P14). Both are
 * fire-and-forget as far as the screens are concerned: nothing the member
 * sees depends on either landing, which is why the only caller is
 * `services/analytics`.
 */
const realTelemetryApi: TelemetryApi = {
  sendEvents: events =>
    request(eventIntakeSchema, client => client.post('/events', { events })),
  reportErrors: errors =>
    request(appErrorIntakeSchema, client =>
      client.post('/me/errors', { errors }),
    ),
  reportDeviceHealth: report =>
    request(deviceHealthSnapshotSchema, client =>
      client.put('/me/device-health', report),
    ),
  reportPermissions: permissions =>
    request(permissionSnapshotSchema, client =>
      client.put('/me/permissions', { permissions }),
    ),
  permissions: () =>
    request(permissionSnapshotSchema, client => client.get('/me/permissions')),
  ackPush: ack =>
    request(pushAckResultSchema, client => client.post('/me/push-ack', ack)),
};

const realWalletApi: WalletApi = {
  get: () => request(walletSchema, client => client.get('/wallet')),
  // axios drops undefined params, so an unset filter sends no `source=`.
  transactions: (query = {}) =>
    request(pageSchema(coinTransactionSchema), client =>
      client.get('/wallet/transactions', {
        params: {
          cursor: query.cursor,
          limit: query.limit,
          source: query.source,
        },
      }),
    ),
  earnRules: () =>
    request(pageSchema(earnRuleSchema), client =>
      client.get('/wallet/earn-rules'),
    ).then(page => page.data),
};

const realUserApi: UserApi = {
  me: (): Promise<User> => request(userSchema, client => client.get('/me')),

  updateProfile: (patch: Partial<User>): Promise<User> =>
    request(userSchema, client => client.patch('/me', patch)),

  completeProfile: (payload: CompleteProfilePayload): Promise<User> =>
    request(userSchema, client => client.post('/me/complete-profile', payload)),
  uploadAvatar: input =>
    request(userSchema, client => client.post('/me/avatar', input)),
  removeAvatar: () =>
    request(userSchema, client => client.delete('/me/avatar')),
  reportSessionEnds: reports =>
    request(z.object({ accepted: z.number() }), client =>
      client.post('/me/session-ends', { reports }),
    ),
};

const realSettingsApi: SettingsApi = {
  get: () => request(userSettingsSchema, client => client.get('/me/settings')),
  update: patch =>
    request(userSettingsSchema, client => client.put('/me/settings', patch)),
};

const realWorkoutApi: WorkoutApi = {
  templates: (): Promise<WorkoutTemplate[]> =>
    request(z.array(workoutTemplateSchema), client =>
      client.get('/workout-templates'),
    ),

  history: cursor =>
    request(pageSchema(workoutSchema), client =>
      client.get('/workouts', { params: { cursor } }),
    ),

  save: (workout: Workout): Promise<Workout> =>
    request(workoutSchema, client => client.post('/workouts', workout)),
};

const realActivityApi: ActivityApi = {
  weekly: (): Promise<DailyActivity[]> =>
    request(z.array(dailyActivitySchema), client =>
      client.get('/activity/weekly'),
    ),
  today: (): Promise<DailyActivity> =>
    request(dailyActivitySchema, client => client.get('/activity/today')),
  day: date =>
    request(dailyActivitySchema, client =>
      client.get('/activity/day', { params: { date } }),
    ),
  range: query =>
    request(activityRangeSchema, client =>
      client.get('/activity/range', { params: query }),
    ),
  config: () =>
    request(activityConfigSchema, client => client.get('/activity/config')),
  goal: () => request(stepGoalSchema, client => client.get('/activity/goal')),
  sources: date =>
    request(stepSourcesReportSchema, client =>
      client.get('/activity/sources', { params: { date } }),
    ),
  ingestNonce: () =>
    request(ingestNonceSchema, client => client.post('/activity/ingest/nonce')),
  // The key is one per attempt, not the snapshot's hash: a snapshot sent
  // again with the integrity token the server asked for is a new attempt,
  // and must not be answered with the stored refusal of the first one. The
  // server dedupes the snapshot itself on its hash.
  ingest: (payload, { idempotencyKey }) =>
    request(stepIngestResultSchema, client =>
      client.post('/activity/ingest', payload, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
};

const orderResultSchema = z.object({
  order: orderSchema,
  balance: z.number().nonnegative(),
});

const cataloguePageSchema = pageSchema(shopItemSchema).extend({
  total: z.number().int().nonnegative(),
});

/** The shelves, with the departments beside them; a server from before D-127 sends none. */
const shopTreeSchema = pageSchema(shopCategorySummarySchema).extend({
  departments: z.array(shopDepartmentSummarySchema).default([]),
});

/** Booleans travel as the words the server's query parser reads; an unset one is left out. */
const flag = (value: boolean | undefined) => (value ? 'true' : undefined);

const realShopApi: ShopApi = {
  suggestions: () =>
    request(shopSuggestionsSchema, client => client.get('/shop/suggestions')),
  items: (query = {}) =>
    request(cataloguePageSchema, client =>
      client.get('/shop/items', {
        params: {
          department: query.department,
          category: query.category,
          subcategory: query.subcategory,
          deals: flag(query.deals),
          featured: flag(query.featured),
          inStock: flag(query.inStock),
          q: query.q || undefined,
          sort: query.sort,
          minPrice: query.minPrice,
          maxPrice: query.maxPrice,
          minRating: query.minRating,
          cursor: query.cursor,
          limit: query.limit,
        },
      }),
    ),
  item: id =>
    request(shopItemSchema, client =>
      client.get(`/shop/items/${encodeURIComponent(id)}`),
    ),
  categories: () =>
    request(shopTreeSchema, client => client.get('/shop/categories')).then(
      page => ({ categories: page.data, departments: page.departments }),
    ),
  config: () => request(shopConfigSchema, client => client.get('/shop/config')),
  reviews: (itemId, query = {}) =>
    request(reviewPageSchema, client =>
      client.get(`/shop/items/${encodeURIComponent(itemId)}/reviews`, {
        params: { sort: query.sort, cursor: query.cursor, limit: query.limit },
      }),
    ),
  writeReview: (itemId, input) =>
    request(reviewSchema, client =>
      client.put(`/shop/items/${encodeURIComponent(itemId)}/reviews/me`, input),
    ),
  deleteReview: itemId =>
    request(okSchema, client =>
      client.delete(`/shop/items/${encodeURIComponent(itemId)}/reviews/me`),
    ),
  reportReview: (itemId, reviewId, input) =>
    request(okSchema, client =>
      client.post(
        `/shop/items/${encodeURIComponent(
          itemId,
        )}/reviews/${encodeURIComponent(reviewId)}/report`,
        input,
      ),
    ),
  related: itemId =>
    request(productRelatedSchema, client =>
      client.get(`/shop/items/${encodeURIComponent(itemId)}/related`),
    ),
  tapBanner: bannerId =>
    request(okSchema, client =>
      client.post(`/shop/banners/${encodeURIComponent(bannerId)}/tap`),
    ),
  delivery: (itemId, addressId) =>
    request(productDeliverySchema, client =>
      client.get(`/shop/items/${encodeURIComponent(itemId)}/delivery`, {
        params: { addressId: addressId || undefined },
      }),
    ),
  ads: query =>
    request(shopAdsSchema, client =>
      client.get('/shop/ads', {
        params: {
          placement: query.placement,
          department: query.department,
          category: query.category,
          q: query.q || undefined,
        },
      }),
    ),
  uploadReviewPhoto: (itemId, photo) =>
    request(uploadedPhotoSchema, client =>
      client.post(
        `/shop/items/${encodeURIComponent(itemId)}/reviews/photos`,
        photo,
      ),
    ),
  questions: (itemId, query = {}) =>
    request(shopQuestionPageSchema, client =>
      client.get(`/shop/items/${encodeURIComponent(itemId)}/questions`, {
        params: { cursor: query.cursor, limit: query.limit },
      }),
    ),
  askQuestion: (itemId, question) =>
    request(shopQuestionSchema, client =>
      client.post(`/shop/items/${encodeURIComponent(itemId)}/questions`, {
        question,
      }),
    ),
  deleteQuestion: (itemId, questionId) =>
    request(okSchema, client =>
      client.delete(
        `/shop/items/${encodeURIComponent(itemId)}/questions/${encodeURIComponent(questionId)}`,
      ),
    ),
};

const realWishlistApi: WishlistApi = {
  list: () =>
    request(pageSchema(shopItemSchema), client => client.get('/wishlist')).then(
      page => page.data,
    ),
  ids: () =>
    request(pageSchema(z.string()), client => client.get('/wishlist/ids')).then(
      page => page.data,
    ),
  add: itemId =>
    request(okSchema, client =>
      client.put(`/wishlist/${encodeURIComponent(itemId)}`),
    ),
  remove: itemId =>
    request(okSchema, client =>
      client.delete(`/wishlist/${encodeURIComponent(itemId)}`),
    ),
};

const realCartApi: CartApi = {
  get: () => request(cartSchema, client => client.get('/cart')),
  setLine: line =>
    request(cartSchema, client =>
      client.put('/cart/lines', {
        itemId: line.itemId,
        quantity: line.quantity,
        size: line.size ?? null,
        color: line.color ?? null,
      }),
    ),
  removeLine: (itemId, size, color) =>
    request(cartSchema, client =>
      client.delete(`/cart/lines/${encodeURIComponent(itemId)}`, {
        params: { size: size ?? undefined, color: color ?? undefined },
      }),
    ),
  applyCoupon: code =>
    request(cartSchema, client => client.put('/cart/coupon', { code })),
  removeCoupon: () =>
    request(cartSchema, client => client.delete('/cart/coupon')),
  clear: () => request(cartSchema, client => client.delete('/cart')),
};

const realCheckoutApi: CheckoutApi = {
  quote: (lines, coins, couponCode) =>
    request(quoteSchema, client =>
      client.post('/checkout/quote', {
        lines,
        coins,
        couponCode: couponCode ?? undefined,
      }),
    ),
  place: (payload, { idempotencyKey }) =>
    request(checkoutResultSchema, client =>
      client.post('/checkout', payload, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
  pay: (orderId, proof, { idempotencyKey }) =>
    request(orderResultSchema, client =>
      client.post(`/orders/${encodeURIComponent(orderId)}/pay`, proof, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
};

const realOrderApi: OrderApi = {
  list: (cursor, filter) =>
    request(pageSchema(orderSchema), client =>
      client.get('/orders', { params: { cursor, status: filter } }),
    ),
  get: id =>
    request(orderSchema, client =>
      client.get(`/orders/${encodeURIComponent(id)}`),
    ),
  count: () =>
    request(z.object({ count: z.number().int().nonnegative() }), client =>
      client.get('/orders/count'),
    ).then(result => result.count),
  cancel: (id, { idempotencyKey }) =>
    request(orderResultSchema, client =>
      client.post(`/orders/${encodeURIComponent(id)}/cancel`, undefined, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
  changeAddress: (id, addressId) =>
    request(orderSchema, client =>
      client.post(`/orders/${encodeURIComponent(id)}/address`, { addressId }),
    ),
  reorder: (id, { idempotencyKey }) =>
    request(reorderResultSchema, client =>
      client.post(`/orders/${encodeURIComponent(id)}/reorder`, undefined, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
};

/**
 * The step-up token a code returned, for the one call it was asked for
 * (RULES O22). A header, so the provider proof in the body stays exactly
 * what the server checks.
 */
const stepUpHeader = (stepUpToken?: string) =>
  stepUpToken ? { headers: { 'X-Vokve-Step-Up': stepUpToken } } : {};

const realAccountApi: AccountApi = {
  profile: () =>
    request(profileSummarySchema, client => client.get('/me/profile')),
  privacy: () =>
    request(privacySettingsSchema, client => client.get('/me/privacy')),
  updatePrivacy: patch =>
    request(privacySettingsSchema, client => client.put('/me/privacy', patch)),
  changePassword: input =>
    request(
      z.object({
        ok: z.boolean(),
        signedOutSessions: z.number().int().nonnegative(),
      }),
      client => client.put('/me/password', input),
    ),
  changeEmail: input =>
    request(verificationChallengeSchema, client =>
      client.post('/me/email', input),
    ),
  changePhone: input =>
    request(verificationChallengeSchema, client =>
      client.post('/me/phone', input),
    ),
  checkPhone: input =>
    request(z.object({ ok: z.literal(true) }), client =>
      client.post('/me/phone/check', input),
    ),
  signInMethods: () =>
    request(signInMethodsSchema, client => client.get('/me/sign-in-methods')),
  connectGoogle: (idToken, stepUpToken) =>
    request(signInMethodsSchema, client =>
      client.post(
        '/me/sign-in-methods/google',
        { idToken },
        stepUpHeader(stepUpToken),
      ),
    ),
  connectApple: (payload, stepUpToken) =>
    request(signInMethodsSchema, client =>
      client.post(
        '/me/sign-in-methods/apple',
        payload,
        stepUpHeader(stepUpToken),
      ),
    ),
  connectFacebook: (proof, stepUpToken) =>
    request(signInMethodsSchema, client =>
      client.post(
        '/me/sign-in-methods/facebook',
        proof,
        stepUpHeader(stepUpToken),
      ),
    ),
  connectIdentity: linkToken =>
    request(signInMethodsSchema, client =>
      client.post('/me/sign-in-methods/link', { linkToken }),
    ),
  disconnect: (provider, apple, stepUpToken) =>
    request(signInMethodsSchema, client =>
      client.delete(`/me/sign-in-methods/${provider}`, {
        ...(apple ? { data: { apple } } : {}),
        ...stepUpHeader(stepUpToken),
      }),
    ),
  verifyPhone: input =>
    request(userSchema, client => client.post('/me/phone/verify', input)),
  sessions: () =>
    request(pageSchema(accountSessionSchema), client =>
      client.get('/me/sessions'),
    ).then(page => page.data),
  revokeOtherSessions: () =>
    request(z.object({ signedOut: z.number().int().nonnegative() }), client =>
      client.post('/me/sessions/revoke-others'),
    ),
  // The export is the member's own data, whatever shape it has grown into:
  // validating it against a schema here would mean a new field on the server
  // could stop them taking a copy of it.
  exportData: () =>
    request(z.record(z.string(), z.unknown()), client =>
      client.get('/me/export'),
    ),
  deletion: () =>
    request(accountDeletionSchema, client => client.get('/me/deletion')),
  scheduleDeletion: input =>
    request(accountDeletionSchema, client =>
      client.post('/me/deletion', input),
    ),
  cancelDeletion: () =>
    request(accountDeletionSchema, client => client.delete('/me/deletion')),
  blocks: () =>
    request(z.object({ data: z.array(blockedMemberSchema) }), client =>
      client.get('/me/blocks'),
    ).then(page => page.data),
  block: target =>
    request(blockedMemberSchema, client => client.post('/me/blocks', target)),
  unblock: blockId =>
    request(okSchema, client =>
      client.delete(`/me/blocks/${encodeURIComponent(blockId)}`),
    ),
  reportMember: input =>
    request(okSchema, client => client.post('/me/reports', input)),
};

const realSupportApi: SupportApi = {
  home: () => request(supportHomeSchema, client => client.get('/support/home')),
  guide: () => request(appGuideSchema, client => client.get('/support/guide')),
  faqs: (query = {}) =>
    request(pageSchema(supportFaqSchema), client =>
      client.get('/support/faqs', {
        params: { q: query.q || undefined, category: query.category },
      }),
    ).then(page => page.data),
  tickets: () =>
    request(pageSchema(supportTicketSchema), client =>
      client.get('/support/tickets'),
    ).then(page => page.data),
  ticket: id =>
    request(supportTicketSchema, client =>
      client.get(`/support/tickets/${encodeURIComponent(id)}`),
    ),
  createTicket: input =>
    request(supportTicketSchema, client =>
      client.post('/support/tickets', input),
    ),
  reply: (id, message) =>
    request(supportTicketSchema, client =>
      client.post(`/support/tickets/${encodeURIComponent(id)}/replies`, {
        message,
      }),
    ),
};

const realAppApi: AppApi = {
  about: () => request(appAboutSchema, client => client.get('/app/about')),
  update: () => request(appUpdateSchema, client => client.get('/app/update')),
  icon: () => request(appIconSchema, client => client.get('/app/icon')),
  status: () => request(appStatusSchema, client => client.get('/app/status')),
};

const realNotificationPreferencesApi: NotificationPreferencesApi = {
  get: () =>
    request(notificationPreferencesSchema, client =>
      client.get('/me/notification-preferences'),
    ),
  update: patch =>
    request(notificationPreferencesSchema, client =>
      client.put('/me/notification-preferences', patch),
    ),
};

const realReferralApi: ReferralApi = {
  me: () =>
    request(referralProgramSchema, client => client.get('/referrals/me')),
  list: cursor =>
    request(pageSchema(referralSchema), client =>
      client.get('/referrals', { params: { cursor } }),
    ),
  apply: code =>
    request(referralProgramSchema, client =>
      client.post('/referrals/apply', { code }),
    ),
};

const realStreakApi: StreakApi = {
  get: () => request(streakSummarySchema, client => client.get('/streak')),
  freeze: ({ idempotencyKey }) =>
    request(streakSummarySchema, client =>
      client.post('/streak/freeze', undefined, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
  restore: ({ idempotencyKey }) =>
    request(streakRestoreResultSchema, client =>
      client.post('/streak/restore', undefined, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
  history: (cursor, limit) =>
    request(streakHistoryPageSchema, client =>
      client.get('/streak/history', { params: { cursor, limit } }),
    ),
  day: date =>
    request(streakDayDetailSchema, client =>
      client.get('/streak/day', { params: { date } }),
    ),
  dayEvents: (date, cursor, limit) =>
    request(streakDayEventsPageSchema, client =>
      client.get('/streak/day/events', { params: { date, cursor, limit } }),
    ),
};

const realChallengeApi: ChallengeApi = {
  board: date =>
    request(z.array(challengeSchema), client =>
      client.get('/challenges', { params: { date } }),
    ),
  detail: (id, date) =>
    request(challengeDetailSchema, client =>
      client.get(`/challenges/${encodeURIComponent(id)}`, {
        params: { date },
      }),
    ),
  achievements: () =>
    request(z.array(achievementSchema), client => client.get('/achievements')),
  achievement: id =>
    request(achievementDetailSchema, client =>
      client.get(`/achievements/${encodeURIComponent(id)}`),
    ),
};

const realLeaderboardApi: LeaderboardApi = {
  board: page =>
    request(leaderboardBoardSchema, client =>
      client.get('/leaderboard', {
        params: { offset: page?.offset, limit: page?.limit },
      }),
    ),
  history: () =>
    request(leaderboardHistorySchema, client =>
      client.get('/leaderboard/history'),
    ),
  rules: () =>
    request(leaderboardRulesSchema, client =>
      client.get('/leaderboard/reward-tiers'),
    ),
};

const hydrationDayTotalsSchema = z.array(
  z.object({
    date: z.string(),
    consumedMl: z.number().int().nonnegative(),
    goalMl: z.number().int().positive(),
  }),
);

const realHydrationApi: HydrationApi = {
  today: () =>
    request(hydrationDaySchema, client => client.get('/hydration/today')),
  log: (entry, { idempotencyKey }) =>
    request(hydrationDaySchema, client =>
      client.post('/hydration/entries', entry, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
  remove: (id, { idempotencyKey }) =>
    request(hydrationDaySchema, client =>
      client.delete(`/hydration/entries/${encodeURIComponent(id)}`, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
  stats: () =>
    request(hydrationStatsSchema, client => client.get('/hydration/stats')),
  days: (from, to) =>
    request(hydrationDayTotalsSchema, client =>
      client.get('/hydration/days', { params: { from, to } }),
    ),
  history: (from, to) =>
    request(hydrationHistorySchema, client =>
      client.get('/hydration/history', { params: { from, to } }),
    ),
  day: date =>
    request(hydrationDaySchema, client =>
      client.get('/hydration/day', { params: { date } }),
    ),
  reminders: () =>
    request(hydrationReminderPlanSchema, client =>
      client.get('/hydration/reminders'),
    ),
  reminderSounds: () =>
    request(pageSchema(reminderSoundSchema), client =>
      client.get('/hydration/reminders/sounds'),
    ).then(page => page.data),
  saveReminders: (plan, { idempotencyKey }) =>
    request(hydrationReminderPlanSchema, client =>
      client.put('/hydration/reminders', plan, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
};

const realContentApi: ContentApi = {
  tip: topic =>
    request(contentTipSchema, client =>
      client.get(`/content/tips/${encodeURIComponent(topic)}`),
    ),
  referralCards: () =>
    request(referralCardsSchema, client =>
      client.get('/content/referral-cards'),
    ),
  campaignBanners: () =>
    request(campaignBannersSchema, client =>
      client.get('/content/campaign-banners'),
    ),
  homeLayout: () =>
    request(appHomeLayoutSchema, client => client.get('/content/home')),
  campaignBannerAction: (id, action) =>
    request(okSchema, client =>
      client.post(
        `/content/campaign-banners/${encodeURIComponent(id)}/${action}`,
      ),
    ),
  popups: trigger =>
    request(launchPopupsSchema, client =>
      client.get('/content/popups', { params: { trigger } }),
    ),
  popupAction: (id, action) =>
    request(okSchema, client =>
      client.post(`/content/popups/${encodeURIComponent(id)}/${action}`),
    ),
};

const realNutritionApi: NutritionApi = {
  profile: () =>
    request(nutritionProfileSchema, client => client.get('/nutrition/profile')),
  suggestions: date =>
    request(foodSuggestionsSchema, client =>
      client.get('/nutrition/suggestions', { params: { date } }),
    ),
  updateProfile: (patch, { idempotencyKey }) =>
    request(nutritionProfileSchema, client =>
      client.put('/nutrition/profile', patch, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
  day: date =>
    request(nutritionDaySchema, client =>
      client.get('/nutrition/day', { params: { date } }),
    ),
  days: (from, to) =>
    request(z.array(nutritionDayTotalSchema), client =>
      client.get('/nutrition/days', { params: { from, to } }),
    ),
  log: (entries, { idempotencyKey }) =>
    request(nutritionDaySchema, client =>
      client.post(
        '/nutrition/entries',
        { entries },
        { headers: { 'Idempotency-Key': idempotencyKey } },
      ),
    ),
  remove: (id, { idempotencyKey }) =>
    request(nutritionDaySchema, client =>
      client.delete(`/nutrition/entries/${encodeURIComponent(id)}`, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
  searchFoods: query =>
    request(z.array(foodItemSchema), client =>
      client.get('/foods', { params: { q: query } }),
    ),
  quickAddFoods: () =>
    request(z.array(foodItemSchema), client => client.get('/foods/quick-add')),
  foodLibrary: query =>
    request(foodLibraryPageSchema, client =>
      client.get('/foods/library', { params: query }),
    ),
  createCustomFood: input =>
    request(foodItemSchema, client => client.post('/foods/custom', input)),
  plan: date =>
    request(dietPlanDaySchema, client =>
      client.get('/diet-plan', { params: { date } }),
    ),
  planDays: (from, to) =>
    request(z.array(dietPlanDaySummarySchema), client =>
      client.get('/diet-plan/days', { params: { from, to } }),
    ),
  dietPlans: () =>
    request(z.array(dietPlanSummarySchema), client =>
      client.get('/diet-plans'),
    ),
  dietPlan: id =>
    request(dietPlanDetailSchema, client =>
      client.get(`/diet-plans/${encodeURIComponent(id)}`),
    ),
};

const realVitalsApi: VitalsApi = {
  list: query =>
    request(z.array(vitalReadingSchema), client =>
      client.get('/vitals', { params: query }),
    ),
  latest: () =>
    request(vitalsLatestSchema, client => client.get('/vitals/latest')),
  log: (reading, { idempotencyKey }) =>
    request(vitalReadingSchema, client =>
      client.post(
        '/vitals',
        {
          id: reading.id,
          kind: reading.kind,
          value: reading.value,
          secondary: reading.secondary,
          recordedAt: reading.recordedAt,
        },
        { headers: { 'Idempotency-Key': idempotencyKey } },
      ),
    ),
  remove: (id, { idempotencyKey }) =>
    request(z.object({ ok: z.boolean() }), client =>
      client.delete(`/vitals/${encodeURIComponent(id)}`, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    ),
  score: () =>
    request(healthScoreSchema, client => client.get('/health/score')),
};

const realAddressApi: AddressApi = {
  list: () =>
    request(pageSchema(addressSchema), client =>
      client.get('/me/addresses'),
    ).then(page => page.data),
  create: input =>
    request(addressSchema, client => client.post('/me/addresses', input)),
  update: (id, patch) =>
    request(addressSchema, client =>
      client.put(`/me/addresses/${encodeURIComponent(id)}`, patch),
    ),
  setDefault: id =>
    request(addressSchema, client =>
      client.post(`/me/addresses/${encodeURIComponent(id)}/default`),
    ),
  remove: id =>
    request(okSchema, client =>
      client.delete(`/me/addresses/${encodeURIComponent(id)}`),
    ),
  deliveryPreferences: () =>
    request(deliveryPreferencesSchema, client =>
      client.get('/me/delivery-preferences'),
    ),
  setDeliveryPreferences: patch =>
    request(deliveryPreferencesSchema, client =>
      client.put('/me/delivery-preferences', patch),
    ),
};

const realNotificationApi: NotificationApi = {
  list: (query = {}) =>
    request(pageSchema(appNotificationSchema), client =>
      client.get('/notifications', {
        params: {
          cursor: query.cursor,
          limit: query.limit,
          category: query.category,
        },
      }),
    ),
  counts: () =>
    request(notificationCountsSchema, client =>
      client.get('/notifications/counts'),
    ),
  markRead: id =>
    request(okSchema, client =>
      client.post(`/notifications/${encodeURIComponent(id)}/read`),
    ),
  markAllRead: () =>
    request(okSchema, client => client.post('/notifications/read-all')),
};

/**
 * The implementations screens and stores actually call.
 *
 * Each method forwards to whichever side the flag selects at call time. The
 * indirection is one line per endpoint and buys the thing that matters: no
 * caller anywhere knows whether there is a backend, so turning the real one on
 * is a single boolean and no other edit.
 */
let hasAnnouncedMock = false;

const pick = <K extends keyof MockApis>(
  name: K,
  real: MockApis[K],
): MockApis[K] => {
  const mocks = shouldUseMockApi() ? mockApis : null;
  if (!mocks) {
    return real;
  }

  // Loud, but only once, and only when a call is actually served from the
  // mock. A mock backend nobody remembers is switched on is how a "working"
  // build reaches someone who then reports that nothing saves.
  if (!hasAnnouncedMock) {
    hasAnnouncedMock = true;
    logger.warn(
      'endpoints',
      `Mock API is ON — no network calls. OTP is ${mocks.MOCK_RULES.otp}. ` +
        'Set config.useMockApi = false to use the real backend.',
    );
  }

  return mocks[name];
};

export const authApi: AuthApi = {
  google: (idToken, ifNew) =>
    pick('mockAuthApi', realAuthApi).google(idToken, ifNew),
  apple: payload => pick('mockAuthApi', realAuthApi).apple(payload),
  facebook: (proof, ifNew) =>
    pick('mockAuthApi', realAuthApi).facebook(proof, ifNew),
  createFromIdentity: linkToken =>
    pick('mockAuthApi', realAuthApi).createFromIdentity(linkToken),
  signIn: (email, password) =>
    pick('mockAuthApi', realAuthApi).signIn(email, password),
  signUp: payload => pick('mockAuthApi', realAuthApi).signUp(payload),
  verifyOtp: (verificationId, code) =>
    pick('mockAuthApi', realAuthApi).verifyOtp(verificationId, code),
  resendOtp: verificationId =>
    pick('mockAuthApi', realAuthApi).resendOtp(verificationId),
  sendEmailOtp: () => pick('mockAuthApi', realAuthApi).sendEmailOtp(),
  forgotPassword: identifier =>
    pick('mockAuthApi', realAuthApi).forgotPassword(identifier),
  resetPassword: (verificationId, code, password) =>
    pick('mockAuthApi', realAuthApi).resetPassword(
      verificationId,
      code,
      password,
    ),
  stepUp: () => pick('mockAuthApi', realAuthApi).stepUp(),
  signOut: how => pick('mockAuthApi', realAuthApi).signOut(how),
};

export const deviceApi: DeviceApi = {
  register: (profile, refreshToken) =>
    pick('mockDeviceApi', realDeviceApi).register(profile, refreshToken),
  setPushToken: (deviceId, pushToken) =>
    pick('mockDeviceApi', realDeviceApi).setPushToken(deviceId, pushToken),
  setLocalReminders: (deviceId, scheduled) =>
    pick('mockDeviceApi', realDeviceApi).setLocalReminders(deviceId, scheduled),
  setAppIcon: (deviceId, icon) =>
    pick('mockDeviceApi', realDeviceApi).setAppIcon(deviceId, icon),
  attestationChallenge: deviceId =>
    pick('mockDeviceApi', realDeviceApi).attestationChallenge(deviceId),
  submitAttestation: (deviceId, attestation) =>
    pick('mockDeviceApi', realDeviceApi).submitAttestation(
      deviceId,
      attestation,
    ),
};

export const telemetryApi: TelemetryApi = {
  sendEvents: events =>
    pick('mockTelemetryApi', realTelemetryApi).sendEvents(events),
  reportErrors: errors =>
    pick('mockTelemetryApi', realTelemetryApi).reportErrors(errors),
  reportDeviceHealth: report =>
    pick('mockTelemetryApi', realTelemetryApi).reportDeviceHealth(report),
  reportPermissions: permissions =>
    pick('mockTelemetryApi', realTelemetryApi).reportPermissions(permissions),
  permissions: () => pick('mockTelemetryApi', realTelemetryApi).permissions(),
  ackPush: ack => pick('mockTelemetryApi', realTelemetryApi).ackPush(ack),
};

export const walletApi: WalletApi = {
  get: () => pick('mockWalletApi', realWalletApi).get(),
  transactions: query =>
    pick('mockWalletApi', realWalletApi).transactions(query),
  earnRules: () => pick('mockWalletApi', realWalletApi).earnRules(),
};

export const userApi: UserApi = {
  me: () => pick('mockUserApi', realUserApi).me(),
  updateProfile: patch => pick('mockUserApi', realUserApi).updateProfile(patch),
  completeProfile: payload =>
    pick('mockUserApi', realUserApi).completeProfile(payload),
  uploadAvatar: input => pick('mockUserApi', realUserApi).uploadAvatar(input),
  removeAvatar: () => pick('mockUserApi', realUserApi).removeAvatar(),
  reportSessionEnds: reports =>
    pick('mockUserApi', realUserApi).reportSessionEnds(reports),
};

export const settingsApi: SettingsApi = {
  get: () => pick('mockSettingsApi', realSettingsApi).get(),
  update: patch => pick('mockSettingsApi', realSettingsApi).update(patch),
};

export const workoutApi: WorkoutApi = {
  templates: () => pick('mockWorkoutApi', realWorkoutApi).templates(),
  history: cursor => pick('mockWorkoutApi', realWorkoutApi).history(cursor),
  save: workout => pick('mockWorkoutApi', realWorkoutApi).save(workout),
};

export const activityApi: ActivityApi = {
  weekly: () => pick('mockActivityApi', realActivityApi).weekly(),
  today: () => pick('mockActivityApi', realActivityApi).today(),
  day: date => pick('mockActivityApi', realActivityApi).day(date),
  range: query => pick('mockActivityApi', realActivityApi).range(query),
  config: () => pick('mockActivityApi', realActivityApi).config(),
  goal: () => pick('mockActivityApi', realActivityApi).goal(),
  sources: date => pick('mockActivityApi', realActivityApi).sources(date),
  ingestNonce: () => pick('mockActivityApi', realActivityApi).ingestNonce(),
  ingest: (payload, options) =>
    pick('mockActivityApi', realActivityApi).ingest(payload, options),
};

export const shopApi: ShopApi = {
  suggestions: () => pick('mockShopApi', realShopApi).suggestions(),
  items: query => pick('mockShopApi', realShopApi).items(query),
  item: id => pick('mockShopApi', realShopApi).item(id),
  categories: () => pick('mockShopApi', realShopApi).categories(),
  config: () => pick('mockShopApi', realShopApi).config(),
  reviews: (itemId, query) =>
    pick('mockShopApi', realShopApi).reviews(itemId, query),
  writeReview: (itemId, input) =>
    pick('mockShopApi', realShopApi).writeReview(itemId, input),
  deleteReview: itemId => pick('mockShopApi', realShopApi).deleteReview(itemId),
  reportReview: (itemId, reviewId, input) =>
    pick('mockShopApi', realShopApi).reportReview(itemId, reviewId, input),
  related: itemId => pick('mockShopApi', realShopApi).related(itemId),
  tapBanner: bannerId => pick('mockShopApi', realShopApi).tapBanner(bannerId),
  delivery: (itemId, addressId) =>
    pick('mockShopApi', realShopApi).delivery(itemId, addressId),
  ads: query => pick('mockShopApi', realShopApi).ads(query),
  uploadReviewPhoto: (itemId, photo) =>
    pick('mockShopApi', realShopApi).uploadReviewPhoto(itemId, photo),
  questions: (itemId, query) =>
    pick('mockShopApi', realShopApi).questions(itemId, query),
  askQuestion: (itemId, question) =>
    pick('mockShopApi', realShopApi).askQuestion(itemId, question),
  deleteQuestion: (itemId, questionId) =>
    pick('mockShopApi', realShopApi).deleteQuestion(itemId, questionId),
};

export const wishlistApi: WishlistApi = {
  list: () => pick('mockWishlistApi', realWishlistApi).list(),
  ids: () => pick('mockWishlistApi', realWishlistApi).ids(),
  add: itemId => pick('mockWishlistApi', realWishlistApi).add(itemId),
  remove: itemId => pick('mockWishlistApi', realWishlistApi).remove(itemId),
};

export const cartApi: CartApi = {
  get: () => pick('mockCartApi', realCartApi).get(),
  setLine: line => pick('mockCartApi', realCartApi).setLine(line),
  removeLine: (itemId, size, color) =>
    pick('mockCartApi', realCartApi).removeLine(itemId, size, color),
  applyCoupon: code => pick('mockCartApi', realCartApi).applyCoupon(code),
  removeCoupon: () => pick('mockCartApi', realCartApi).removeCoupon(),
  clear: () => pick('mockCartApi', realCartApi).clear(),
};

export const checkoutApi: CheckoutApi = {
  quote: (lines, coins, couponCode) =>
    pick('mockCheckoutApi', realCheckoutApi).quote(lines, coins, couponCode),
  place: (payload, options) =>
    pick('mockCheckoutApi', realCheckoutApi).place(payload, options),
  pay: (orderId, proof, options) =>
    pick('mockCheckoutApi', realCheckoutApi).pay(orderId, proof, options),
};

export const orderApi: OrderApi = {
  list: (cursor, filter) =>
    pick('mockOrderApi', realOrderApi).list(cursor, filter),
  get: id => pick('mockOrderApi', realOrderApi).get(id),
  count: () => pick('mockOrderApi', realOrderApi).count(),
  cancel: (id, options) =>
    pick('mockOrderApi', realOrderApi).cancel(id, options),
  changeAddress: (id, addressId) =>
    pick('mockOrderApi', realOrderApi).changeAddress(id, addressId),
  reorder: (id, options) =>
    pick('mockOrderApi', realOrderApi).reorder(id, options),
};

export const referralApi: ReferralApi = {
  me: () => pick('mockReferralApi', realReferralApi).me(),
  list: cursor => pick('mockReferralApi', realReferralApi).list(cursor),
  apply: code => pick('mockReferralApi', realReferralApi).apply(code),
};

export const streakApi: StreakApi = {
  get: () => pick('mockStreakApi', realStreakApi).get(),
  freeze: options => pick('mockStreakApi', realStreakApi).freeze(options),
  restore: options => pick('mockStreakApi', realStreakApi).restore(options),
  history: (cursor, limit) =>
    pick('mockStreakApi', realStreakApi).history(cursor, limit),
  day: date => pick('mockStreakApi', realStreakApi).day(date),
  dayEvents: (date, cursor, limit) =>
    pick('mockStreakApi', realStreakApi).dayEvents(date, cursor, limit),
};

export const challengeApi: ChallengeApi = {
  board: date => pick('mockChallengeApi', realChallengeApi).board(date),
  detail: (id, date) =>
    pick('mockChallengeApi', realChallengeApi).detail(id, date),
  achievements: () => pick('mockChallengeApi', realChallengeApi).achievements(),
  achievement: id => pick('mockChallengeApi', realChallengeApi).achievement(id),
};

export const leaderboardApi: LeaderboardApi = {
  board: page => pick('mockLeaderboardApi', realLeaderboardApi).board(page),
  history: () => pick('mockLeaderboardApi', realLeaderboardApi).history(),
  rules: () => pick('mockLeaderboardApi', realLeaderboardApi).rules(),
};

export const hydrationApi: HydrationApi = {
  today: () => pick('mockHydrationApi', realHydrationApi).today(),
  log: (entry, options) =>
    pick('mockHydrationApi', realHydrationApi).log(entry, options),
  remove: (id, options) =>
    pick('mockHydrationApi', realHydrationApi).remove(id, options),
  stats: () => pick('mockHydrationApi', realHydrationApi).stats(),
  days: (from, to) => pick('mockHydrationApi', realHydrationApi).days(from, to),
  history: (from, to) =>
    pick('mockHydrationApi', realHydrationApi).history(from, to),
  day: date => pick('mockHydrationApi', realHydrationApi).day(date),
  reminders: () => pick('mockHydrationApi', realHydrationApi).reminders(),
  reminderSounds: () =>
    pick('mockHydrationApi', realHydrationApi).reminderSounds(),
  saveReminders: (plan, options) =>
    pick('mockHydrationApi', realHydrationApi).saveReminders(plan, options),
};

export const contentApi: ContentApi = {
  tip: topic => pick('mockContentApi', realContentApi).tip(topic),
  referralCards: () => pick('mockContentApi', realContentApi).referralCards(),
  campaignBanners: () =>
    pick('mockContentApi', realContentApi).campaignBanners(),
  homeLayout: () => pick('mockContentApi', realContentApi).homeLayout(),
  campaignBannerAction: (id, action) =>
    pick('mockContentApi', realContentApi).campaignBannerAction(id, action),
  popups: trigger => pick('mockContentApi', realContentApi).popups(trigger),
  popupAction: (id, action) =>
    pick('mockContentApi', realContentApi).popupAction(id, action),
};

export const nutritionApi: NutritionApi = {
  profile: () => pick('mockNutritionApi', realNutritionApi).profile(),
  suggestions: date =>
    pick('mockNutritionApi', realNutritionApi).suggestions(date),
  updateProfile: (patch, options) =>
    pick('mockNutritionApi', realNutritionApi).updateProfile(patch, options),
  day: date => pick('mockNutritionApi', realNutritionApi).day(date),
  days: (from, to) => pick('mockNutritionApi', realNutritionApi).days(from, to),
  log: (entries, options) =>
    pick('mockNutritionApi', realNutritionApi).log(entries, options),
  remove: (id, options) =>
    pick('mockNutritionApi', realNutritionApi).remove(id, options),
  searchFoods: query =>
    pick('mockNutritionApi', realNutritionApi).searchFoods(query),
  quickAddFoods: () =>
    pick('mockNutritionApi', realNutritionApi).quickAddFoods(),
  plan: date => pick('mockNutritionApi', realNutritionApi).plan(date),
  planDays: (from, to) =>
    pick('mockNutritionApi', realNutritionApi).planDays(from, to),
  foodLibrary: query =>
    pick('mockNutritionApi', realNutritionApi).foodLibrary(query),
  createCustomFood: input =>
    pick('mockNutritionApi', realNutritionApi).createCustomFood(input),
  dietPlans: () => pick('mockNutritionApi', realNutritionApi).dietPlans(),
  dietPlan: id => pick('mockNutritionApi', realNutritionApi).dietPlan(id),
};

export const vitalsApi: VitalsApi = {
  list: query => pick('mockVitalsApi', realVitalsApi).list(query),
  latest: () => pick('mockVitalsApi', realVitalsApi).latest(),
  log: (reading, options) =>
    pick('mockVitalsApi', realVitalsApi).log(reading, options),
  remove: (id, options) =>
    pick('mockVitalsApi', realVitalsApi).remove(id, options),
  score: () => pick('mockVitalsApi', realVitalsApi).score(),
};

export const addressApi: AddressApi = {
  list: () => pick('mockAddressApi', realAddressApi).list(),
  create: input => pick('mockAddressApi', realAddressApi).create(input),
  update: (id, patch) =>
    pick('mockAddressApi', realAddressApi).update(id, patch),
  setDefault: id => pick('mockAddressApi', realAddressApi).setDefault(id),
  remove: id => pick('mockAddressApi', realAddressApi).remove(id),
  deliveryPreferences: () =>
    pick('mockAddressApi', realAddressApi).deliveryPreferences(),
  setDeliveryPreferences: patch =>
    pick('mockAddressApi', realAddressApi).setDeliveryPreferences(patch),
};

export const notificationPreferencesApi: NotificationPreferencesApi = {
  get: () =>
    pick(
      'mockNotificationPreferencesApi',
      realNotificationPreferencesApi,
    ).get(),
  update: patch =>
    pick(
      'mockNotificationPreferencesApi',
      realNotificationPreferencesApi,
    ).update(patch),
};

export const notificationApi: NotificationApi = {
  list: query => pick('mockNotificationApi', realNotificationApi).list(query),
  counts: () => pick('mockNotificationApi', realNotificationApi).counts(),
  markRead: id => pick('mockNotificationApi', realNotificationApi).markRead(id),
  markAllRead: () =>
    pick('mockNotificationApi', realNotificationApi).markAllRead(),
};

export const accountApi: AccountApi = {
  profile: () => pick('mockAccountApi', realAccountApi).profile(),
  privacy: () => pick('mockAccountApi', realAccountApi).privacy(),
  updatePrivacy: patch =>
    pick('mockAccountApi', realAccountApi).updatePrivacy(patch),
  changePassword: input =>
    pick('mockAccountApi', realAccountApi).changePassword(input),
  changeEmail: input =>
    pick('mockAccountApi', realAccountApi).changeEmail(input),
  changePhone: input =>
    pick('mockAccountApi', realAccountApi).changePhone(input),
  checkPhone: input => pick('mockAccountApi', realAccountApi).checkPhone(input),
  signInMethods: () => pick('mockAccountApi', realAccountApi).signInMethods(),
  connectGoogle: (idToken, stepUpToken) =>
    pick('mockAccountApi', realAccountApi).connectGoogle(idToken, stepUpToken),
  connectApple: (payload, stepUpToken) =>
    pick('mockAccountApi', realAccountApi).connectApple(payload, stepUpToken),
  connectFacebook: (proof, stepUpToken) =>
    pick('mockAccountApi', realAccountApi).connectFacebook(proof, stepUpToken),
  connectIdentity: linkToken =>
    pick('mockAccountApi', realAccountApi).connectIdentity(linkToken),
  disconnect: (provider, apple, stepUpToken) =>
    pick('mockAccountApi', realAccountApi).disconnect(
      provider,
      apple,
      stepUpToken,
    ),
  verifyPhone: input =>
    pick('mockAccountApi', realAccountApi).verifyPhone(input),
  sessions: () => pick('mockAccountApi', realAccountApi).sessions(),
  revokeOtherSessions: () =>
    pick('mockAccountApi', realAccountApi).revokeOtherSessions(),
  exportData: () => pick('mockAccountApi', realAccountApi).exportData(),
  deletion: () => pick('mockAccountApi', realAccountApi).deletion(),
  scheduleDeletion: input =>
    pick('mockAccountApi', realAccountApi).scheduleDeletion(input),
  cancelDeletion: () => pick('mockAccountApi', realAccountApi).cancelDeletion(),
  blocks: () => pick('mockAccountApi', realAccountApi).blocks(),
  block: target => pick('mockAccountApi', realAccountApi).block(target),
  unblock: blockId => pick('mockAccountApi', realAccountApi).unblock(blockId),
  reportMember: input =>
    pick('mockAccountApi', realAccountApi).reportMember(input),
};

export const supportApi: SupportApi = {
  home: () => pick('mockSupportApi', realSupportApi).home(),
  guide: () => pick('mockSupportApi', realSupportApi).guide(),
  faqs: query => pick('mockSupportApi', realSupportApi).faqs(query),
  tickets: () => pick('mockSupportApi', realSupportApi).tickets(),
  ticket: id => pick('mockSupportApi', realSupportApi).ticket(id),
  createTicket: input =>
    pick('mockSupportApi', realSupportApi).createTicket(input),
  reply: (id, message) =>
    pick('mockSupportApi', realSupportApi).reply(id, message),
};

export const appApi: AppApi = {
  about: () => pick('mockAppApi', realAppApi).about(),
  update: () => pick('mockAppApi', realAppApi).update(),
  icon: () => pick('mockAppApi', realAppApi).icon(),
  status: () => pick('mockAppApi', realAppApi).status(),
};
