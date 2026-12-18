import type {
  Achievement,
  AchievementDetail,
  AccountDeletion,
  BlockedMember,
  BlockTargetKind,
  MemberReportReason,
  AccountSession,
  SignInMethods,
  SignInProvider,
  Address,
  AnalyticsEvent,
  AppAbout,
  AppError,
  AppErrorIntake,
  AppUpdate,
  AppIconDecision,
  AppStatus,
  Cart,
  Challenge,
  ChallengeDetail,
  CheckoutResult,
  DeliveryPreferences,
  DeviceHealthReport,
  DeviceHealthSnapshot,
  FoodSuggestions,
  PushAck,
  ShopSuggestions,
  PushAckResult,
  EventIntake,
  PaymentMethod,
  PermissionEntry,
  PermissionSnapshot,
  PurchaseLine,
  Quote,
  ProductDelivery,
  ProductRelated,
  ShopAds,
  Review,
  ReviewPage,
  ReviewReportReason,
  ShopQuestion,
  ShopQuestionPage,
  ShopConfig,
  ActivityConfig,
  ActivityGranularity,
  ActivityRange,
  AppNotification,
  AttestationChallenge,
  AuthResponse,
  CoinSource,
  CoinTransaction,
  ContentTip,
  ContentTopic,
  ReferralCards,
  CampaignBanners,
  AppHomeLayout,
  LaunchPopupAction,
  LaunchPopups,
  LaunchPopupTrigger,
  DailyActivity,
  DeviceAttestationResult,
  DietPlanDay,
  DietPlanDaySummary,
  DietPlanDetail,
  DietPlanSummary,
  FoodEntry,
  FoodItem,
  FoodLibraryPage,
  DeviceRegistration,
  EarnRule,
  HealthScore,
  HydrationDay,
  HydrationEntry,
  HydrationHistory,
  HydrationReminderPlan,
  HydrationStats,
  IngestNonce,
  LeaderboardBoard,
  LeaderboardHistory,
  LeaderboardRules,
  NotificationCategory,
  NotificationCountsSummary,
  NotificationPreferences,
  NutritionDay,
  NutritionDayTotal,
  NutritionGoals,
  NutritionPreferences,
  NutritionProfile,
  Order,
  OrderFilter,
  PrivacySettings,
  ProfileSummary,
  Referral,
  ReferralProgram,
  ReminderSound,
  ReorderResult,
  ShopCategory,
  ShopCategorySummary,
  ShopDepartmentSummary,
  ShopItem,
  ShopSort,
  StepGoal,
  StepIngestResult,
  StepSourcesReport,
  StreakRestoreResult,
  StreakDayDetail,
  StreakDayEventsPage,
  StreakHistoryPage,
  StreakSummary,
  AppGuide,
  SupportCategory,
  SupportHome,
  SupportFaq,
  SupportTicket,
  User,
  UserSettings,
  VerificationChallenge,
  VitalKind,
  VitalReading,
  VitalsLatest,
  Wallet,
  Workout,
  WorkoutTemplate,
} from '../../types/models';
import type { DeviceProfile } from '../device';
import type { CompleteProfilePayload, SignUpPayload } from '../../types/forms';

/**
 * What a provider sign-in should do when the identity matches no account
 * (RULES O15): `ask` answers `IDENTITY_NOT_LINKED` with a link token so the
 * member can say whether they already have one; `create` makes it.
 */
export type IfNewIdentity = 'create' | 'ask';

/** A fresh Facebook login: Android's access token, or iOS's Limited Login token and nonce (RULES O18). */
export type FacebookProof =
  | { accessToken: string }
  | { authenticationToken: string; nonce: string };

/** A fresh Apple sign-in, sent to confirm something nothing can undo (RULES O16). */
export interface AppleConfirmation {
  idToken: string;
  nonce: string;
  authorizationCode: string;
}

/** What `POST /auth/apple` takes (RULES O13). */
export interface AppleSignInPayload {
  idToken: string;
  nonce: string;
  fullName: { givenName: string | null; familyName: string | null } | null;
  ifNew?: IfNewIdentity;
}

/**
 * The shape of every API group, written once.
 *
 * The real implementation and the in-memory one in `mockApi.ts` both have to
 * satisfy these, which is what stops the mock quietly drifting out of step
 * with the endpoints it stands in for — a mock that has fallen behind is worse
 * than no mock, because it makes a broken screen look like a working one.
 */
export interface AuthApi {
  signIn(email: string, password: string): Promise<AuthResponse>;
  /**
   * Signs in with a Google ID token (`POST /auth/google`, RULES O12).
   *
   * The token and nothing else. The email, the name and the account id
   * are read out of it by the server once Google's signature has been
   * checked — sending them from here would be sending facts nobody had
   * verified, and a body anybody could write.
   */
  google(idToken: string, ifNew?: IfNewIdentity): Promise<AuthResponse>;
  /**
   * Signs in with an Apple identity token (`POST /auth/apple`, RULES O13).
   *
   * The token, the raw nonce it was minted for, and the member's name on
   * the one sign-in Apple tells the app it. Nothing that says who the
   * member is — the server reads that out of the token.
   */
  apple(payload: AppleSignInPayload): Promise<AuthResponse>;
  /**
   * Signs in with Facebook (`POST /auth/facebook`, RULES O18): Android's
   * access token, or iOS's Limited Login token with its nonce. The proof
   * alone — the server works out whose it is.
   */
  facebook(proof: FacebookProof, ifNew?: IfNewIdentity): Promise<AuthResponse>;
  /**
   * "Create a new account" after `IDENTITY_NOT_LINKED` (RULES O15): the
   * identity the link token holds becomes an account, or signs in to the
   * one that appeared for it in between.
   */
  createFromIdentity(linkToken: string): Promise<AuthResponse>;
  signUp(payload: SignUpPayload): Promise<VerificationChallenge>;
  verifyOtp(verificationId: string, code: string): Promise<AuthResponse>;
  resendOtp(verificationId: string): Promise<VerificationChallenge>;
  /**
   * Asks for a fresh email code. The first one is sent by the server the
   * moment the phone is verified and rides back on that `AuthResponse`, so
   * this is only the resend (BACKEND.md §13.3).
   */
  sendEmailOtp(): Promise<VerificationChallenge>;
  /**
   * Starts a password reset. Always answers with a challenge — a decoy for an
   * unknown identifier — so the shape never says whether the account exists.
   */
  forgotPassword(identifier: string): Promise<VerificationChallenge>;
  /** Finishes it: the code proves the identifier, the password replaces the old one. */
  resetPassword(
    verificationId: string,
    code: string,
    password: string,
  ): Promise<{ ok: boolean }>;
  /**
   * Asks for a second factor before one sensitive action (RULES O8). The
   * code goes to the verified email; `verifyOtp` on it answers with a
   * `stepUpToken` the sensitive endpoint then takes.
   */
  stepUp(): Promise<VerificationChallenge>;
  /** `how` says why, for the server's sign-out log (D-146). */
  signOut(how?: SignOutHow): Promise<{ ok: boolean }>;
}

/** What a sign-out says about itself (D-146). */
export interface SignOutHow {
  /** `apple_disconnected`: Apple withdrew this app from the member's Apple ID (RULES O16). */
  reason?: 'signed_out' | 'apple_disconnected';
  /** Where the member pressed it: `account`, `connection_screen`. */
  screen?: string;
}

/** Why this phone lost a session the server never ended (D-146). */
export type AppSessionEndReason =
  | 'keychain_error'
  | 'tokens_missing'
  | 'tokens_unreadable'
  | 'signed_out_offline';

/** One such loss, kept on the phone until somebody is signed in to send it. */
export interface SessionEndReport {
  id: string;
  /** Whose session it was; the server keeps it only from that account. */
  userId: string;
  reason: AppSessionEndReason;
  at: string;
  detail: string | null;
  appVersion: string | null;
  otaUpdate: string | null;
}

/** A page of anything: opaque cursor, `null` on the last page (BACKEND.md §3.7). */
export interface Page<T> {
  data: T[];
  nextCursor: string | null;
}

export interface DeviceApi {
  /**
   * Registers this install and returns the server's id for it. Takes the
   * refresh token so the server can bind the session to the device.
   */
  register(
    profile: DeviceProfile,
    refreshToken: string | null,
  ): Promise<DeviceRegistration>;
  /**
   * The device's push token, as FCM hands it out — `null` withdraws it
   * (permission revoked, signing out). Where a push for this user is
   * actually sent to.
   */
  setPushToken(
    deviceId: string,
    pushToken: string | null,
  ): Promise<{ ok: boolean }>;
  /**
   * Whether this install has the hydration reminder plan scheduled with the
   * OS itself (RULES Y6). True and the server leaves the ringing to the
   * phone and only writes the feed row; false — permission refused, the
   * plan switched off — and it pushes, so the member is still reminded.
   */
  setLocalReminders(
    deviceId: string,
    scheduled: boolean,
  ): Promise<{ ok: boolean }>;
  /**
   * The launcher icon this install is showing (RULES DV13), so the panel
   * can tell how many phones a change has reached.
   */
  setAppIcon(deviceId: string, icon: string): Promise<{ ok: boolean }>;
  /** A single-use challenge for the next Keystore key this device makes. */
  attestationChallenge(deviceId: string): Promise<AttestationChallenge>;
  /**
   * Hands over the key the challenge was bound into — its public half and
   * the certificate chain that vouches for it. Every signed step snapshot
   * from this device is checked against it afterwards.
   */
  submitAttestation(
    deviceId: string,
    attestation: DeviceAttestationPayload,
  ): Promise<DeviceAttestationResult>;
}

/**
 * A Keystore key (Android) or Secure Enclave key (iOS) as `attestDevice()`
 * reports it. Written out rather than
 * imported from the step tracker, so the API layer does not depend on the
 * one platform that has it.
 */
export interface DeviceAttestationPayload {
  /** Hex SHA-256 of `publicKey`; every signature names it. */
  keyId: string;
  algorithm: string;
  /** Base64 X.509 SubjectPublicKeyInfo. */
  publicKey: string;
  /** Base64 DER certificates, leaf first. */
  certificateChain: string[];
  /** False when the device refused attestation and made a plain key instead. */
  attested: boolean;
  securityLevel: string;
  /** Epoch ms the key was made. */
  createdAt: number;
  /**
   * iOS only: App Attest's attestation of the install, whose client data
   * binds the server's challenge to this key (`challenge|keyId`). What the
   * certificate chain is on Android; absent on Android, and on an iPhone
   * that cannot attest (a simulator).
   */
  appAttest?: {
    keyId: string;
    /** Base64 CBOR. */
    attestationObject: string;
    clientData: string;
    environment: 'development' | 'production';
  };
}

/**
 * What `GET /wallet/transactions` can be asked for. Every field is optional,
 * so a bare call is the newest page of everything — which is all the wallet's
 * own card needs. The history screen is what uses the rest.
 */
export interface TransactionQuery {
  cursor?: string;
  /** Rows per page. The server caps it at 100 and defaults to 20. */
  limit?: number;
  /** Only movements from this source — the history screen's filter. */
  source?: CoinSource;
}

export interface WalletApi {
  get(): Promise<Wallet>;
  transactions(query?: TransactionQuery): Promise<Page<CoinTransaction>>;
  earnRules(): Promise<EarnRule[]>;
}

/** A photo on its way up: the bytes, and what they are (RULES P10). */
export interface AvatarUpload {
  /** Base64, without a `data:` prefix. */
  data: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface UserApi {
  me(): Promise<User>;
  updateProfile(patch: Partial<User>): Promise<User>;
  /**
   * Replaces the profile photo and answers with the whole user, whose
   * `avatarUrl` now points at it. `AVATAR_TOO_LARGE` (413) carries the cap
   * in `details.maxKb`.
   */
  uploadAvatar(input: AvatarUpload): Promise<User>;
  /** Drops the photo; the app goes back to drawing initials. */
  removeAvatar(): Promise<User>;
  /**
   * Finishes onboarding. Separate from `updateProfile` because only this one
   * stamps `profileCompletedAt`, and that stamp is what decides whether the
   * app opens on the onboarding step or on the home screen.
   */
  completeProfile(payload: CompleteProfilePayload): Promise<User>;
  /** Sign-outs only the phone saw (D-146); answers how many were kept. */
  reportSessionEnds(reports: SessionEndReport[]): Promise<{ accepted: number }>;
}

export interface SettingsApi {
  get(): Promise<UserSettings>;
  /** Only what changed; answers with the whole record as the server keeps it. */
  update(patch: Partial<UserSettings>): Promise<UserSettings>;
}

export interface WorkoutApi {
  templates(): Promise<WorkoutTemplate[]>;
  history(cursor?: string): Promise<Page<Workout>>;
  save(workout: Workout): Promise<Workout>;
}

/**
 * One day of steps, signed on the phone by the attested Keystore key. The
 * server verifies `value` over `signedPayload` and then reads only the
 * parsed payload — the counts, the sources, the minutes and the motion
 * windows are all inside it, so nothing outside the signature is trusted.
 */
export interface SignedSnapshot {
  keyId: string;
  algorithm: string;
  /** Base64 DER ECDSA over the UTF-8 bytes of `signedPayload`. */
  value: string;
  /** The key that signed was attested by the hardware. */
  attested: boolean;
  /** The snapshot as JSON, exactly as it was signed. */
  signedPayload: string;
  /** Hex SHA-256 of `signedPayload` — what a Play Integrity token is bound to. */
  payloadSha256: string;
}

/**
 * Play Integrity for one snapshot, sent once the server asks for it: a
 * token bound to the snapshot's `payloadSha256`, or why Play would not give
 * one — a phone without the Play Store still gets its steps judged.
 */
export type IngestIntegrity =
  | { token: string }
  | { error: string; retryable: boolean };

export interface StepIngestPayload {
  /** The day the snapshot covers, `YYYY-MM-DD` in the phone's zone. */
  date: string;
  snapshot: SignedSnapshot;
  integrity?: IngestIntegrity;
}

export interface ActivityRangeQuery {
  /** `YYYY-MM-DD`, inclusive. */
  from: string;
  to: string;
  granularity: ActivityGranularity;
}

export interface ActivityApi {
  weekly(): Promise<DailyActivity[]>;
  today(): Promise<DailyActivity>;
  /** Any one day, in the user's zone. */
  day(date: string): Promise<DailyActivity>;
  /** A period's steps at one grain, with its totals (BACKEND.md §6.3). */
  range(query: ActivityRangeQuery): Promise<ActivityRange>;
  /** How the tracker on this phone is set up and when it syncs. */
  config(): Promise<ActivityConfig>;
  /** The step goal, the one suggested and the range (D-55); saved through `SettingsApi.update`. */
  goal(): Promise<StepGoal>;
  /** Where a day's steps came from, and how the server matched them. */
  sources(date: string): Promise<StepSourcesReport>;
  /** The single-use value the next signed snapshot carries. */
  ingestNonce(): Promise<IngestNonce>;
  /**
   * One day's signed snapshot (BACKEND.md §7.3). The errors the sync
   * branches on, both answered before the nonce is spent:
   * `ATTESTATION_REQUIRED` (403) — the server holds no key for this device,
   * so attest and take the snapshot again; `INTEGRITY_REQUIRED` (403,
   * `details.cloudProjectNumber`) — send the same snapshot again with a Play
   * Integrity token. `NONCE_INVALID` (409) means the nonce was spent or ran
   * out: take a new one and a new snapshot.
   */
  ingest(
    payload: StepIngestPayload,
    options: IdempotentOptions,
  ): Promise<StepIngestResult>;
}

export interface NotificationQuery {
  cursor?: string;
  /** Rows per page. The server caps it at 100 and defaults to 20. */
  limit?: number;
  /** Only rows filed under this chip. */
  category?: NotificationCategory;
}

export interface NotificationApi {
  list(query?: NotificationQuery): Promise<Page<AppNotification>>;
  /** Totals per chip plus unread — the server's, so a paged feed still counts right. */
  counts(): Promise<NotificationCountsSummary>;
  /**
   * Both are idempotent on the server — a row already read, or one that has
   * gone, still answers ok — so the store can fire them after its own
   * optimistic update without a reconciliation step.
   */
  markRead(id: string): Promise<{ ok: boolean }>;
  markAllRead(): Promise<{ ok: boolean }>;
}

/**
 * How the catalogue may be narrowed and ordered — one shape for the shelf,
 * a category page, the deals page and search, because the server answers
 * all four from one list (`GET /shop/items`).
 */
export interface ShopItemsQuery {
  /** Everything listed under one department — Men, Women, Kids, Sports (D-127). */
  department?: string;
  /** Listed on this shelf, as its own place or one of its others. */
  category?: ShopCategory;
  subcategory?: string;
  deals?: boolean;
  featured?: boolean;
  /** Free text over title, description, tags and subcategory; a prefix matches. */
  q?: string;
  sort?: ShopSort;
  /** Only what can be bought right now. */
  inStock?: boolean;
  /** Paise, inclusive. */
  minPrice?: number;
  maxPrice?: number;
  /** 1–5: items rated at least this. */
  minRating?: number;
  cursor?: string;
  /** Rows per page. The server caps it at 100 and defaults to 20. */
  limit?: number;
}

/** `GET /shop/categories`: the shelves, and the departments above them (D-127). */
export interface ShopTree {
  categories: ShopCategorySummary[];
  departments: ShopDepartmentSummary[];
}

/** A catalogue page: the rows, the cursor for the next, and how many the whole query holds. */
export interface CataloguePage extends Page<ShopItem> {
  total: number;
}

export type ReviewSort = 'recent' | 'top';

export interface ReviewsQuery {
  sort?: ReviewSort;
  cursor?: string;
  limit?: number;
}

/** What the review form collects (RULES R15). */
export interface ReviewInput {
  rating: number;
  title?: string | null;
  body: string;
  /**
   * The photos, by the ids `uploadReviewPhoto` gave back, in order (D-130).
   * Left out, the photos stay as they were.
   */
  photos?: string[];
}

/** Reporting somebody else's review (D-140). */
export interface ReviewReportInput {
  reason: ReviewReportReason;
  note?: string | null;
}

/** Who to block, by what the app was shown (D-144). */
export interface BlockTarget {
  kind: BlockTargetKind;
  /** The review's or question's id, or the member's as a board gave it. */
  id: string;
}

/** Reporting a member's name or photo, or a product question (D-144). */
export interface MemberReportInput {
  kind: 'question' | 'member';
  id: string;
  reason: MemberReportReason;
  /** Where a member was seen, for the team. */
  where?: 'leaderboard' | 'challenge';
  note?: string | null;
}

/** One review photo on its way up: base64 without a `data:` prefix, as an avatar is sent. */
export interface ReviewPhotoUpload {
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  data: string;
}

/** Where the shop asks for its sponsored products (D-130): its front, a list, a search. */
export interface ShopAdsQuery {
  placement: 'shop' | 'browse' | 'search';
  department?: string;
  category?: string;
  q?: string;
}

export interface ShopApi {
  items(query?: ShopItemsQuery): Promise<CataloguePage>;
  /**
   * What the shop puts in front of this member (`GET /shop/suggestions`,
   * RULES R19): their own orders, saved items and coins. Never what they
   * already own, and what they cannot yet afford is sorted down rather
   * than hidden.
   */
  suggestions(): Promise<ShopSuggestions>;
  item(id: string): Promise<ShopItem>;
  /**
   * The shop's tree in one read (D-127): what each shelf holds — counts,
   * in-stock counts, subcategories — and the departments they hang under.
   * `departments` is empty from a server older than them.
   */
  categories(): Promise<ShopTree>;
  /** The till's rules — coin value, coin share, shipping — so prices are drawn the way they are charged. */
  config(): Promise<ShopConfig>;
  reviews(itemId: string, query?: ReviewsQuery): Promise<ReviewPage>;
  /** Creates or replaces the reader's own review of the item. */
  writeReview(itemId: string, input: ReviewInput): Promise<Review>;
  deleteReview(itemId: string): Promise<{ ok: boolean }>;
  /**
   * Reports somebody else's review (D-140): the reader never sees it again,
   * and the team looks at it on the panel. Reporting it twice is once.
   */
  reportReview(
    itemId: string,
    reviewId: string,
    input: ReviewReportInput,
  ): Promise<{ ok: boolean }>;
  /**
   * Everything a product page draws under the item (`GET
   * /shop/items/:id/related`, RULES R21): the parts in the order the panel
   * set, the offer and promotion banners aimed at it, and the similar /
   * bought-with / picked-for-you / recently-viewed shelves. Reading it is
   * also the member opening the page — that is what "Recently viewed" is.
   */
  related(itemId: string): Promise<ProductRelated>;
  /** A banner on a product page was tapped — or a sponsored product anywhere: counted, never refused. */
  tapBanner(bannerId: string): Promise<{ ok: boolean }>;
  /**
   * A product page's "Delivery details" (D-130): where it would go — the
   * address asked for, else the default — when it would arrive, who sells
   * it, returns and warranty.
   */
  delivery(itemId: string, addressId?: string | null): Promise<ProductDelivery>;
  /** The sponsored products for one place in the shop (D-130), and how they go in. */
  ads(query: ShopAdsQuery): Promise<ShopAds>;
  /** One photo for the reader's review, before the review is saved with it (D-130). */
  uploadReviewPhoto(
    itemId: string,
    photo: ReviewPhotoUpload,
  ): Promise<{ id: string; url: string }>;
  /**
   * Questions about a product (RULES R22): the answered ones, newest answer
   * first, and on the first page the reader's own still waiting or turned
   * down.
   */
  questions(
    itemId: string,
    query?: { cursor?: string; limit?: number },
  ): Promise<ShopQuestionPage>;
  /** Asks one; the team answers from the panel, and only then is it public. */
  askQuestion(itemId: string, question: string): Promise<ShopQuestion>;
  /** Takes the reader's own question down. */
  deleteQuestion(itemId: string, questionId: string): Promise<{ ok: boolean }>;
}

export interface WishlistApi {
  /** The saved items, newest save first, with stock and price as they are now. */
  list(): Promise<ShopItem[]>;
  ids(): Promise<string[]>;
  add(itemId: string): Promise<{ ok: boolean }>;
  remove(itemId: string): Promise<{ ok: boolean }>;
}

export interface CartApi {
  get(): Promise<Cart>;
  /** Sets a line's quantity — add, change, or remove at zero — and answers with the whole basket. */
  setLine(line: {
    itemId: string;
    quantity: number;
    size?: string | null;
    color?: string | null;
  }): Promise<Cart>;
  removeLine(
    itemId: string,
    size?: string | null,
    color?: string | null,
  ): Promise<Cart>;
  /**
   * Puts a coupon on the basket (RULES R16). Refused with the reason when
   * it does not apply now: `COUPON_INVALID`, `COUPON_EXPIRED`,
   * `COUPON_MIN_ORDER` (`details.minSubtotal`), `COUPON_ALREADY_USED`,
   * `COUPON_USED_UP`, `COUPONS_DISABLED`, `CART_EMPTY` (422).
   */
  applyCoupon(code: string): Promise<Cart>;
  removeCoupon(): Promise<Cart>;
  clear(): Promise<Cart>;
}

export interface CheckoutPayload {
  /** The lines to buy, or `fromCart` for the basket. */
  lines?: PurchaseLine[];
  fromCart?: boolean;
  addressId: string;
  /** The coins to put towards it; the quote said how many may, and how many must. */
  coins: number;
  /**
   * The coupon the quote showed applying — left out when it showed one not
   * applying, so the order is charged what was shown.
   */
  couponCode?: string;
  /** How it should be handed over (RULES R17); the saved preferences fill the rest. */
  delivery?: Partial<DeliveryPreferences>;
  /**
   * How the member chose to pay on the payment page (RULES R12). The server
   * checks it against the sums: `PAYMENT_METHOD_UNAVAILABLE` when the shop
   * does not take it, `PAYMENT_METHOD_MISMATCH` when the order is not the
   * shape that method pays for.
   */
  paymentMethod?: PaymentMethod;
  /** The step-up proof, when the server asked for one. */
  stepUpToken?: string;
}

export interface IdempotentOptions {
  /**
   * Sent as `Idempotency-Key` (BACKEND.md §3.6): the same key on a retry
   * replays the same order rather than placing a second one. One key per
   * attempt the user makes; a retry of that attempt reuses it.
   */
  idempotencyKey: string;
}

/** Kept under its old name for the stores that only cancel. */
export type RedeemOptions = IdempotentOptions;

/** What the gateway handed back once the user paid. */
export interface PaymentProof {
  providerPaymentId: string;
  signature?: string;
}

export interface CheckoutApi {
  /**
   * The till's arithmetic for some lines, with nothing placed. A coupon
   * that does not apply comes back with its `problem` rather than refused.
   */
  quote(
    lines: PurchaseLine[],
    coins: number | 'max',
    couponCode?: string | null,
  ): Promise<Quote>;
  /**
   * Places the order (RULES R2–R4, R11–R13). The errors a screen branches
   * on: `STEP_UP_REQUIRED` (403), `ADDRESS_REQUIRED` (422),
   * `COINS_OVER_LIMIT` (422, `details.coinsMax`), `COINS_UNDER_MINIMUM`
   * (422, `details.coinsMin`), `INSUFFICIENT_COINS` (422), `OUT_OF_STOCK`
   * (409), `SIZE_REQUIRED` / `QUANTITY_LIMIT` (422), `CART_EMPTY` (422),
   * and a coupon that stopped applying, `COUPON_*` (422).
   */
  place(
    payload: CheckoutPayload,
    options: IdempotentOptions,
  ): Promise<CheckoutResult>;
  /** Hands the server the gateway's proof; `PAYMENT_EXPIRED` / `ORDER_NOT_PENDING` (409) when too late. */
  pay(
    orderId: string,
    proof: PaymentProof,
    options: IdempotentOptions,
  ): Promise<{ order: Order; balance: number }>;
}

export interface OrderApi {
  /**
   * One page of orders, newest first, through one tab of the list. The tab
   * is the server's filter rather than a sieve over a page already in hand:
   * a member on "Cancelled" would otherwise scroll past months of
   * delivered orders to reach two.
   */
  list(cursor?: string, filter?: OrderFilter): Promise<Page<Order>>;
  get(id: string): Promise<Order>;
  /** How many orders the shop's header counts (RULES R7). */
  count(): Promise<number>;
  /** Idempotent: a second cancel returns the cancelled order unchanged. */
  cancel(
    id: string,
    options: IdempotentOptions,
  ): Promise<{ order: Order; balance: number }>;
  /**
   * Sends an order to another saved address, while the warehouse can still
   * honour it (`409 ORDER_ADDRESS_LOCKED` once it is packed).
   */
  changeAddress(id: string, addressId: string): Promise<Order>;
  /** Puts the order's lines back in the basket — the list's "Buy Again". */
  reorder(id: string, options: IdempotentOptions): Promise<ReorderResult>;
}

/** Everything but the id — what the form collects. */
export type AddressInput = Omit<Address, 'id'>;

export interface AddressApi {
  list(): Promise<Address[]>;
  create(input: AddressInput): Promise<Address>;
  update(id: string, patch: Partial<AddressInput>): Promise<Address>;
  setDefault(id: string): Promise<Address>;
  remove(id: string): Promise<{ ok: boolean }>;
  /** The member's delivery preferences (RULES R17): what the shipping page opens with. */
  deliveryPreferences(): Promise<DeliveryPreferences>;
  /** Saves them; WhatsApp updates come back off where they are not offered. */
  setDeliveryPreferences(
    patch: Partial<DeliveryPreferences>,
  ): Promise<DeliveryPreferences>;
}

export interface ReferralApi {
  /** Everything the Referral & Earn screen shows, in one call (RULES F6). */
  me(): Promise<ReferralProgram>;
  list(cursor?: string): Promise<Page<Referral>>;
  /**
   * Applies a friend's code (RULES F2) and answers with the refreshed
   * programme. The errors the claim card words: `REFERRAL_CODE_INVALID`
   * (404), `REFERRAL_SELF` (422), `REFERRAL_ALREADY_APPLIED` (409),
   * `REFERRAL_WINDOW_CLOSED` (422).
   */
  apply(code: string): Promise<ReferralProgram>;
}

/** A partial write: only the switches that changed travel (BACKEND §5). */
export type NotificationPreferencesPatch = {
  categories?: Partial<NotificationPreferences['categories']>;
  quietHours?: Partial<NotificationPreferences['quietHours']>;
  sms?: boolean;
  email?: boolean;
};

export interface NotificationPreferencesApi {
  get(): Promise<NotificationPreferences>;
  /** Merges the patch and answers with the whole record as the server now holds it. */
  update(patch: NotificationPreferencesPatch): Promise<NotificationPreferences>;
}

/**
 * The account's own surface: who the member is, what they have earned, what
 * they have chosen, and the two things only they can do — take their data
 * out and end the account (RULES P4–P8).
 */
export interface AccountApi {
  /** Everything the account screen draws, in one call. */
  profile(): Promise<ProfileSummary>;
  privacy(): Promise<PrivacySettings>;
  /** A patch of only what changed; answers with the whole record. */
  updatePrivacy(patch: Partial<PrivacySettings>): Promise<PrivacySettings>;
  /**
   * Changes the password and signs every other device out.
   * `PASSWORD_INCORRECT` / `PASSWORD_UNCHANGED` (422) are the two the form words.
   */
  changePassword(input: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ ok: boolean; signedOutSessions: number }>;
  /**
   * Starts a contact change: the password proves it is them, the challenge
   * that comes back goes to the **new** address, and only `verifyOtp` on it
   * moves the account.
   */
  changeEmail(input: {
    email: string;
    /** The account's proof (RULES O17): its password, or a fresh provider sign-in where it has none. */
    password?: string;
    apple?: AppleConfirmation;
    google?: { idToken: string };
    facebook?: FacebookProof;
  }): Promise<VerificationChallenge>;
  changePhone(input: {
    phone: string;
    password: string;
  }): Promise<VerificationChallenge>;
  /**
   * Asks, before Firebase is asked to send an SMS, whether this number may
   * go on this account (RULES O14): not someone else's, and the password
   * when it would replace the number on file. Throws the field errors.
   */
  checkPhone(input: {
    phone: string;
    password?: string;
  }): Promise<{ ok: true }>;
  /**
   * Hands the server the Firebase token that proves the number, and gets
   * the account back with the number on it, verified (RULES O14).
   */
  verifyPhone(input: { idToken: string; password?: string }): Promise<User>;
  /** The password and the Google, Apple and Facebook identities on the account (RULES O15, O18). */
  signInMethods(): Promise<SignInMethods>;
  /**
   * Connects the Google account a fresh ID token names. `IDENTITY_IN_USE` (409) when another account has it.
   *
   * Connecting and disconnecting (all but Apple's disconnect) answer
   * `STEP_UP_REQUIRED` (403) on a session not signed in within the last ten
   * minutes (RULES O22): pass the token a step-up code returns as
   * `stepUpToken` and send the same request again.
   */
  connectGoogle(idToken: string, stepUpToken?: string): Promise<SignInMethods>;
  /** Connects the Apple ID a fresh identity token names, with its nonce. */
  connectApple(
    payload: Omit<AppleSignInPayload, 'ifNew'>,
    stepUpToken?: string,
  ): Promise<SignInMethods>;
  /** Connects the Facebook account a fresh login names (RULES O18). */
  connectFacebook(
    proof: FacebookProof,
    stepUpToken?: string,
  ): Promise<SignInMethods>;
  /** Connects the identity an `IDENTITY_NOT_LINKED` link token holds. `IDENTITY_LINK_EXPIRED` (410) after 15 minutes. */
  connectIdentity(linkToken: string): Promise<SignInMethods>;
  /**
   * `LAST_SIGN_IN_METHOD` (409) when it is the only way in. Apple needs a
   * fresh Apple sign-in beside it, which the server revokes with (RULES O16).
   */
  disconnect(
    provider: SignInProvider,
    apple?: AppleConfirmation,
    stepUpToken?: string,
  ): Promise<SignInMethods>;
  sessions(): Promise<AccountSession[]>;
  /** Signs every device but this one out. */
  revokeOtherSessions(): Promise<{ signedOut: number }>;
  /** The whole account as JSON. `EXPORT_TOO_SOON` (429) carries `retryAfterSeconds`. */
  exportData(): Promise<Record<string, unknown>>;
  deletion(): Promise<AccountDeletion>;
  /**
   * Schedules it for the end of the grace window. The proof is the one
   * `deletion().confirmWith` names (RULES O16): the password, or a fresh
   * Apple, Google or Facebook sign-in — Apple's is also what revokes it.
   */
  scheduleDeletion(input: {
    password?: string;
    apple?: AppleConfirmation;
    google?: { idToken: string };
    facebook?: FacebookProof;
    reason?: string;
  }): Promise<AccountDeletion>;
  cancelDeletion(): Promise<AccountDeletion>;
  /** The members the reader has blocked (D-144), the latest first. */
  blocks(): Promise<BlockedMember[]>;
  /**
   * Blocks whoever is behind a review, an answered question or a place on
   * a board: their reviews, photos and questions leave this reader's
   * screens, and their name and photo leave the boards. Twice is once.
   */
  block(target: BlockTarget): Promise<BlockedMember>;
  /** By the block's own id, as `blocks()` gave it. */
  unblock(blockId: string): Promise<{ ok: boolean }>;
  /**
   * Reports a member's name or photo, or a product question, to the team —
   * it opens a support ticket the reader can follow. Twice while the first
   * is open is once.
   */
  reportMember(input: MemberReportInput): Promise<{ ok: boolean }>;
}

export interface SupportApi {
  /**
   * The help centre's front page: its rows with their counts, the ways to
   * reach a human, and the promise about answering. All of it the
   * server's, so support can reword a row or a commitment without an app
   * release (RULES P12).
   */
  home(): Promise<SupportHome>;
  /** The step-by-step guide behind the "App Guide" row. */
  guide(): Promise<AppGuide>;
  /** The help centre, searched by word and narrowed by category. */
  faqs(query?: {
    q?: string;
    category?: SupportCategory;
  }): Promise<SupportFaq[]>;
  tickets(): Promise<SupportTicket[]>;
  ticket(id: string): Promise<SupportTicket>;
  createTicket(input: {
    subject: string;
    category: SupportCategory;
    message: string;
  }): Promise<SupportTicket>;
  /** Adds to a thread support has not closed (`TICKET_CLOSED`, 409). */
  reply(id: string, message: string): Promise<SupportTicket>;
}

export interface AppApi {
  /** Version, update state, release notes and the legal links. */
  about(): Promise<AppAbout>;
  /**
   * What this build must do about its own version: nothing, a knock, or a
   * wall. Served to a build the API has already retired — it is how that
   * build learns what to tell its member — so it is never gated.
   */
  update(): Promise<AppUpdate>;
  /**
   * Which launcher icon to show (RULES DV13): the everyday one, and a
   * festive one when there is one. Public, like `update`.
   */
  icon(): Promise<AppIconDecision>;
  /**
   * Whether the app is in maintenance, and whether this caller carries on
   * through it (RULES DV14). Public and never gated, like `update`: a phone
   * on the maintenance screen asks this to learn when it is over.
   */
  status(): Promise<AppStatus>;
}

export interface StreakApi {
  /** Every figure the streak screen shows, worked out by the server (RULES §S). */
  get(): Promise<StreakSummary>;
  /**
   * Spends a freeze on today. Refused with `NO_FREEZES_LEFT` or
   * `STREAK_ALREADY_COVERED` (409), with nothing spent.
   */
  freeze(options: IdempotentOptions): Promise<StreakSummary>;
  /**
   * Bridges the last gap for coins — the debit and the days in one
   * transaction. Refused with `NOTHING_TO_RESTORE` or `INSUFFICIENT_COINS`
   * (422), with nothing charged.
   */
  restore(options: IdempotentOptions): Promise<StreakRestoreResult>;
  /**
   * The streak's record, newest first, back to the first day that ever
   * counted. Missed days are in it — the server fills the gaps rather than
   * leaving the app to infer them from the days it was not sent.
   */
  history(cursor?: string, limit?: number): Promise<StreakHistoryPage>;
  /**
   * One day of the streak in full (`YYYY-MM-DD`), opened from a cell of the
   * calendar or a row of the record: how the day went, the figures behind it,
   * and the days either side for paging.
   */
  day(date: string): Promise<StreakDayDetail>;
  /**
   * The day's own log, newest first, a page at a time. The cursor is an
   * offset into that one day — the server's, not a date.
   */
  dayEvents(
    date: string,
    cursor?: string,
    limit?: number,
  ): Promise<StreakDayEventsPage>;
}

export interface ChallengeApi {
  /**
   * The board for one day (`YYYY-MM-DD`): what is open on it with the
   * progress of the period it falls in (`startsAt: null`), then what opens
   * soon (`startsAt` set). Progress and completion are the server's (RULES
   * C3, C4) — there is nothing to report and nothing to claim.
   */
  board(date: string): Promise<Challenge[]>;
  /**
   * One challenge in full for a day — the board's row, the day's share of the
   * goal, the rule sheet the server enforces, the standings and the reward.
   * 404 for a challenge that has been retired from the catalogue.
   */
  detail(id: string, date: string): Promise<ChallengeDetail>;
  /** The achievement shelf, in the server's order, with what is unlocked. */
  achievements(): Promise<Achievement[]>;
  /**
   * One badge in full — what it takes, the member's own best against it,
   * what it pays and the rest of its family. 404 for a badge that is not in
   * the catalogue.
   */
  achievement(id: string): Promise<AchievementDetail>;
}

/** A page of the board. Both are clipped to the board's own size server-side. */
export interface LeaderboardPage {
  offset?: number;
  limit?: number;
}

export interface LeaderboardApi {
  /**
   * This week's board for the caller's country, and their place on it.
   *
   * Paged: the board is the top ⚙ `leaderboard.boardSize` places, and the
   * full-board screen asks for them a page at a time rather than taking
   * fifty rows to draw five.
   */
  board(page?: LeaderboardPage): Promise<LeaderboardBoard>;
  /** The caller's record over the weeks that have closed. */
  history(): Promise<LeaderboardHistory>;
  /** The prizes and how a place is won, worded from the server's rules. */
  rules(): Promise<LeaderboardRules>;
}

export interface HydrationDayTotal {
  date: string;
  consumedMl: number;
  goalMl: number;
}

export interface HydrationApi {
  /** Today's water in the user's zone. */
  today(): Promise<HydrationDay>;
  /**
   * Logs a drink. The id is the app's own: sending the same drink again —
   * a retry after a dropped connection — is the same glass, not a second.
   */
  log(entry: HydrationEntry, options: IdempotentOptions): Promise<HydrationDay>;
  /** Takes a logged drink back out. Answers the day it was on. */
  remove(id: string, options: IdempotentOptions): Promise<HydrationDay>;
  /** The habit figures (RULES Y4). */
  stats(): Promise<HydrationStats>;
  /** Per-day totals, every day present. */
  days(from: string, to: string): Promise<HydrationDayTotal[]>;
  /**
   * A span of days and what it came to (RULES Y4) — the history screen's
   * whole answer. The summary is the server's arithmetic, so the history
   * cannot disagree with the stats card above it.
   */
  history(from: string, to: string): Promise<HydrationHistory>;
  /** One past day's drinks — what a row of the history opens on. */
  day(date: string): Promise<HydrationDay>;
  /** The reminder plan; the default one until the user has changed it. */
  reminders(): Promise<HydrationReminderPlan>;
  /**
   * The sounds a reminder may arrive with. Listed by the server so the
   * picker cannot offer a sound a plan would be refused for.
   */
  reminderSounds(): Promise<ReminderSound[]>;
  /** Replaces the whole plan; answers it as stored. */
  saveReminders(
    plan: HydrationReminderPlan,
    options: IdempotentOptions,
  ): Promise<HydrationReminderPlan>;
}

export interface ContentApi {
  /** The day's tip for one place in the app — or, for `motivation`, the day's line. */
  tip(topic: ContentTopic): Promise<ContentTip>;
  /**
   * Every screen's invite card at once. One read for the whole app: the
   * cards turn over once a day, and a request per screen would be ten of
   * them saying the same thing.
   */
  referralCards(): Promise<ReferralCards>;
  /** This member's campaign banners — one per place at most, usually none (RULES M13). */
  campaignBanners(): Promise<CampaignBanners>;
  /** Home's blocks, top to bottom, and the heading over each titled one (RULES P23). */
  homeLayout(): Promise<AppHomeLayout>;
  /** The member tapped a banner's button or closed it; closed, it does not come back. */
  campaignBannerAction(
    id: string,
    action: 'tap' | 'dismiss',
  ): Promise<{ ok: boolean }>;
  /** What to show as the app opens — a cold start or a return after a while away (RULES M14). */
  popups(trigger: LaunchPopupTrigger): Promise<LaunchPopups>;
  /** It was put on screen, tapped, closed, or turned down for good. */
  popupAction(id: string, action: LaunchPopupAction): Promise<{ ok: boolean }>;
}

/** What `GET /foods/library` takes: a word to narrow by, and where the last page ended. */
export interface FoodLibraryQuery {
  q?: string;
  cursor?: string;
  limit?: number;
}

/** A food the member adds themselves (RULES N8). */
export interface CustomFoodInput {
  name: string;
  portion: string;
  emoji?: string;
  calories: number;
  proteinG?: number;
  carbsG?: number;
  fatsG?: number;
  fiberG?: number;
}

export interface NutritionProfilePatch {
  goals?: Partial<NutritionGoals>;
  preferences?: Partial<NutritionPreferences>;
  /** A plan from the library, or null to hand the choice back to the server (RULES N10). */
  selectedPlanId?: string | null;
}

export interface NutritionApi {
  /** The targets, the preferences and the chosen plan (RULES N4, N10). */
  profile(): Promise<NutritionProfile>;
  /** Changes them field by field; answers the whole profile as stored. */
  updateProfile(
    patch: NutritionProfilePatch,
    options: IdempotentOptions,
  ): Promise<NutritionProfile>;
  /** One day's food (`YYYY-MM-DD`). */
  day(date: string): Promise<NutritionDay>;
  /**
   * What to eat next, and why (`GET /nutrition/suggestions`, RULES N12).
   *
   * Read for the day it is asked about, because the answer is the gap
   * between that day's targets and what is already on it. Comes back with
   * a `note` and nothing else when there is nothing honest to suggest —
   * the day is full, or the library has nothing this member eats.
   */
  suggestions(date: string): Promise<FoodSuggestions>;
  /** What each day from `from` to `to` came to, every day present. */
  days(from: string, to: string): Promise<NutritionDayTotal[]>;
  /**
   * Logs a meal's foods. Each carries the app's own id: a retried save is
   * the same plate. Answers the day of the first food.
   */
  log(entries: FoodEntry[], options: IdempotentOptions): Promise<NutritionDay>;
  /** Takes a logged food back out; answers its day. */
  remove(id: string, options: IdempotentOptions): Promise<NutritionDay>;
  /** The library the user can see, by word prefix. */
  searchFoods(query: string): Promise<FoodItem[]>;
  /** The add-meal screen's shortcuts. */
  quickAddFoods(): Promise<FoodItem[]>;
  /** A page of the whole library, for the browse screen (RULES N8). */
  foodLibrary(query: FoodLibraryQuery): Promise<FoodLibraryPage>;
  /** A food of the member's own, kept for next time (RULES N8). */
  createCustomFood(input: CustomFoodInput): Promise<FoodItem>;
  /** The plan for a day — the chosen one, else one from the preferences (RULES N6, N7, N10). */
  plan(date: string): Promise<DietPlanDay>;
  /** A run of days' plans in brief. */
  planDays(from: string, to: string): Promise<DietPlanDaySummary[]>;
  /** The plans on offer, the ones that suit the user first (RULES N10). */
  dietPlans(): Promise<DietPlanSummary[]>;
  /** One plan with every day of it, so it can be read before it is chosen. */
  dietPlan(id: string): Promise<DietPlanDetail>;
}

export interface VitalsApi {
  /** The newest readings, of one kind or all, newest first. */
  list(query: {
    kind?: Exclude<VitalKind, 'bmi'>;
    limit?: number;
  }): Promise<VitalReading[]>;
  /** The newest of each kind, and the BMI derived from them (RULES V3). */
  latest(): Promise<VitalsLatest>;
  /**
   * Logs a reading under the app's own id — a retry is the same reading.
   * BMI is never entered (RULES V1); the server refuses it.
   */
  log(reading: VitalReading, options: IdempotentOptions): Promise<VitalReading>;
  remove(id: string, options: IdempotentOptions): Promise<{ ok: boolean }>;
  /** One number for how the user is doing, and what made it (RULES V8). */
  score(): Promise<HealthScore>;
}

export interface TelemetryApi {
  /**
   * A batch of what the member did (`POST /events`). The server takes it
   * and says how much it filed: a member who turned usage analytics off has
   * their rows dropped on arrival (RULES P7), which is not a failure and
   * must not be retried.
   */
  sendEvents(events: AnalyticsEvent[]): Promise<EventIntake>;
  /**
   * What this phone's OS currently lets the app do (RULES P14) — the whole
   * set, not a patch, so a permission the member revoked arrives as a
   * refusal rather than as a gap.
   */
  /**
   * What went wrong on this phone (`POST /me/errors`, RULES P17). Grouped
   * on arrival, so sending the same fault twice costs a count rather than a
   * row. Kept for a member with usage analytics off, unlike the trail.
   */
  reportErrors(errors: AppError[]): Promise<AppErrorIntake>;
  /**
   * Whether this install is working (`PUT /me/device-health`): the step
   * service, Health Connect's grants, the sync's state — the answer to "my
   * steps are not counting", which otherwise only exists on the phone.
   */
  reportDeviceHealth(report: DeviceHealthReport): Promise<DeviceHealthSnapshot>;
  reportPermissions(
    permissions: PermissionEntry[],
  ): Promise<PermissionSnapshot>;
  /** The same snapshot back, as the server holds it. */
  permissions(): Promise<PermissionSnapshot>;
  /**
   * A push arrived (`POST /me/push-ack`, RULES P17).
   *
   * The server knows only that a provider accepted the message. Whether it
   * reached the phone is the difference between "open the app yourself" and
   * "this is our bug", and nothing else in the system can tell the two
   * apart. Sent for every push the app sees, silent or not.
   */
  ackPush(ack: PushAck): Promise<PushAckResult>;
}
