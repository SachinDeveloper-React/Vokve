import { z } from 'zod';

/**
 * Domain models are defined as zod schemas first and the TypeScript types are
 * inferred from them. A single definition then covers both compile-time safety
 * and runtime validation of anything crossing the network boundary — an API
 * that quietly changes a field shows up as a caught parse error rather than an
 * `undefined` deep inside a screen.
 */

export const unitSystemSchema = z.enum(['metric', 'imperial']);
export type UnitSystem = z.infer<typeof unitSystemSchema>;

export const fitnessGoalSchema = z.enum([
  'lose_weight',
  'build_muscle',
  'gain_strength',
  'improve_endurance',
  'stay_active',
]);
export type FitnessGoal = z.infer<typeof fitnessGoalSchema>;

export const activityLevelSchema = z.enum([
  'sedentary',
  'light',
  'moderate',
  'active',
  'athlete',
]);
export type ActivityLevel = z.infer<typeof activityLevelSchema>;

/**
 * Deliberately not an open string: the value drives calorie and body-composition
 * estimates, so it has to be one the model can actually branch on. `other` is a
 * real option rather than a missing answer — it means the user told us their
 * gender is none of the two, and the estimator falls back to a neutral average.
 */
export const genderSchema = z.enum(['male', 'female', 'other']);
export type Gender = z.infer<typeof genderSchema>;

export const muscleGroupSchema = z.enum([
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'legs',
  'glutes',
  'core',
  'full_body',
  'cardio',
]);
export type MuscleGroup = z.infer<typeof muscleGroupSchema>;

export const equipmentSchema = z.enum([
  'none',
  'barbell',
  'dumbbell',
  'kettlebell',
  'machine',
  'cable',
  'band',
  'bodyweight',
]);
export type Equipment = z.infer<typeof equipmentSchema>;

export const exerciseSchema = z.object({
  id: z.string(),
  name: z.string(),
  muscleGroup: muscleGroupSchema,
  equipment: equipmentSchema,
  /** Present for cardio work, absent for lifts measured in reps. */
  isTimed: z.boolean().default(false),
  imageUrl: z.string().nullable().default(null),
});
export type Exercise = z.infer<typeof exerciseSchema>;

export const workoutSetSchema = z.object({
  id: z.string(),
  reps: z.number().int().nonnegative(),
  /** Stored in kilograms; converted for display when the user prefers lbs. */
  weightKg: z.number().nonnegative(),
  /** Rate of perceived exertion, 1-10. Null until the user records it. */
  rpe: z.number().min(1).max(10).nullable().default(null),
  durationSeconds: z.number().int().nonnegative().nullable().default(null),
  completed: z.boolean().default(false),
});
export type WorkoutSet = z.infer<typeof workoutSetSchema>;

export const workoutExerciseSchema = z.object({
  id: z.string(),
  exercise: exerciseSchema,
  sets: z.array(workoutSetSchema),
  restSeconds: z.number().int().nonnegative().default(90),
  notes: z.string().nullable().default(null),
});
export type WorkoutExercise = z.infer<typeof workoutExerciseSchema>;

export const workoutSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** ISO-8601. Null while the session is still in progress. */
  startedAt: z.string(),
  completedAt: z.string().nullable().default(null),
  exercises: z.array(workoutExerciseSchema),
  totalVolumeKg: z.number().nonnegative().default(0),
  caloriesBurned: z.number().nonnegative().default(0),
});
export type Workout = z.infer<typeof workoutSchema>;

export const workoutTemplateSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().default(''),
  estimatedMinutes: z.number().int().positive(),
  muscleGroups: z.array(muscleGroupSchema),
  exercises: z.array(exerciseSchema),
});
export type WorkoutTemplate = z.infer<typeof workoutTemplateSchema>;

/**
 * Where a day's steps came from. `device` is the phone's own step sensor,
 * counted by the app; the other two are a health store another app or a
 * watch wrote to.
 */
export const activitySourceSchema = z.enum([
  'device',
  'health_connect',
  'healthkit',
  'manual',
]);
export type ActivitySource = z.infer<typeof activitySourceSchema>;

export const dailyActivitySchema = z.object({
  /** ISO date, `YYYY-MM-DD`. */
  date: z.string(),
  steps: z.number().int().nonnegative().default(0),
  /** Steps that passed provenance + plausibility and may earn coins. */
  verifiedSteps: z.number().int().nonnegative().default(0),
  distanceKm: z.number().nonnegative().default(0),
  activeMinutes: z.number().int().nonnegative().default(0),
  caloriesBurned: z.number().nonnegative().default(0),
  workoutsCompleted: z.number().int().nonnegative().default(0),
  source: activitySourceSchema.nullable().default(null),
  verified: z.boolean().default(false),
  /**
   * Of `steps`, what the server holds from the phone that asked (D-134):
   * the rest is the user's other phones'. The phone shows the rest on top
   * of its own live count, so this is measured, never guessed from what the
   * phone thinks it sent. 0 when that phone sent nothing for the day; null
   * when the day keeps no per-phone record, and absent from a server that
   * does not say, or an answer no phone asked for (`/activity/range`).
   */
  ownSteps: z.number().int().nonnegative().nullable().optional(),
});
export type DailyActivity = z.infer<typeof dailyActivitySchema>;

/**
 * `POST /activity/ingest/nonce`: the value the next signed step snapshot
 * carries inside what it signs, so a snapshot cannot be sent twice. Single
 * use, and short-lived — taken right before the snapshot, never stored.
 */
export const ingestNonceSchema = z.object({
  nonce: z.string().min(1).max(512),
  /** ISO-8601. */
  expiresAt: z.string(),
});
export type IngestNonce = z.infer<typeof ingestNonceSchema>;

/** `POST /activity/ingest`: the day as the server holds it once the snapshot is in. */
export const stepIngestResultSchema = z.object({
  day: dailyActivitySchema,
  /** The server already had this exact snapshot; the answer is the first one's. */
  duplicate: z.boolean().default(false),
  /** Step coins this snapshot put in escrow. 0 while step coins are off. */
  coinsHeld: z.number().nonnegative().default(0),
  /** ISO-8601: when those coins are due out of escrow, or null. */
  releaseAfter: z.string().nullable().default(null),
  /** This snapshot took the day to the step goal and earned it for the streak. */
  streakEarned: z.boolean().default(false),
});
export type StepIngestResult = z.infer<typeof stepIngestResultSchema>;

/**
 * `GET /activity/config`: how the phone's step tracker is set up and when it
 * syncs — the server's to change without a release. The record types are
 * only those the app's manifest declares: a type the app has not declared
 * would make Health Connect refuse the whole permission sheet.
 */
export const activityConfigSchema = z.object({
  tracker: z.object({
    healthConnectReadTypes: z.array(z.enum(['steps', 'distance'])).min(1),
    /** The phone's own steps written into Health Connect (D-57). */
    healthConnectWriteEnabled: z.boolean(),
    /** A record per minute with steps, or one per day. */
    healthConnectWriteGranularity: z.enum(['day', 'minute']).catch('day'),
    healthConnectIgnoreManualEntries: z.boolean(),
    wearableTrust: z.enum(['metadata', 'catalog']).catch('catalog'),
    /** Apps trusted as a watch's relay on top of the tracker's own catalog. */
    wearableAllowlist: z.array(z.string()).default([]),
    gapRecovery: z
      .enum(['split', 'today', 'today_capped', 'drop'])
      .catch('split'),
    historyRetentionDays: z.number().int().positive(),
    motionWindowRetention: z.number().int().positive(),
    fraudDetection: z.object({
      enabled: z.boolean(),
      mode: z.enum(['flag', 'exclude']).catch('flag'),
    }),
    motionSampling: z.object({
      enabled: z.boolean(),
      windowSeconds: z.number().int().positive(),
      intervalMinutes: z.number().int().positive(),
    }),
    /**
     * Steps the hardware counter reported while Activity Recognition said
     * the phone was in a vehicle or on a bicycle are held back rather than
     * counted (tracker 2.9's `motionGate`; 2.8's held on the accelerometer
     * alone and lost real walks). Only `enabled` and `stillVariance` are
     * read from 2.9; the other thresholds are accepted and ignored.
     * Defaulted off rather than required, so an answer from a server that
     * does not know about the gate leaves counting exactly as it was.
     */
    motionGate: z
      .object({
        enabled: z.boolean(),
        windowSeconds: z.number().int().positive(),
        stillVariance: z.number().nonnegative(),
        minPeakRatio: z.number().nonnegative(),
        maxZeroCrossingRate: z.number().positive(),
        engageSeconds: z.number().int().nonnegative(),
      })
      .default({
        enabled: false,
        windowSeconds: 3,
        stillVariance: 0.02,
        minPeakRatio: 0.12,
        maxZeroCrossingRate: 9,
        engageSeconds: 2,
      }),
    /** Where Health Connect sends someone who asks why the app wants their steps. */
    privacyPolicyUrl: z.string(),
  }),
  sync: z.object({
    /** Minutes between syncs of today while the app is open. */
    intervalMinutes: z.number().positive(),
    /** The least seconds between two syncs of today nobody asked for. */
    minGapSeconds: z.number().nonnegative(),
    /** How many days back the server still takes. */
    maxAgeDays: z.number().int().positive(),
    /** The evidence each signed snapshot carries. */
    include: z.array(
      z.enum(['minutes', 'motionWindows', 'healthConnectRecords']),
    ),
    healthConnectRecordTypes: z.array(z.enum(['steps', 'distance'])),
  }),
  playIntegrity: z.object({
    /** Null while the server asks for no Play Integrity verdicts. */
    cloudProjectNumber: z.number().int().positive().nullable(),
  }),
});
export type ActivityConfig = z.infer<typeof activityConfigSchema>;

/**
 * `hour` is one day's 24 hours; `day` one point a day; `week` consecutive
 * seven-day blocks counted from `from` — from the 1st of a month, W1 to
 * W5; `month` calendar months.
 */
export const activityGranularitySchema = z.enum([
  'hour',
  'day',
  'week',
  'month',
]);
export type ActivityGranularity = z.infer<typeof activityGranularitySchema>;

export const activityRangePointSchema = z.object({
  /** `YYYY-MM-DD`, or `YYYY-MM-DDTHH:00` for an hour — local, inclusive. */
  start: z.string(),
  /** Inclusive, in the same form. */
  end: z.string(),
  steps: z.number().int().nonnegative(),
  verifiedSteps: z.number().int().nonnegative(),
});
export type ActivityRangePoint = z.infer<typeof activityRangePointSchema>;

/** `GET /activity/range`: a period's steps at one grain, with its totals. */
export const activityRangeSchema = z.object({
  from: z.string(),
  to: z.string(),
  granularity: activityGranularitySchema,
  points: z.array(activityRangePointSchema),
  totals: z.object({
    steps: z.number().int().nonnegative(),
    verifiedSteps: z.number().int().nonnegative(),
    distanceKm: z.number().nonnegative(),
    caloriesBurned: z.number().nonnegative(),
    activeMinutes: z.number().int().nonnegative(),
    /** Days with at least one step. */
    activeDays: z.number().int().nonnegative(),
  }),
  /** The day with the most steps in the range; null when none had any. */
  best: z
    .object({ date: z.string(), steps: z.number().int().nonnegative() })
    .nullable(),
});
export type ActivityRange = z.infer<typeof activityRangeSchema>;

/**
 * `GET /activity/goal`: the daily step goal — the user's own, the one the
 * server suggests, and the range a goal may be set in (D-55). The goal is
 * saved through `PUT /me/settings`, like every other setting.
 */
export const stepGoalSchema = z.object({
  /** The goal now, as `/me/settings` holds it. */
  goal: z.number().int().positive(),
  /**
   * The suggestion: a stretch past what the user walks now, up to where the
   * benefit levels off for their age and BMI — inside the range, on its
   * increment.
   */
  recommended: z.number().int().positive(),
  /** What the suggestion could be worked out from. */
  basedOn: z.object({
    /** There was a date of birth. */
    age: z.boolean(),
    /** There were a height and a weight. */
    bmi: z.boolean(),
    /** Enough recent days with steps; without them the profile's activity level stood in. */
    recentSteps: z.boolean(),
  }),
  /** The range a goal may be set in, and the step the screen moves by (⚙ `activity.goal`). */
  min: z.number().int().positive(),
  max: z.number().int().positive(),
  increment: z.number().int().positive(),
  /** ISO-8601: when the user last chose a goal; null while it is the one every account starts on. */
  chosenAt: z.string().nullable(),
});
export type StepGoal = z.infer<typeof stepGoalSchema>;

/**
 * What became of one Health Connect source on one phone's day:
 * `used` — it answered for the day; `lower` — trusted, and something else
 * counted more; `not_counted` — far above what the phone itself saw;
 * `unverified` — an app the server does not trust, shown but never paid;
 * `blocked` — known to fabricate steps; `not_computed` — typed-in steps
 * could not be told apart.
 */
export const stepSourceStatusSchema = z.enum([
  'used',
  'lower',
  'not_counted',
  'unverified',
  'blocked',
  'not_computed',
]);
export type StepSourceStatus = z.infer<typeof stepSourceStatusSchema>;

export const stepSourceRowSchema = z.object({
  packageName: z.string(),
  appName: z.string(),
  /** `watch`, `fitness_band`, `ring`, `phone`, `app`… — what wrote it. */
  kind: z.string(),
  isWearable: z.boolean(),
  /** Android's own step count, kept by Health Connect. */
  isPlatform: z.boolean(),
  /** Everything the app wrote for the day. */
  steps: z.number().int().nonnegative(),
  /** Typed in by hand; null when it could not be told apart. */
  manualSteps: z.number().int().nonnegative().nullable(),
  /** What could count, once typed-in steps are taken out. */
  countable: z.number().int().nonnegative().nullable(),
  /** `countable` against the phone's own count. */
  ratioToPhone: z.number().nonnegative().nullable(),
  status: stepSourceStatusSchema,
  /** One line on why, from the server. */
  note: z.string(),
});
export type StepSourceRow = z.infer<typeof stepSourceRowSchema>;

export const stepSourceDeviceSchema = z.object({
  deviceId: z.string(),
  /** "Pixel 8" — the phone as its maker names it. */
  name: z.string(),
  /** The phone asking. */
  isCurrent: z.boolean(),
  /** This phone's count is the one the day was decided on. */
  answeredForDay: z.boolean(),
  /** ISO-8601: when the server last heard from it about this day. */
  syncedAt: z.string().nullable(),
  /** The phone's own sensor, and what was taken off it before it competed. */
  phone: z.object({
    /** The phone's own sensor count, already without what a vehicle shook out of it. */
    counted: z.number().int().nonnegative(),
    /** Credited in one go after the phone had stopped counting. */
    recovered: z.number().int().nonnegative(),
    /** Flagged by the phone's own checks. */
    flagged: z.number().int().nonnegative(),
    /**
     * What the phone's own vehicle gate held back as a bus, a car or a bike
     * shaking it rather than steps. **Never part of `counted`** — unlike
     * `recovered` and `flagged`, which come off it — so the three do not
     * subtract the same way. 0 on a day the gate did not run.
     */
    gated: z.number().int().nonnegative().default(0),
    clean: z.number().int().nonnegative(),
  }),
  /** The best count this phone's evidence supports. */
  counted: z.number().int().nonnegative(),
  source: activitySourceSchema,
  verified: z.boolean(),
  /** One line on how Health Connect was read, or null when it was. */
  sourcesNote: z.string().nullable(),
  sources: z.array(stepSourceRowSchema),
  proof: z.object({
    /** The signing key was vouched for by the phone's secure hardware. */
    keyAttested: z.boolean().nullable(),
    /** Locked bootloader and the maker's own OS. */
    bootVerified: z.boolean().nullable(),
    /** The last Play Integrity verdict: `pass`, `fail`, `unavailable`… */
    playIntegrity: z.string().nullable(),
  }),
});
export type StepSourceDevice = z.infer<typeof stepSourceDeviceSchema>;

/**
 * `GET /activity/sources?date=`: where a day's steps came from and how the
 * server matched them — every phone, every Health Connect app, the raw
 * records it holds, and each upload. `checks` is the fraud layers' own view,
 * and only present where the server chooses to show it.
 */
export const stepSourcesReportSchema = z.object({
  date: z.string(),
  /** ISO-8601: when the day was last judged; null before its first upload. */
  scoredAt: z.string().nullable(),
  day: dailyActivitySchema,
  /** How the day's figure was reached, in plain words, from the server. */
  explanation: z.array(z.string()),
  devices: z.array(stepSourceDeviceSchema),
  /** The raw Health Connect records the server holds for the day, by app. */
  records: z.array(
    z.object({
      packageName: z.string(),
      appName: z.string(),
      records: z.number().int().nonnegative(),
      steps: z.number().int().nonnegative(),
      manualSteps: z.number().int().nonnegative(),
      unknownMethodSteps: z.number().int().nonnegative(),
    }),
  ),
  /** The day's uploads, newest first. */
  uploads: z.array(
    z.object({
      at: z.string(),
      deviceName: z.string(),
      phoneSteps: z.number().int().nonnegative(),
      shownSteps: z.number().int().nonnegative(),
      playIntegrity: z.string().nullable(),
    }),
  ),
  checks: z
    .object({
      plausibility: z.number().nullable(),
      layers: z.array(
        z.object({
          key: z.string(),
          name: z.string(),
          score: z.number().nullable(),
        }),
      ),
      flags: z.array(
        z.object({
          kind: z.string(),
          layer: z.string(),
          severity: z.enum(['hard', 'soft', 'info']).catch('info'),
          message: z.string(),
        }),
      ),
    })
    .nullable(),
});
export type StepSourcesReport = z.infer<typeof stepSourcesReportSchema>;

export const bodyMeasurementSchema = z.object({
  id: z.string(),
  recordedAt: z.string(),
  weightKg: z.number().positive(),
  bodyFatPercent: z.number().min(0).max(100).nullable().default(null),
});
export type BodyMeasurement = z.infer<typeof bodyMeasurementSchema>;

/**
 * Where a coin movement came from.
 *
 * An enum rather than free text: the source picks the icon and the wording a
 * ledger row is drawn with, so a typo would show up as a blank row at runtime
 * instead of as a type error here.
 */
export const coinSourceSchema = z.enum([
  'steps',
  'workout',
  'streak',
  'challenge',
  'referral',
  'purchase',
  'refund',
]);
export type CoinSource = z.infer<typeof coinSourceSchema>;

export const coinTransactionSchema = z.object({
  id: z.string(),
  title: z.string(),
  source: coinSourceSchema,
  /**
   * Signed: positive when coins were earned, negative when they were spent.
   * One signed number rather than an amount plus a direction flag, so a row
   * cannot claim to be a purchase worth +250.
   *
   * Decimal to three places (D-27): the server stores integer milli-coins and
   * exposes coins, so 0.095 per 100 steps is exact.
   */
  amount: z.number(),
  /** ISO-8601. When the coins were credited, which is not always what they are for. */
  createdAt: z.string(),
  /**
   * The day, or run of days, the coins are *for* — null for a row that is
   * not about a day (an order, a referral, a badge).
   *
   * `createdAt` is when the wallet moved, and for anything that reaches the
   * server late the two are days apart: a phone closes its day at local
   * midnight and uploads it the next morning, a watch backfills a
   * fortnight, a leaderboard week pays on the Monday after it. Without
   * this, one evening's history showed four "check completed" rows inside
   * two minutes with nothing saying they were four different days, and the
   * only reading left was that the same challenge had paid four times.
   *
   * `label` is the server's own line, so the member's history and the
   * operator's ledger cannot word the same row differently.
   */
  earnedFor: z
    .object({
      start: z.string(),
      end: z.string(),
      label: z.string(),
    })
    .nullable()
    .default(null),
});
export type CoinTransaction = z.infer<typeof coinTransactionSchema>;

/**
 * The shelf a thing sits on (RULES R9) — its slug.
 *
 * A string, not a closed enum. Shelves are rows in `shop_categories` that an
 * operator writes in the panel, so a build that has never heard of one still
 * parses every list holding it and draws it with the label and icon the
 * server sends. The four the shop opened with — what you wear, what you
 * train with, what you play with, and the small things that go with any of
 * them — are now simply the first four rows.
 */
export const shopCategorySchema = z.string().trim().min(1).max(40);
export type ShopCategory = z.infer<typeof shopCategorySchema>;

/**
 * The glyph a shelf is drawn with, as the operator picked it.
 *
 * Closed, because each key is an icon the app ships; a key this build does
 * not know falls back to the plain `category` tile rather than failing the
 * shelf — which is the whole point of the fallback, since the panel can
 * add a shelf to a phone that is already installed.
 */
export const shopCategoryIconSchema = z
  .enum([
    'shirt',
    'dumbbell',
    'trophy',
    'watch',
    'shoe',
    'bottle',
    'bag',
    'headphones',
    'heart',
    'gift',
    'tag',
    // The departments and the sports under them (D-127). A build older
    // than these draws the plain tile, which is what `.catch` is for.
    'man',
    'woman',
    'kid',
    'bike',
    'swim',
    'yoga',
    'ball',
    'mountain',
    'backpack',
    'medal',
    'category',
  ])
  .catch('category');
export type ShopCategoryIcon = z.infer<typeof shopCategoryIconSchema>;

/** How a catalogue list may be ordered. `popular` is the default everywhere. */
export const shopSortSchema = z.enum([
  'popular',
  'price_asc',
  'price_desc',
  'newest',
  'rating',
]);
export type ShopSort = z.infer<typeof shopSortSchema>;

/**
 * The flag a reward can carry on its card. An enum rather than a free string:
 * each one has its own colour on the card, and a label the server spelled
 * differently ("New" against "New Arrival") would otherwise fall through to
 * the default tint and quietly lose its meaning.
 */
export const shopBadgeSchema = z.enum([
  'bestseller',
  'popular',
  'new_arrival',
  'limited',
]);
export type ShopBadge = z.infer<typeof shopBadgeSchema>;

/** The star average and how many stars it rests on, as the catalogue carries them. */
export const ratingSummarySchema = z.object({
  /** 0 with no reviews; otherwise 1–5 to one decimal. */
  average: z.number().min(0).max(5),
  count: z.number().int().nonnegative(),
});
export type RatingSummary = z.infer<typeof ratingSummarySchema>;

/**
 * A colour an item comes in. The name is what a line and an order record
 * and what the packer reads; the hex only draws the swatch.
 */
export const shopColorSchema = z.object({
  name: z.string().min(1).max(24),
  hex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
export type ShopColor = z.infer<typeof shopColorSchema>;

/**
 * The glyph a fact about an item is drawn with. Closed so each has its own
 * icon on the page; a key this build does not know falls back to `info`
 * rather than failing the whole item.
 */
export const shopSpecIconSchema = z
  .enum([
    'category',
    'fabric',
    'material',
    'care',
    'fit',
    'sizes',
    'weight',
    'dimensions',
    'capacity',
    'warranty',
    'info',
  ])
  .catch('info');
export type ShopSpecIcon = z.infer<typeof shopSpecIconSchema>;

/** One labelled fact about an item: "Fabric · Dry Fit Polyester". */
export const shopSpecSchema = z.object({
  icon: shopSpecIconSchema,
  label: z.string().min(1).max(40),
  value: z.string().min(1).max(80),
});
export type ShopSpec = z.infer<typeof shopSpecSchema>;

/** The glyph a key feature is drawn with; unknown keys fall back to `check`. */
export const shopFeatureIconSchema = z
  .enum([
    'breathable',
    'lightweight',
    'stretch',
    'durable',
    'quick_dry',
    'grip',
    'cushioned',
    'waterproof',
    'insulated',
    'check',
  ])
  .catch('check');
export type ShopFeatureIcon = z.infer<typeof shopFeatureIconSchema>;

/** A selling point under "Key Features": a word, and a line under it. */
export const shopFeatureSchema = z.object({
  icon: shopFeatureIconSchema,
  title: z.string().min(1).max(24),
  caption: z.string().max(60).default(''),
});
export type ShopFeature = z.infer<typeof shopFeatureSchema>;

/**
 * How the shop takes payment (RULES R11), the server's call: coins alone,
 * money alone, or a split between them. A mode this build does not know
 * is drawn as a split, which shows both.
 */
export const paymentModeSchema = z
  .enum(['coins', 'money', 'mixed'])
  .catch('mixed');
export type PaymentMode = z.infer<typeof paymentModeSchema>;

/**
 * How an order's money is taken (RULES R12), and what the payment page
 * lists. `coins` takes the whole bill from the wallet; `coins_upi` takes
 * what coins the order allows and collects the rest through the gateway;
 * the other three are the gateway alone and name the tab its checkout
 * opens on, so a member who came to pay by UPI is not shown cards first.
 */
export const paymentMethodSchema = z.enum([
  'coins',
  'coins_upi',
  'upi',
  'card',
  'netbanking',
]);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

/** A product's warranty (D-130): "1 year manufacturer warranty", and what it covers. */
export const shopWarrantySchema = z.object({
  summary: z.string().min(1).max(80),
  details: z.string().max(1000).nullable().default(null),
});
export type ShopWarranty = z.infer<typeof shopWarrantySchema>;

/** The maker's side of a product page's "All details" (D-130). Every field may be null. */
export const shopManufacturerInfoSchema = z.object({
  /** Name and address of whoever made it. */
  manufacturer: z.string().max(300).nullable().default(null),
  packer: z.string().max(300).nullable().default(null),
  importer: z.string().max(300).nullable().default(null),
  countryOfOrigin: z.string().max(60).nullable().default(null),
  /** What it is, generically — "Running shoes", "Whey protein". */
  genericName: z.string().max(80).nullable().default(null),
  /** "1 pair", "1 kg", "500 ml". */
  netQuantity: z.string().max(60).nullable().default(null),
});
export type ShopManufacturerInfo = z.infer<typeof shopManufacturerInfoSchema>;

export const shopItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().default(''),
  /** The selling price, in paise (RULES R1, R11). */
  price: z.number().int().positive(),
  /** The list price it is struck through against, in paise; null when there is no discount. */
  mrp: z.number().int().positive().nullable().default(null),
  currency: z.string().length(3).default('INR'),
  /**
   * The most coins that may go towards one unit of this item (⚙
   * `commerce.coinShareMax` of the price, at ⚙ `commerce.coinValuePaise`
   * each) — what the card means by "or ₹349 + 150 coins". Computed by the
   * server so a share change is live on the next fetch. In a coins-only
   * shop it is the whole price in coins; in a money-only one, 0.
   */
  coinsMax: z.number().int().nonnegative(),
  /** The least coins one unit must take (⚙ `commerce.coinShareMin`); 0 when coins are optional. */
  coinsMin: z.number().int().nonnegative().default(0),
  /**
   * What one unit costs in coins alone: the price at ⚙
   * `commerce.coinValuePaise` a coin, rounded up — or the figure an
   * operator typed on the item, where they typed one, so a reward can cost
   * a round 2,000 coins rather than whatever its rupee price divides into.
   * The price a coins-only shop shows and a coins-only order charges.
   */
  coinPrice: z.number().int().nonnegative().default(0),
  /**
   * What saving up for one of these means, in coins (RULES R20): the coins
   * the till takes for one unit ordered on its own, at the most coins the
   * item allows — the delivery too where coins pay it (a coins-only item),
   * the coin share of the goods where it is part coins. The figure the goal
   * bars on the wishlist, the home screen and the product page fill
   * towards, the server's so they all agree with the checkout. 0 for an
   * item coins cannot go towards, which draws no bar.
   */
  coinGoal: z.number().int().nonnegative().default(0),
  /**
   * How this item may be bought (RULES R11): `coins` takes coins alone,
   * `money` takes no coins at all, and `mixed` takes the shop's share of
   * each. Resolved by the server — an item's own setting, or the shop's
   * ⚙ `commerce.paymentMode` where it has none — so the card, the basket
   * and the till all read one answer.
   */
  paymentMode: paymentModeSchema.default('mixed'),
  category: shopCategorySchema,
  /** Stands in for product art until the catalogue ships real images. */
  emoji: z.string().default('🎁'),
  /** Null when the item carries no flag. */
  badge: shopBadgeSchema.nullable().default(null),
  /** Surfaces the item under the shop's "Deals" filter. */
  isDeal: z.boolean().default(false),
  inStock: z.boolean().default(true),
  /** On the home shelf. A catalogue flag like `isDeal`, not a category. */
  featured: z.boolean().default(false),
  /**
   * A finer grouping inside the category — "T-shirts", "Rackets" — for the
   * chips on a category page. Null where the category is grouping enough.
   */
  subcategory: z.string().nullable().default(null),
  /**
   * The departments it is listed in — its own shelf's, then those of the
   * other places it is listed (D-127) — so a shelf the app already holds
   * can be narrowed to "Men" without asking again. Empty where its shelves
   * hang under no department.
   */
  departments: z.array(z.string()).default([]),
  /** Search words the title does not carry: "tee", "vest", "rope". */
  tags: z.array(z.string()).default([]),
  /** The sizes it comes in — clothes, mostly. Empty when it comes in one. */
  sizes: z.array(z.string()).default([]),
  rating: ratingSummarySchema,
  /**
   * Product photos, the cover first. Empty until the catalogue has them;
   * the page draws `emoji` in their place.
   */
  images: z.array(z.string().min(1)).default([]),
  /** A short line on a chip by the title — "Premium Quality". Null for none. */
  ribbon: z.string().max(32).nullable().default(null),
  /**
   * The colours it comes in; empty when it comes in one. A line names the
   * one chosen, the way it names a size.
   */
  colors: z.array(shopColorSchema).default([]),
  /** The fact or two that sit by the price: a tee's fabric, a kettlebell's weight. */
  highlights: z.array(shopSpecSchema).default([]),
  /** "Key Features": a few selling points, each with its own glyph. */
  features: z.array(shopFeatureSchema).default([]),
  /** "Product Information": the remaining facts, in the catalogue's order. */
  specs: z.array(shopSpecSchema).default([]),
  /**
   * The list price in coins, at the rate the coin price was worked out at
   * (D-130) — what a coins shop strikes through beside the price. Null
   * with no discount.
   */
  mrpCoins: z.number().int().positive().nullable().default(null),
  /**
   * Days after delivery it may be sent back (D-130): the product's own
   * figure or the shop's. 0 is "No return"; null is a server that does not
   * say, and draws nothing.
   */
  returnDays: z.number().int().nonnegative().nullable().default(null),
  /** Who sells it: the product's own seller, or the shop's. Null draws no seller row. */
  seller: z.string().nullable().default(null),
  /** The warranty in a line, and the terms under it; null for a product with none. */
  warranty: shopWarrantySchema.nullable().default(null),
  /**
   * Who made it, packed it and brought it in, where it comes from — the
   * facts Indian packaging law asks a seller to show (D-130). Null where
   * none is filled in; any one of them may be null on its own.
   */
  manufacturerInfo: shopManufacturerInfoSchema.nullable().default(null),
});
export type ShopItem = z.infer<typeof shopItemSchema>;

/** `GET /shop/categories`: what each shelf holds, for tiles and filters. */
export const shopCategorySummarySchema = z.object({
  category: shopCategorySchema,
  /**
   * What a member reads on the chip and the tile — "Clothes", not
   * `clothing`. The server's, because the shelf itself is the server's: a
   * label hardcoded in the app could not name a shelf added after release.
   */
  label: z.string().min(1).max(40).default(''),
  /** The glyph it is drawn with; unknown keys fall back to `category`. */
  icon: shopCategoryIconSchema.default('category'),
  /** Where it sits in the row and the grid, smallest first. */
  sort: z.number().int().default(0),
  /**
   * The department it hangs under (D-127) — a `department` of the list
   * beside this one — or null for a shelf nobody has placed yet, which the
   * app shows under "More" rather than hiding.
   */
  department: z.string().nullable().default(null),
  /** A square photo for its tile; null draws the icon. */
  imageUrl: z.string().nullable().default(null),
  /** Every active item on the shelf, counting the ones listed here from another. */
  count: z.number().int().nonnegative(),
  /** Of those, the ones that can be redeemed right now. */
  inStock: z.number().int().nonnegative(),
  /** The shelf's subcategories, with counts, in catalogue order. */
  subcategories: z.array(
    z.object({ name: z.string(), count: z.number().int().nonnegative() }),
  ),
});
export type ShopCategorySummary = z.infer<typeof shopCategorySummarySchema>;

/**
 * The top of the shop's tree (D-127): Men, Women, Kids, Sports. Sent beside
 * the shelves by `GET /shop/categories` (`departments`), so one read draws
 * the whole tree and a build that predates departments simply ignores them.
 * A department with nothing listed under it is left out.
 */
export const shopDepartmentSummarySchema = z.object({
  department: z.string().min(1).max(40),
  label: z.string().min(1).max(40),
  icon: shopCategoryIconSchema.default('category'),
  imageUrl: z.string().nullable().default(null),
  sort: z.number().int().default(0),
  /** Distinct active items listed anywhere under it. */
  count: z.number().int().nonnegative(),
  /** Its shelves' slugs, in the order they are drawn — only those with something on them. */
  categories: z.array(shopCategorySchema).default([]),
});
export type ShopDepartmentSummary = z.infer<typeof shopDepartmentSummarySchema>;

/**
 * `GET /shop/config`: the till's rules, so the app can draw a price split
 * and a shipping line before asking for a quote. Every value is a ⚙ the
 * server owns (RULES R11–R13); the app never hardcodes one.
 */
export const shopConfigSchema = z.object({
  currency: z.string().length(3),
  /** What one coin is worth at checkout, in paise. */
  coinValuePaise: z.number().int().positive(),
  /** How orders are paid; the two shares say what that means in practice. */
  paymentMode: paymentModeSchema.default('mixed'),
  /** The least of the goods coins must cover: 0 lets the member choose; 1 in a coins-only shop. */
  coinShareMin: z.number().min(0).max(1).default(0),
  /** The most of the goods total that coins may cover: 0.3 is 30%, 1 is all of it. */
  coinShareMax: z.number().min(0).max(1),
  shippingFeePaise: z.number().int().nonnegative(),
  /** Goods at or above this ship free; null means shipping is always charged. */
  freeShippingAbovePaise: z.number().int().nonnegative().nullable(),
  maxQuantityPerLine: z.number().int().positive(),
  /** Who collects the money; `mock` captures at once and exists only outside production. */
  paymentProvider: z.enum(['mock', 'razorpay']),
  /** The gateway's public key, for the app to open its checkout with; null for the mock. */
  paymentKeyId: z.string().nullable(),
  /**
   * The ways this shop takes money, in the order the payment page lists
   * them (⚙ `commerce.paymentMethods`, narrowed to what the mode and the
   * gateway actually allow). Empty is a shop that cannot be paid.
   */
  paymentMethods: z.array(paymentMethodSchema).default([]),
  /** Coins at or above this in one order ask for a code first (RULES O8). */
  stepUpThreshold: z.number().nonnegative(),
  /** How long delivery takes, as the product page words it. Null hides the row. */
  deliveryEstimate: z.string().max(60).nullable().default(null),
  /** The returns promise in one line, as the product page words it. Null hides the row. */
  returnPolicy: z.string().max(80).nullable().default(null),
  /** Whether the basket offers a coupon box (RULES R16). */
  couponsEnabled: z.boolean().default(false),
  /** The line under the delivery preferences — what the courier may do. Null hides it. */
  deliveryNotice: z.string().max(140).nullable().default(null),
  /**
   * Whether the shipping page offers "Notify me on WhatsApp" — only where
   * the server can actually deliver WhatsApp messages (RULES R17).
   */
  offersWhatsAppUpdates: z.boolean().default(false),
});
export type ShopConfig = z.infer<typeof shopConfigSchema>;

/** One thing in a basket or an order: which item, how many, which size and colour. */
export const purchaseLineSchema = z.object({
  itemId: z.string().min(1),
  quantity: z.number().int().min(1).max(10),
  /** One of the item's `sizes`, or null for an item that comes in one. */
  size: z.string().max(12).nullable().default(null),
  /** One of the item's `colors` by name, or null for an item that comes in one. */
  color: z.string().max(24).nullable().default(null),
});
export type PurchaseLine = z.infer<typeof purchaseLineSchema>;

/**
 * A coupon on a basket, a quote or an order (RULES R16): the code, its name
 * as the member reads it, and what it takes off the goods in paise.
 */
export const appliedCouponSchema = z.object({
  code: z.string(),
  title: z.string(),
  /** Paise off the goods; 0 while `problem` stands. */
  discount: z.number().int().nonnegative(),
  /**
   * Why it takes nothing off right now — "Add ₹200 more to use FIT50" — or
   * null when it applies. A basket keeps a coupon that stopped applying, so
   * it comes back when the basket qualifies again.
   */
  problem: z.string().nullable().default(null),
});
export type AppliedCoupon = z.infer<typeof appliedCouponSchema>;

/** An order in coins alone, row by row — what a coins-only shop draws. */
export const coinTotalsSchema = z.object({
  /**
   * The goods at their list prices in coins (D-130) — the same as `goods`
   * where nothing is discounted; the price breakdown's "MRP" row. 0 from a
   * server that does not say, which draws no MRP row.
   */
  mrp: z.number().int().nonnegative().default(0),
  /** The goods at their coin prices. */
  goods: z.number().int().nonnegative(),
  /** The coupon, in coins. */
  discount: z.number().int().nonnegative(),
  shipping: z.number().int().nonnegative(),
  /** Goods less the coupon, plus shipping: what the order takes. */
  total: z.number().int().nonnegative(),
});
export type CoinTotals = z.infer<typeof coinTotalsSchema>;

/**
 * The till's arithmetic for a set of lines (RULES R11–R13), every figure in
 * paise except the coins. The app draws this and never re-derives it: the
 * split between money and coins is the server's call, and a client that
 * summed its own would be one config change away from showing the wrong
 * total.
 */
export const quoteSchema = z.object({
  currency: z.string().length(3),
  lines: z.array(
    z.object({
      itemId: z.string(),
      title: z.string(),
      emoji: z.string(),
      /** The item's first picture, for the till's item rows; null falls back to the emoji. */
      image: z.string().nullable().default(null),
      quantity: z.number().int().positive(),
      size: z.string().nullable(),
      color: z.string().nullable().default(null),
      /** Per unit, in paise. */
      price: z.number().int().positive(),
      mrp: z.number().int().positive().nullable(),
      lineTotal: z.number().int().positive(),
      /** One unit, and the line, in coins alone — what a coins-only shop shows. */
      coinPrice: z.number().int().nonnegative().default(0),
      lineCoins: z.number().int().nonnegative().default(0),
      /**
       * How this line is actually being paid for, at `coinsApplied`
       * (RULES R11): the coins that go to it, what they are worth in
       * paise, and the money left on its goods. The server splits it —
       * the app never divides a total by hand — so a member, and support,
       * can see what each product cost in each currency.
       *
       * Delivery belongs to the order, not to a line, so these cover the
       * goods alone; `payable` remains the order's money figure.
       */
      coinsUsed: z.number().int().nonnegative().default(0),
      coinsValue: z.number().int().nonnegative().default(0),
      moneyPaid: z.number().int().nonnegative().default(0),
      /** How this line may be bought — its item's own mode (RULES R11). */
      paymentMode: paymentModeSchema.default('mixed'),
      inStock: z.boolean(),
    }),
  ),
  /** How this order is paid (⚙ `commerce.paymentMode`). */
  paymentMode: paymentModeSchema.default('mixed'),
  /** The lines at list price, before any discount. */
  mrpTotal: z.number().int().nonnegative(),
  /** How much the selling prices are under the list prices. */
  discount: z.number().int().nonnegative(),
  /** The goods at selling price. */
  subtotal: z.number().int().nonnegative(),
  /** The coupon asked for, and what it takes off the goods; null for none. */
  coupon: appliedCouponSchema.nullable().default(null),
  shipping: z.number().int().nonnegative(),
  /** The goods less the coupon, plus shipping, before coins. */
  total: z.number().int().nonnegative(),
  /** What one coin is worth here, in paise. */
  coinValuePaise: z.number().int().positive(),
  /** The most coins this order may take: the share cap, then the wallet. */
  coinsMax: z.number().int().nonnegative(),
  /**
   * The least coins this order must take: the share floor, and in a
   * coins-only shop all of it. Not clamped to the wallet — see `coinsShort`.
   */
  coinsMin: z.number().int().nonnegative().default(0),
  /** How many coins the wallet lacks for `coinsMin`; above 0, the order cannot be placed. */
  coinsShort: z.number().int().nonnegative().default(0),
  /** The coins the quote was asked for, kept between `coinsMin` and `coinsMax`. */
  coinsApplied: z.number().int().nonnegative(),
  /** What those coins are worth, in paise. */
  coinsValue: z.number().int().nonnegative(),
  /** What is left to pay in money. Zero means no payment step. */
  payable: z.number().int().nonnegative(),
  /**
   * The ways this order can be paid (RULES R12): the shop's menu, kept to
   * the ones its sums allow. The payment page lists exactly these — an
   * order of coins-only goods offers nothing but `coins`.
   */
  paymentMethods: z.array(paymentMethodSchema).default([]),
  /** The order in coins alone, row by row, in a coins-only shop; null otherwise. */
  inCoins: coinTotalsSchema.nullable().default(null),
});
export type Quote = z.infer<typeof quoteSchema>;

/** A basket line with the item it points at, as the cart screen draws it. */
export const cartLineSchema = z.object({
  item: shopItemSchema,
  quantity: z.number().int().positive(),
  size: z.string().nullable(),
  color: z.string().nullable().default(null),
  /** ISO-8601. */
  addedAt: z.string(),
});
export type CartLine = z.infer<typeof cartLineSchema>;

/**
 * The basket (RULES R14): the lines with their items, and a quote for them
 * at the most coins the wallet allows, so the cart can show what checking
 * out would cost before the checkout is opened.
 */
export const cartSchema = z.object({
  lines: z.array(cartLineSchema),
  /** Units across every line — the badge on the cart icon. */
  count: z.number().int().nonnegative(),
  quote: quoteSchema,
});
export type Cart = z.infer<typeof cartSchema>;

/**
 * A photo with a review (D-130). Everybody sees the approved ones; the
 * writer also sees their own while it waits (`pending`) or after it was
 * not published (`rejected`).
 */
export const reviewPhotoSchema = z.object({
  id: z.string(),
  url: z.string(),
  status: z.enum(['approved', 'pending', 'rejected']).catch('approved'),
});
export type ReviewPhoto = z.infer<typeof reviewPhotoSchema>;

/** A review as the product page shows it (RULES R15). */
export const reviewSchema = z.object({
  id: z.string(),
  itemId: z.string(),
  /** 1–5. */
  rating: z.number().int().min(1).max(5),
  title: z.string().max(80).nullable().default(null),
  body: z.string().min(1).max(1000),
  /** The reviewer's first name, or "A VOKVE member" — never the account itself. */
  authorName: z.string(),
  /** They bought it here: an order of theirs holds the item. */
  verified: z.boolean(),
  /** The reader wrote this one — it gets an Edit rather than a byline. */
  mine: z.boolean(),
  /** Photos with it, in the order they were added (D-130). */
  photos: z.array(reviewPhotoSchema).default([]),
  /** ISO-8601. */
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Review = z.infer<typeof reviewSchema>;

/**
 * Why a member reports somebody else's review (D-140). The app offers these
 * and nothing else; `note` carries anything more they want to say.
 */
export const reviewReportReasonSchema = z.enum(['offensive', 'spam', 'personal_info', 'not_about_product', 'other']);
export type ReviewReportReason = z.infer<typeof reviewReportReasonSchema>;

/**
 * Blocking another member (D-144). The app names who by what it was shown —
 * a review, an answered question, or a place on a leaderboard or a
 * challenge — and gets back the block's own id, never the member's.
 */
export const blockTargetKindSchema = z.enum(['review', 'question', 'member']);
export type BlockTargetKind = z.infer<typeof blockTargetKindSchema>;

export const blockedMemberSchema = z.object({
  /** The block's id, for unblocking. */
  id: z.string(),
  /** "Rahul V." — how public lists name anyone. */
  name: z.string(),
  avatarUrl: z.string().nullable().default(null),
  /** ISO-8601. */
  blockedAt: z.string(),
});
export type BlockedMember = z.infer<typeof blockedMemberSchema>;

/** Why a member's name or photo, or a product question, is reported (D-144). */
export const memberReportReasonSchema = z.enum(['offensive', 'spam', 'personal_info', 'other']);
export type MemberReportReason = z.infer<typeof memberReportReasonSchema>;

export const reviewSummarySchema = ratingSummarySchema.extend({
  /** How many reviews gave one star, two, … five — in that order. */
  histogram: z.array(z.number().int().nonnegative()).length(5),
});
export type ReviewSummary = z.infer<typeof reviewSummarySchema>;

/** `GET /shop/items/:id/reviews`: a page, the totals, and the reader's own if there is one. */
export const reviewPageSchema = z.object({
  data: z.array(reviewSchema),
  nextCursor: z.string().nullable(),
  summary: reviewSummarySchema,
  mine: reviewSchema.nullable(),
  /** The newest published photos across the item's reviews — the "Customer photos" strip (D-130). */
  photos: z.array(z.object({ url: z.string(), reviewId: z.string() })).default([]),
  /** Every published photo on the item. */
  photoCount: z.number().int().nonnegative().default(0),
  /** What the write page may attach (⚙ `productPage.reviewPhoto*`). */
  photoRules: z
    .object({
      max: z.number().int().nonnegative(),
      maxKb: z.number().int().positive(),
      /** The team approves photos before anybody else sees them. */
      needsApproval: z.boolean(),
    })
    .default({ max: 0, maxKb: 1024, needsApproval: true }),
});
export type ReviewPage = z.infer<typeof reviewPageSchema>;

// ─── The product page (RULES R21, D-128) ───────────────────────────────────

/**
 * The parts of a product page under the photos, the price and the size
 * picker, each one a thing the app knows how to draw. The order, the
 * switches and the headings are ⚙ `productPage.sections`, set on the
 * panel's Product page — no release moves a part.
 */
export const PRODUCT_PAGE_SECTION_IDS = [
  'offers',
  'delivery',
  'details',
  'priceDetails',
  'similar',
  'ads',
  'reviews',
  'questions',
  'promotions',
  'moreForYou',
  'recommended',
  'recentlyViewed',
] as const;
export const productPageSectionIdSchema = z.enum(PRODUCT_PAGE_SECTION_IDS);
export type ProductPageSectionId = z.infer<typeof productPageSectionIdSchema>;

/** The parts drawn under a heading the operator words; the banner rows carry none. */
export const PRODUCT_PAGE_TITLED_SECTIONS: readonly ProductPageSectionId[] = [
  'delivery',
  'details',
  'priceDetails',
  'similar',
  'reviews',
  'questions',
  'moreForYou',
  'recommended',
  'recentlyViewed',
];

/** One part of the page, in the order it is drawn. `id` is a plain string so a newer part is skipped, not fatal. */
export const productPageSectionSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
});
export type ProductPageSection = z.infer<typeof productPageSectionSchema>;

/**
 * A banner on a product page: an offer (a deal, a coupon) or a promotion
 * (a collection, a launch). A picture, or words on a coloured card when
 * there is none. `link` is a tap link (RULES M10), `product:<id>`,
 * `category:<slug>`, `department:<slug>` or an https address.
 */
export const shopBannerSchema = z.object({
  id: z.string(),
  kind: z.enum(['offer', 'promotion']),
  imageUrl: z.string().nullable(),
  title: z.string().nullable(),
  subtitle: z.string().nullable(),
  ctaLabel: z.string().nullable(),
  /** Shown on an offer as "Use code …". */
  couponCode: z.string().nullable(),
  link: z.string().nullable(),
  /** The card's colour when there is no picture. */
  tone: z.enum(['brand', 'accent', 'success', 'dark']).default('brand'),
});
export type ShopBanner = z.infer<typeof shopBannerSchema>;

/**
 * A sponsored product (D-130): an ad between the shop's rows, every few
 * products in a list, or on a product page. A picture where the panel gave
 * one; otherwise the advertised product drawn as its own ad, from `item`
 * as it is now; otherwise words on a coloured card. `link` is a tap link
 * as a banner's is — an ad for a product opens that product.
 */
export const shopAdSchema = z.object({
  id: z.string(),
  imageUrl: z.string().nullable(),
  title: z.string().nullable(),
  subtitle: z.string().nullable(),
  ctaLabel: z.string().nullable(),
  link: z.string().nullable(),
  tone: z.enum(['brand', 'accent', 'success', 'dark']).default('brand'),
  /** The product it advertises, live — price, stock, photo. Null for an ad for no one product. */
  item: shopItemSchema.nullable().default(null),
});
export type ShopAd = z.infer<typeof shopAdSchema>;

/** Where an ad is shown: the shop's front, a list, a search, a product page. */
export type ShopAdPlacement = 'shop' | 'browse' | 'search' | 'product';

/**
 * `GET /shop/ads`: the ads for one place, in the order they go in, and how
 * they go in (⚙ `shopAds`). Empty when ads are off or none is live.
 */
export const shopAdsSchema = z.object({
  ads: z.array(shopAdSchema),
  /** The tag on every ad — "Sponsored". */
  label: z.string(),
  /** A list shows this many products between two ads. */
  every: z.number().int().positive(),
  /** Seconds an ad stays before a row slides on; 0 leaves it to the thumb. */
  seconds: z.number().int().nonnegative(),
});
export type ShopAds = z.infer<typeof shopAdsSchema>;

/**
 * `GET /shop/items/:id/related`: everything a product page draws below the
 * item itself, in one answer — the layout, the two banner rows and the four
 * shelves. A shelf with nothing on it comes back empty and is not drawn.
 */
export const productRelatedSchema = z.object({
  sections: z.array(productPageSectionSchema),
  /** Seconds a banner stays before the row moves on; 0 leaves it to the thumb. */
  bannerSeconds: z.number().int().nonnegative(),
  offers: z.array(shopBannerSchema),
  promotions: z.array(shopBannerSchema),
  /** Same subcategory, then shelf, then department; close in price. */
  similar: z.array(shopItemSchema),
  /** Bought in the same orders as this one, then the department's best sellers. */
  moreForYou: z.array(shopItemSchema),
  /** Picked for this member (RULES R19). */
  recommended: z.array(shopItemSchema),
  /** What this member opened lately, newest first, this item left out. */
  recentlyViewed: z.array(shopItemSchema),
  /** How many questions and reviews the page shows before "See all". */
  questionsShown: z.number().int().nonnegative(),
  reviewsShown: z.number().int().nonnegative(),
  /** The sponsored products aimed at this one (D-130), for the page's ad part. */
  ads: z.array(shopAdSchema).default([]),
  /** The tag on them — "Sponsored". */
  adLabel: z.string().default('Sponsored'),
});
export type ProductRelated = z.infer<typeof productRelatedSchema>;

/**
 * A question about a product and the shop's answer (RULES R22). Only
 * answered ones are public; the asker also sees their own while it waits,
 * or that it was not published.
 */
export const shopQuestionSchema = z.object({
  id: z.string(),
  itemId: z.string(),
  question: z.string(),
  /** The asker's first name, or "A VOKVE member". */
  authorName: z.string(),
  /** ISO-8601. */
  askedAt: z.string(),
  answer: z.string().nullable(),
  /** Who answered — "VOKVE team" unless the panel says otherwise. */
  answeredBy: z.string().nullable(),
  answeredAt: z.string().nullable(),
  status: z.enum(['pending', 'answered', 'rejected']),
  /** The reader asked it. */
  mine: z.boolean(),
  /**
   * A member asked it, so it can be reported and its asker blocked
   * (D-144). False for a Q&A the team added itself; missing from an
   * older server, read as true.
   */
  byMember: z.boolean().optional(),
});
export type ShopQuestion = z.infer<typeof shopQuestionSchema>;

/** `GET /shop/items/:id/questions`: the reader's own first, then the answered ones. */
export const shopQuestionPageSchema = z.object({
  data: z.array(shopQuestionSchema),
  nextCursor: z.string().nullable(),
  /** Answered questions on the item. */
  total: z.number().int().nonnegative(),
});
export type ShopQuestionPage = z.infer<typeof shopQuestionPageSchema>;

/**
 * Where a reward is sent (RULES R4). Indian addressing — a state and a
 * six-digit PIN — because that is where the shop ships; `country` is carried
 * so the form can grow without a migration. Soft-deleted rather than removed:
 * an order keeps a snapshot, but the row it came from should still resolve.
 */
export const addressSchema = z.object({
  id: z.string(),
  /** "Home", "Office" — what the picker shows first. */
  label: z.string().min(1).max(30),
  name: z.string().min(1).max(80),
  /** E.164, for the courier. */
  phone: z.string().min(8).max(20),
  line1: z.string().min(1).max(120),
  line2: z.string().max(120).default(''),
  city: z.string().min(1).max(60),
  state: z.string().min(1).max(60),
  postalCode: z.string().min(3).max(12),
  country: z.string().length(2).default('IN'),
  isDefault: z.boolean().default(false),
});
export type Address = z.infer<typeof addressSchema>;

/**
 * An order's life (RULES R5): `pending_payment → placed → confirmed →
 * shipped → delivered`; `pending_payment | placed | confirmed → cancelled`;
 * `delivered → refunded` by an admin. An order that needs no money —
 * coins covered it — is born `placed`. Closed, like every enum: a new
 * state ships behind a client release.
 */
export const orderStatusSchema = z.enum([
  'pending_payment',
  'placed',
  'confirmed',
  'shipped',
  'delivered',
  'cancelled',
  'refunded',
]);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

/**
 * How a member wants an order handed over (RULES R17): a line for the
 * courier, and two switches. Kept as the member's defaults
 * (`GET/PUT /me/delivery-preferences`) and copied onto every order.
 */
export const deliveryPreferencesSchema = z.object({
  /** For the courier — "Leave at the gate". Empty for none. */
  instructions: z.string().max(120).default(''),
  /** Updates on the order by WhatsApp, to the account's phone. */
  whatsappUpdates: z.boolean().default(false),
  /** The courier may leave it at the door rather than hand it over. */
  leaveAtDoor: z.boolean().default(false),
});
export type DeliveryPreferences = z.infer<typeof deliveryPreferencesSchema>;

export const orderItemSchema = z.object({
  itemId: z.string(),
  title: z.string(),
  emoji: z.string().default('🎁'),
  /** The item's picture as it was; null falls back to the emoji. */
  image: z.string().nullable().default(null),
  /** What one unit cost in coins alone — what a coins order's rows read. */
  coinPrice: z.number().int().nonnegative().default(0),
  quantity: z.number().int().positive(),
  size: z.string().nullable().default(null),
  color: z.string().nullable().default(null),
  /** Per unit, in paise, at the time of the order — a later price change does not rewrite history. */
  price: z.number().int().positive(),
  mrp: z.number().int().positive().nullable().default(null),
  /**
   * What this line was actually paid with (RULES R11), snapshotted when
   * the order was placed: the coins that went to it, what they were worth
   * in paise, and the money on its goods. The three are the answer to
   * "what did this product cost me", which an order-level total cannot
   * give for a basket of several things.
   *
   * Delivery is the order's, not a line's: in a coins-only order the
   * delivery coins are `inCoins.shipping`, and in any other the delivery
   * money is `shipping`.
   */
  coinsUsed: z.number().int().nonnegative().default(0),
  coinsValue: z.number().int().nonnegative().default(0),
  moneyPaid: z.number().int().nonnegative().default(0),
});
export type OrderItem = z.infer<typeof orderItemSchema>;

/** Where the money stands (RULES R12). */
export const paymentStatusSchema = z.enum([
  /** Coins covered the whole order; there was nothing to collect. */
  'not_required',
  'pending',
  'paid',
  'failed',
  /** The money was sent back after a cancellation. */
  'refunded',
]);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export const orderPaymentSchema = z.object({
  provider: z.enum(['mock', 'razorpay']).nullable(),
  /** What the member chose to pay it with; null on orders placed before the page existed. */
  method: paymentMethodSchema.nullable().default(null),
  status: paymentStatusSchema,
  /** In paise — what the gateway was asked to collect. */
  amount: z.number().int().nonnegative(),
  currency: z.string().length(3),
  /** The gateway's own order id, for the app to open its checkout with. */
  providerOrderId: z.string().nullable(),
  /** ISO-8601, once captured. */
  paidAt: z.string().nullable(),
  /** ISO-8601: an unpaid order is released after this (⚙ `commerce.paymentWindowMinutes`). */
  expiresAt: z.string().nullable(),
});
export type OrderPayment = z.infer<typeof orderPaymentSchema>;

/** When the courier should have it, as the order promised at the time. */
export const deliveryWindowSchema = z.object({
  /** ISO-8601 dates, both ends inclusive — "23 – 26 Sep". */
  from: z.string(),
  to: z.string(),
});
export type DeliveryWindow = z.infer<typeof deliveryWindowSchema>;

/**
 * `GET /shop/items/:id/delivery`: the product page's "Delivery details"
 * (D-130) for one address — the one asked for, or the member's default.
 * Every promise on it is the server's: the window is the one an order to
 * that address would be placed with today.
 */
export const productDeliverySchema = z.object({
  /** Where it would go; null for a member with no address yet. */
  address: addressSchema.nullable(),
  /** When it would arrive, both ends inclusive; null where the shop states no window. */
  window: deliveryWindowSchema.nullable(),
  /** The delivery zone that window comes from — "Metro cities"; null for the shop-wide one. */
  zone: z.string().nullable().default(null),
  seller: z.object({ name: z.string(), note: z.string().nullable() }).nullable(),
  /**
   * Whether it may be sent back: `days` after delivery, 0 for "No return",
   * and the line that explains it.
   */
  returns: z.object({
    days: z.number().int().nonnegative(),
    note: z.string().nullable(),
  }),
  warranty: shopWarrantySchema.nullable(),
});
export type ProductDelivery = z.infer<typeof productDeliverySchema>;

/** Where an order's news is sent, as the server can actually send it. */
export const trackingChannelSchema = z.enum(['email', 'sms', 'whatsapp']);
export type TrackingChannel = z.infer<typeof trackingChannelSchema>;

/**
 * One stop on an order's journey, as the order page's timeline draws it
 * (RULES R5): the state it stands for, what the member reads, and when it
 * happened — null for a stop still ahead.
 *
 * The server keeps every transition as an event on the order, so this is
 * the only place the app can learn *when* a parcel was packed. A stop with
 * no time yet is still listed, because a timeline that showed only what
 * has happened would never say what is left.
 */
export const orderTimelineEntrySchema = z.object({
  status: orderStatusSchema,
  /** "Packed", not "confirmed": the warehouse word, not ours. */
  title: z.string(),
  /** ISO-8601 of the moment it happened; null for a stop still ahead. */
  at: z.string().nullable(),
  /** Whether the order has made this stop. */
  done: z.boolean(),
});
export type OrderTimelineEntry = z.infer<typeof orderTimelineEntrySchema>;

/**
 * What may still be sent back, and by when (⚙ `commerce.returnWindowDays`).
 * It is a promise, so it is the server's to make and the app only reads it;
 * null where the shop takes no returns.
 */
export const orderReturnsSchema = z.object({
  /** Whether this order is still inside its window. */
  eligible: z.boolean(),
  windowDays: z.number().int().nonnegative(),
  /** ISO-8601 of the last day it may be sent back; null until it is delivered. */
  until: z.string().nullable().default(null),
  /** The promise in one line — "Easy returns within 7 days (as per policy)." */
  note: z.string(),
});
export type OrderReturns = z.infer<typeof orderReturnsSchema>;

/**
 * The tabs the orders list is read through. A grouping, not a state:
 * `processing` is everything between placed and packed, and `cancelled`
 * holds refunds too, because a member looking for an order that never
 * arrived looks in one place for it. Closed, like every enum: a new tab
 * ships behind a client release.
 */
export const orderFilterSchema = z.enum([
  'all',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
]);
export type OrderFilter = z.infer<typeof orderFilterSchema>;

export const orderSchema = z.object({
  id: z.string(),
  /**
   * The reference a member reads out to support — `VKV2609191234`. The id
   * is still what everything keys on; this is for human beings.
   */
  number: z.string(),
  status: orderStatusSchema,
  items: z.array(orderItemSchema).min(1),
  currency: z.string().length(3),
  /** The goods at selling price, in paise. */
  subtotal: z.number().int().nonnegative(),
  /** How far under list price the goods were, in paise. */
  discount: z.number().int().nonnegative(),
  shipping: z.number().int().nonnegative(),
  /** The coupon it was placed with; null for none. */
  coupon: appliedCouponSchema.omit({ problem: true }).nullable().default(null),
  /** The goods less the coupon, plus shipping, before coins. */
  total: z.number().int().nonnegative(),
  /** The order in coins alone, when it was placed in a coins-only shop; null otherwise. */
  inCoins: coinTotalsSchema.nullable().default(null),
  /** The coins that went towards it, and what they were worth in paise. */
  coinsUsed: z.number().int().nonnegative(),
  coinsValue: z.number().int().nonnegative(),
  /** The money side, in paise. Zero when coins covered it. */
  payable: z.number().int().nonnegative(),
  payment: orderPaymentSchema,
  /** The address as it was when the order was placed (RULES R4). */
  address: addressSchema.omit({ id: true, isDefault: true }),
  /** How the member asked for it to be handed over; null on orders from before. */
  delivery: deliveryPreferencesSchema.nullable().default(null),
  /** ISO-8601. */
  placedAt: z.string(),
  /** ISO-8601 of the latest state change; equals `placedAt` on a fresh order. */
  updatedAt: z.string(),
  /** When it should arrive, promised when it was placed; null on older orders. */
  estimatedDelivery: deliveryWindowSchema.nullable().default(null),
  /** Where this order's news will be sent — only channels that work. */
  trackingChannels: z.array(trackingChannelSchema).default([]),
  /** Courier reference once shipped; null before. */
  trackingRef: z.string().nullable().default(null),
  /** Where the courier shows the parcel live; null until there is something to show. */
  trackingUrl: z.string().url().nullable().default(null),
  /** Every stop this order has made, and the ones still ahead (RULES R5). */
  timeline: z.array(orderTimelineEntrySchema).default([]),
  /** The line the tracker leads with — "Your order is on the way!". */
  headline: z.string(),
  /** What the returns row promises for this order; null where returns are off. */
  returns: orderReturnsSchema.nullable().default(null),
  /**
   * Whether the delivery address may still be changed (RULES R5). True
   * until the parcel is packed — after that the label is printed and the
   * change would be a promise the warehouse cannot keep.
   */
  addressChangeable: z.boolean().default(false),
  /** Whether the user may still cancel — `pending_payment`, `placed` or `confirmed` (R5). */
  cancellable: z.boolean(),
});
export type Order = z.infer<typeof orderSchema>;

/**
 * What came of buying an order again: the basket as it now stands, how
 * many of the order's lines went back in, and the ones that could not,
 * each with the reason the member is told.
 *
 * A line is skipped rather than the whole thing refused — an order of
 * three things where one has been delisted still puts two in the basket,
 * which is what a member asking for "buy again" wants.
 */
export const reorderResultSchema = z.object({
  cart: cartSchema,
  added: z.number().int().nonnegative(),
  skipped: z
    .array(z.object({ title: z.string(), reason: z.string() }))
    .default([]),
});
export type ReorderResult = z.infer<typeof reorderResultSchema>;

/**
 * What the app needs to collect the money for an order it just placed: the
 * gateway, its order, the amount, and the public key to open the checkout
 * with. Null on the checkout response when coins covered everything.
 */
export const paymentIntentSchema = z.object({
  provider: z.enum(['mock', 'razorpay']),
  /** The method the member chose, for the gateway's checkout to open on. */
  method: paymentMethodSchema.nullable().default(null),
  orderId: z.string(),
  providerOrderId: z.string(),
  amount: z.number().int().positive(),
  currency: z.string().length(3),
  keyId: z.string().nullable(),
  /** ISO-8601: pay by then or the order is released. */
  expiresAt: z.string(),
});
export type PaymentIntent = z.infer<typeof paymentIntentSchema>;

/** `POST /checkout`: the order, the wallet after it, and the payment to collect if any. */
export const checkoutResultSchema = z.object({
  order: orderSchema,
  balance: z.number().nonnegative(),
  payment: paymentIntentSchema.nullable(),
});
export type CheckoutResult = z.infer<typeof checkoutResultSchema>;

/**
 * What a challenge is counted in.
 *
 * The metric picks the unit a progress line is written in and the colour the
 * challenge is drawn with, here and on the achievement it pays out — an enum
 * rather than a free unit string, so the same challenge cannot be green with a
 * "Cal" suffix in one place and blue with "calories" in another.
 */
export const challengeMetricSchema = z.enum([
  'steps',
  'calories',
  'minutes',
  'days',
  'workouts',
]);
export type ChallengeMetric = z.infer<typeof challengeMetricSchema>;

/** How often a challenge resets, and the filter it answers to. */
export const challengeCadenceSchema = z.enum(['daily', 'weekly', 'monthly']);
export type ChallengeCadence = z.infer<typeof challengeCadenceSchema>;

export const challengeSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().default(''),
  /** Stands in for challenge art until the catalogue ships real images. */
  emoji: z.string().default('🏅'),
  metric: challengeMetricSchema,
  cadence: challengeCadenceSchema,
  /** What the challenge asks for, in the metric's own unit. */
  goal: z.number().positive(),
  /** How far the user has got. Zero for one that has not opened yet. */
  progress: z.number().nonnegative().default(0),
  rewardCoins: z.number().int().nonnegative(),
  /**
   * Whether those coins are actually paid today (D-46, D-87). Step coins
   * wait for the server's `coins.steps.enabled`, so a challenge measured in
   * steps, minutes, calories or days is worth nothing yet while one
   * measured in workouts pays now. Defaults to *not* paid: an answer that
   * does not say must never be drawn as a promise.
   */
  rewardPaid: z.boolean().default(false),
  /** Some challenges pay a badge on top of the coins. */
  rewardsBadge: z.boolean().default(false),
  /**
   * ISO date the challenge opens on, or null while it is running.
   *
   * One nullable date rather than an `active | upcoming` flag beside it: a
   * status field could claim a challenge was running while its start date sat
   * a week in the future, and the screen splits its two lists on exactly this.
   */
  startsAt: z.string().nullable().default(null),
  /**
   * The last day of the period the progress counts, `YYYY-MM-DD` — today for
   * a daily challenge, Sunday for a weekly one, the month's last day for a
   * monthly one. Null for an upcoming challenge.
   */
  endsOn: z.string().nullable().default(null),
  /**
   * ISO-8601: when this period's goal was reached and the reward recorded,
   * or null while it has not been. The server completes a challenge on its
   * own (RULES C4, D-08 — everyone is enrolled); there is nothing to claim.
   */
  completedAt: z.string().nullable().default(null),
});
export type Challenge = z.infer<typeof challengeSchema>;

export const achievementSchema = z.object({
  id: z.string(),
  /**
   * The figure the badge stands for — 10000, 500, 30. A number (RULES C7):
   * abbreviating it to "10K" for the ring is the app's job.
   */
  value: z.number().nonnegative(),
  /** What it was won for — "10K Steps", "Cal Burner". */
  label: z.string(),
  /** Borrowed from challenges: an achievement is what one pays out. */
  metric: challengeMetricSchema,
  /** ISO-8601, or null while the achievement is still locked. */
  achievedAt: z.string().nullable().default(null),
});
export type Achievement = z.infer<typeof achievementSchema>;

// ─── One challenge in full (`GET /challenges/:id`) ─────────────────────────

/**
 * Which glyph a rule is drawn with.
 *
 * An enum rather than an icon name or an emoji in the string: the rule sheet
 * is the server's wording (RULES C3, C4, C6 — the rules it actually enforces),
 * and a free icon name would let a release of the server reach an app that has
 * never heard of it and draw the line with no glyph at all.
 */
export const challengeRuleIconSchema = z.enum([
  'goal',
  'duration',
  'verified',
  'reward',
  'repeat',
  'warning',
]);
export type ChallengeRuleIcon = z.infer<typeof challengeRuleIconSchema>;

/** One line of a challenge's rule sheet. */
export const challengeRuleSchema = z.object({
  id: z.string(),
  icon: challengeRuleIconSchema,
  text: z.string(),
  /**
   * `caution` is the line about what loses the challenge rather than what
   * wins it, and is drawn quieter — a term, not an instruction.
   */
  tone: z.enum(['default', 'caution']).default('default'),
});
export type ChallengeRule = z.infer<typeof challengeRuleSchema>;

/**
 * One member's place in a challenge, this period.
 *
 * Named like the leaderboard's entry but deliberately not that type: a place
 * here is won in the challenge's own metric — steps, workouts, days — where a
 * leaderboard entry carries a weekly score and the prize its rank pays.
 */
export const challengeParticipantSchema = z.object({
  id: z.string(),
  /** "Aman S." — a first name and an initial is all a public list shows. */
  name: z.string(),
  avatarUrl: z.string().nullable().default(null),
  rank: z.number().int().positive(),
  /** How far they have got, in the challenge's metric. */
  progress: z.number().nonnegative(),
  /** Whether they have already reached the goal this period. */
  completed: z.boolean().default(false),
  isCurrentUser: z.boolean().default(false),
  /** The reader blocked them (D-144): named "Blocked member", no photo. */
  blocked: z.boolean().optional(),
});
export type ChallengeParticipant = z.infer<typeof challengeParticipantSchema>;

/**
 * What the detail screen's ring counts, and the clock under it.
 *
 * The server picks the window rather than the app deriving one: "10,000 steps
 * today" out of a 70,000-step week is a pace the server computed, and an app
 * dividing the goal by the days itself would disagree with the server the
 * first time a challenge opened mid-week.
 */
export const challengeFocusSchema = z.object({
  /** `today` is a day's share of the goal; `period` is the whole thing. */
  scope: z.enum(['today', 'period']),
  /** "Daily Goal", "Challenge Goal". */
  label: z.string(),
  value: z.number().nonnegative(),
  target: z.number().positive(),
  /** `target - value`, never below zero. */
  remaining: z.number().nonnegative(),
  /** ISO-8601: the instant this window closes, in the caller's zone. */
  endsAt: z.string(),
  /** The words before the countdown — "Today's Challenge Ends In". */
  caption: z.string(),
});
export type ChallengeFocus = z.infer<typeof challengeFocusSchema>;

/** What the button at the foot of the detail screen says, and where it goes. */
export const challengeCtaSchema = z.object({
  label: z.string(),
  /**
   * A destination the app has, not a URL: `track_steps` is the step tracking
   * screen, `go_home` the dashboard a workout is started from, `view_board`
   * the challenge board, and `none` a button with nowhere to go — an upcoming
   * challenge, or one already finished for this period.
   */
  action: z.enum(['track_steps', 'go_home', 'view_board', 'none']),
});
export type ChallengeCta = z.infer<typeof challengeCtaSchema>;

/**
 * `GET /challenges/:id?date=`: one challenge in full, for the period the day
 * falls in — the board's row plus everything that would not fit on it.
 *
 * Every figure is the server's (RULES C3, C5): progress from verified
 * activity, the standings worked out the same way for everyone enrolled, and
 * the rule sheet worded from the definition in force rather than from a copy
 * of it in the app.
 */
export const challengeDetailSchema = z.object({
  /** The same row the board sends, so the two can never disagree. */
  challenge: challengeSchema,
  /** The period the rest of this answer is about, clipped to the challenge's own dates. */
  period: z.object({
    start: z.string(),
    end: z.string(),
    /** 1-based, for "Day 3 of 7". */
    day: z.number().int().positive(),
    days: z.number().int().positive(),
    /** ISO-8601: the instant the period closes in the caller's zone. */
    endsAt: z.string(),
  }),
  focus: challengeFocusSchema,
  reward: z.object({
    coins: z.number().int().nonnegative(),
    /** "Complete all 7 days to earn". */
    caption: z.string(),
    /** Whether `coins` are paid today — see `challengeSchema.rewardPaid`. */
    paid: z.boolean().default(false),
    /** The badge a completion unlocks, with the caller's own state of it. */
    badge: achievementSchema.nullable().default(null),
  }),
  rules: z.array(challengeRuleSchema),
  /** How many members the challenge is open to — everyone is enrolled (C5). */
  joined: z.number().int().nonnegative(),
  /** How many have already reached the goal this period. */
  finished: z.number().int().nonnegative(),
  /** How many have any progress at all this period — the ranked field. */
  ranked: z.number().int().nonnegative(),
  /** Best first, capped at ⚙ `challenges.boardSize`. */
  standings: z.array(challengeParticipantSchema),
  /** The caller's own place, or null until they have made any progress. */
  me: challengeParticipantSchema.nullable().default(null),
  cta: challengeCtaSchema,
  /** What the share sheet sends, worded by the server. */
  shareText: z.string(),
});
export type ChallengeDetail = z.infer<typeof challengeDetailSchema>;

// ─── One achievement in full (`GET /achievements/:id`) ─────────────────────

/**
 * What a badge's progress figure is measured from.
 *
 * The shelf holds two kinds of badge (RULES C7): one with a rule of its own —
 * a best day, a longest streak, a running total — and one a challenge gives,
 * which has no figure until you look at the challenge. The basis says which
 * is on screen, so the app never has to guess what "10,428 of 10,000" counted.
 */
export const achievementBasisSchema = z.enum([
  'best_day',
  'longest_streak',
  'total_workouts',
  'challenges_completed',
  'challenge',
]);
export type AchievementBasis = z.infer<typeof achievementBasisSchema>;

/** Where a badge's coins come from, if any. */
export const achievementRewardSourceSchema = z.enum([
  'achievement',
  'challenge',
  'none',
]);
export type AchievementRewardSource = z.infer<
  typeof achievementRewardSourceSchema
>;

/** What the button at the foot of the achievement screen says, and where it goes. */
export const achievementCtaSchema = z.object({
  label: z.string(),
  /**
   * Its own enum rather than the challenge screen's: a badge can send the
   * reader back to the shelf, which is not a destination a challenge ever
   * has, and one shared enum would leave each screen handling cases the
   * server never sends it.
   */
  action: z.enum(['track_steps', 'go_home', 'view_shelf', 'none']),
});
export type AchievementCta = z.infer<typeof achievementCtaSchema>;

/**
 * `GET /achievements/:id`: one badge in full — what it takes, how close the
 * member is, what it pays, and the others like it.
 *
 * Every figure and every line of copy is the server's, worked out from the
 * definition in force: the member's own best on record against the badge's
 * threshold (C7 — the best, not today's, so a day synced late still counts),
 * and the wording derived from the rule rather than kept in a copy of the
 * catalogue inside the app.
 */
export const achievementDetailSchema = z.object({
  /** The same row the shelf sends, so the two can never disagree. */
  achievement: achievementSchema,
  /** The display name — "10K Steps Champion". Falls back to the label. */
  title: z.string(),
  /** One line of what it takes — "Walk 10,000 steps in a single day." */
  description: z.string(),
  /** The paragraph under "About This Achievement". */
  about: z.string(),
  /** The line under the status chip: congratulation, or how far there is to go. */
  note: z.string(),
  unlocked: z.boolean(),
  /** ISO-8601 when it was unlocked, or null while it is locked. */
  unlockedAt: z.string().nullable().default(null),
  progress: z.object({
    basis: achievementBasisSchema,
    /** What the figure is — "Your best day", "Your longest streak". */
    label: z.string(),
    value: z.number().nonnegative(),
    target: z.number().positive(),
    /** 0–100, capped: a 10,428-step day against a 10,000 goal is 100, not 104. */
    percent: z.number().min(0).max(100),
    /** "Goal completed on 18 Sep 2026", or what is left to do. */
    caption: z.string(),
    /** The local day the goal was met, `YYYY-MM-DD`, or null. */
    completedOn: z.string().nullable().default(null),
  }),
  reward: z.object({
    coins: z.number().nonnegative(),
    via: achievementRewardSourceSchema,
    /** "Paid when you unlock it", "Paid by the 10K Steps Challenge". */
    caption: z.string(),
    /** Whether this member has actually been paid for it. */
    paid: z.boolean().default(false),
  }),
  /** The panel that says well done, or keep going. */
  cheer: z.object({ title: z.string(), message: z.string() }),
  /** The badges of the same metric, by what each asks for — the "Related" row. */
  related: z.array(achievementSchema),
  cta: achievementCtaSchema,
  /** What the share sheet sends, worded by the server. */
  shareText: z.string(),
});
export type AchievementDetail = z.infer<typeof achievementDetailSchema>;

/** Which meal of the day a food entry belongs to. */
export const mealSlotSchema = z.enum(['breakfast', 'lunch', 'snack', 'dinner']);
export type MealSlot = z.infer<typeof mealSlotSchema>;

/**
 * One line of a planned meal — what to eat and how much of it.
 *
 * The quantity is text rather than a number and a unit: a plan says "1 bowl
 * (200g)" and "2 eggs", and forcing those through a numeric field would turn
 * a readable instruction into a data-entry exercise nobody finishes.
 */
export const plannedItemSchema = z.object({
  name: z.string(),
  quantity: z.string(),
});
export type PlannedItem = z.infer<typeof plannedItemSchema>;

/**
 * A meal as the diet plan prescribes it, rather than as it was eaten.
 *
 * Deliberately separate from `FoodEntry`: one is the plan and the other is the
 * log, and a model that served both would leave the app unable to say whether
 * a user actually ate what they were meant to.
 */
export const plannedMealSchema = z.object({
  id: z.string(),
  slot: mealSlotSchema,
  /** 24-hour `HH:mm`, in the device's own local time. */
  time: z.string(),
  calories: z.number().nonnegative(),
  proteinG: z.number().nonnegative().default(0),
  carbsG: z.number().nonnegative().default(0),
  fatsG: z.number().nonnegative().default(0),
  items: z.array(plannedItemSchema).default([]),
});
export type PlannedMeal = z.infer<typeof plannedMealSchema>;

/**
 * One thing eaten, with the macros that came with it.
 *
 * Macros live on the entry rather than on the meal: a meal's figures are the
 * sum of what is in it, and storing both would let a meal claim 650 calories
 * while the four items under it added up to something else.
 */
export const foodEntrySchema = z.object({
  id: z.string(),
  slot: mealSlotSchema,
  name: z.string(),
  /** How much of it — "1 Cup (150 g)". Empty when the amount is in the name. */
  portion: z.string().default(''),
  calories: z.number().nonnegative(),
  proteinG: z.number().nonnegative().default(0),
  carbsG: z.number().nonnegative().default(0),
  fatsG: z.number().nonnegative().default(0),
  fiberG: z.number().nonnegative().default(0),
  /** ISO-8601. The meal row shows the time its first item was logged. */
  loggedAt: z.string(),
});
export type FoodEntry = z.infer<typeof foodEntrySchema>;

/**
 * An item in the food library the add-meal screen searches.
 *
 * The catalogue rather than the diary: a library item is a thing that exists,
 * where a `FoodEntry` is a thing that was eaten at a time. Logging one copies
 * its figures into an entry, so editing the catalogue later cannot rewrite
 * what somebody ate last Tuesday.
 */
export const foodItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** The serving its figures describe — "1 Medium (118 g)". */
  portion: z.string(),
  emoji: z.string().default('🍽️'),
  /**
   * Which diets this food suits. Empty suits everyone, which is what a
   * plain ingredient is (RULES N12).
   */
  dietTypes: z.array(z.string()).default([]),
  /**
   * A photograph of the food, where the operator uploaded one.
   *
   * Null is the ordinary case and not a gap: an emoji is a perfectly good
   * label for a boiled egg, and every row falls back to it. A picture
   * earns its bandwidth on the foods somebody is choosing *between*.
   */
  imageUrl: z.string().nullable().default(null),
  calories: z.number().nonnegative(),
  proteinG: z.number().nonnegative().default(0),
  carbsG: z.number().nonnegative().default(0),
  fatsG: z.number().nonnegative().default(0),
  fiberG: z.number().nonnegative().default(0),
});
export type FoodItem = z.infer<typeof foodItemSchema>;

/** What a suggestion is closing: the gap it is the best answer to. */
export const suggestionGapSchema = z.enum([
  'protein',
  'carbs',
  'fats',
  'calories',
]);
export type SuggestionGap = z.infer<typeof suggestionGapSchema>;

/**
 * One food the server suggests, and why (RULES N12).
 *
 * The reason is not decoration. A suggestion somebody cannot account for
 * is one they ignore, and a wrong one they cannot account for is one they
 * stop trusting the whole shelf over — so every row says what gap it is
 * answering, in their own figures.
 */
export const foodSuggestionSchema = z.object({
  food: foodItemSchema,
  gap: suggestionGapSchema,
  reason: z.string(),
});
export type FoodSuggestion = z.infer<typeof foodSuggestionSchema>;

export const foodSuggestionsSchema = z.object({
  date: z.string(),
  remaining: z.object({
    calories: z.number(),
    proteinG: z.number(),
    carbsG: z.number(),
    fatsG: z.number(),
  }),
  /**
   * Why there is nothing to suggest, where there is nothing — the day is
   * full, or the library has nothing this member eats. A shelf drawn
   * empty without one of these reads as a bug.
   */
  note: z.string().nullable(),
  data: z.array(foodSuggestionSchema),
});
export type FoodSuggestions = z.infer<typeof foodSuggestionsSchema>;

/**
 * One item the shop suggests, and why (RULES R19).
 *
 * `affordable` sorts rather than hides. A coin shop makes that failure
 * particular — the member can see exactly how short they are — and
 * hiding what they cannot yet afford decides on their behalf that they
 * never will.
 */
export const shopSuggestionSchema = z.object({
  itemId: z.string(),
  title: z.string(),
  emoji: z.string().nullable(),
  imageUrl: z.string().nullable(),
  /** Paise. */
  price: z.number(),
  coinPrice: z.number(),
  category: z.string(),
  affordable: z.boolean(),
  reason: z.string(),
});
export type ShopSuggestion = z.infer<typeof shopSuggestionSchema>;

export const shopSuggestionsSchema = z.object({
  data: z.array(shopSuggestionSchema),
});
export type ShopSuggestions = z.infer<typeof shopSuggestionsSchema>;

/**
 * `GET /foods/library`: a page of the whole library, for browsing rather than
 * searching (RULES N8).
 *
 * Its own endpoint rather than a shape change to `GET /foods`, which answers a
 * flat array and is what the search field calls: an installed build must keep
 * getting the answer it was written for (X2).
 */
export const foodLibraryPageSchema = z.object({
  data: z.array(foodItemSchema),
  nextCursor: z.string().nullable().default(null),
  /** How many the whole query holds, so a screen can say "42 foods". */
  total: z.number().int().nonnegative(),
});
export type FoodLibraryPage = z.infer<typeof foodLibraryPageSchema>;

/** What the user will and will not eat, which the meal plan is built from. */
export const dietTypeSchema = z.enum([
  'vegetarian',
  'vegan',
  'eggetarian',
  'non_vegetarian',
]);
export type DietType = z.infer<typeof dietTypeSchema>;

export const mealPlanSchema = z.enum([
  'balanced',
  'high_protein',
  'low_carb',
  'keto',
]);
export type MealPlan = z.infer<typeof mealPlanSchema>;

/**
 * What the eating is *for*.
 *
 * Distinct from `fitnessGoal`, which is about training: a user can be building
 * strength while eating to maintain, and one enum covering both would make
 * those two answers contradict each other.
 */
export const nutritionGoalSchema = z.enum([
  'lose_weight',
  'maintain',
  'gain_weight',
  'build_muscle',
]);
export type NutritionGoal = z.infer<typeof nutritionGoalSchema>;

/**
 * A vital sign the checkup screen tracks.
 *
 * An enum rather than a free label: each kind carries its own unit, its own
 * normal range and its own colour, so a reading that arrived as "heartrate"
 * would render with no unit and no way to say whether it was healthy.
 */
export const vitalKindSchema = z.enum([
  'heart_rate',
  'blood_pressure',
  'bmi',
  'weight',
]);
export type VitalKind = z.infer<typeof vitalKindSchema>;

export const vitalReadingSchema = z.object({
  id: z.string(),
  kind: vitalKindSchema,
  /**
   * The reading, in its kind's own unit — beats per minute, kilograms, the
   * systolic half of a blood pressure.
   *
   * A number rather than the text the tile shows, so a range check is a
   * comparison rather than a parse: whether a reading is normal is derived at
   * render and never stored beside it, and the two therefore cannot disagree.
   */
  value: z.number(),
  /** The diastolic half of a blood pressure. Null for every other kind. */
  secondary: z.number().nullable().default(null),
  /** ISO-8601. */
  recordedAt: z.string(),
});
export type VitalReading = z.infer<typeof vitalReadingSchema>;

/**
 * Which part of the day a reminder belongs to.
 *
 * The three preset blocks are drawn as blocks of chips; `custom` is a time the
 * user set themselves and is drawn as a row it can be switched off or deleted
 * from. One enum rather than two lists, so "how many reminders are on" is a
 * filter rather than a sum of two things that can drift apart.
 */
export const reminderSlotSchema = z.enum([
  'morning',
  'afternoon',
  'evening',
  'custom',
]);
export type ReminderSlot = z.infer<typeof reminderSlotSchema>;

export const hydrationReminderSchema = z.object({
  id: z.string(),
  /**
   * 24-hour `HH:mm`, in the device's own local time.
   *
   * Text rather than minutes-since-midnight because that is what the row
   * shows and what a notification is scheduled from; and local rather than
   * UTC because "remind me at 11" means eleven wherever the user wakes up.
   */
  time: z.string(),
  slot: reminderSlotSchema,
  enabled: z.boolean().default(true),
});
export type HydrationReminder = z.infer<typeof hydrationReminderSchema>;

/**
 * One drink, as the day's log lists it.
 *
 * Entries rather than a running total alone: the log has to be able to take a
 * row back out again, and a total with no history behind it can only be
 * corrected by guessing what was added.
 */
export const hydrationEntrySchema = z.object({
  id: z.string(),
  /** What was drunk, in millilitres. */
  ml: z.number().int().positive(),
  /** ISO-8601. The log shows the clock time it was logged at. */
  at: z.string(),
});
export type HydrationEntry = z.infer<typeof hydrationEntrySchema>;

/**
 * Where a referral has got to.
 *
 * Two states rather than a boolean: a friend who has installed but not yet
 * verified is neither a reward nor nothing, and the screen has to be able to
 * say "pending" about them.
 */
export const referralStatusSchema = z.enum(['pending', 'rewarded']);
export type ReferralStatus = z.infer<typeof referralStatusSchema>;

export const referralSchema = z.object({
  id: z.string(),
  /** The friend, as they signed up. */
  name: z.string(),
  /** ISO date, `YYYY-MM-DD` — the day they joined. */
  joinedAt: z.string(),
  status: referralStatusSchema,
  /** What the referral paid, or will pay once verified. */
  rewardCoins: z.number().int().nonnegative(),
});
export type Referral = z.infer<typeof referralSchema>;

/**
 * The code the user joined on, if any — the invitee's side of a referral.
 * `rewardCoins` is what *they* get when they qualify, which is the number
 * the claim section promises before they type anything.
 */
export const appliedReferralSchema = z.object({
  code: z.string(),
  /** The inviter's first name, for "You joined on Asha's code". */
  inviterName: z.string(),
  status: referralStatusSchema,
  rewardCoins: z.number().int().nonnegative(),
  /** ISO-8601 of the apply. */
  appliedAt: z.string(),
});
export type AppliedReferral = z.infer<typeof appliedReferralSchema>;

/**
 * What `GET /referrals/me` returns: everything the Referral & Earn screen
 * shows, from one call. The reward figures are the server's (RULES F3, ⚙
 * `coins.referral`) — the screen never states an amount it did not receive —
 * and so are the share URL and message (F6), which may carry a campaign.
 */
export const referralProgramSchema = z.object({
  code: z.string(),
  shareUrl: z.string(),
  shareMessage: z.string(),
  rewards: z.object({
    /** Coins to the inviter when a friend qualifies. */
    inviter: z.number().nonnegative(),
    /** Coins to the friend when they qualify. */
    invitee: z.number().nonnegative(),
    /** What qualifies, in the user's words — "your friend's first workout". */
    qualifier: z.string(),
    /** Rewarded referrals the inviter is paid for per calendar month (F4). */
    monthlyInviterCap: z.number().int().nonnegative(),
  }),
  stats: z.object({
    successful: z.number().int().nonnegative(),
    pending: z.number().int().nonnegative(),
    coinsEarned: z.number().nonnegative(),
    /** How many of this month's cap are used. */
    rewardedThisMonth: z.number().int().nonnegative(),
  }),
  /** Newest first; the first page. `GET /referrals` pages the rest. */
  referrals: z.array(referralSchema),
  /** The code this user joined on, or null. */
  applied: appliedReferralSchema.nullable(),
  /**
   * Whether a code can still be applied: none applied yet and the window
   * since sign-up (F2) still open. `applyBy` is when it closes, ISO-8601,
   * null once it has — or once a code is applied.
   */
  canApply: z.boolean(),
  applyBy: z.string().nullable(),
});
export type ReferralProgram = z.infer<typeof referralProgramSchema>;

/**
 * One person on the leaderboard, as a row of it is drawn.
 *
 * The perk is the wording the board shows beside the coins — "T-Shirt +
 * Bottle" — rather than a list of product ids: the prize catalogue is the
 * shop's business, and a leaderboard row only ever states what was won.
 */
export const leaderboardEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  /** "Delhi, India" — the city and country the rank was earned in. */
  location: z.string(),
  rank: z.number().int().positive(),
  coins: z.number().nonnegative(),
  /** Empty when the rank pays coins alone. */
  perk: z.string().default(''),
  avatarUrl: z.string().nullable().default(null),
  isCurrentUser: z.boolean().default(false),
  /** The week's score (RULES L3) — what the rank was won with. */
  score: z.number().nonnegative().default(0),
  /** The reader blocked them (D-144): named "Blocked member", no photo, rank kept. */
  blocked: z.boolean().optional(),
});
export type LeaderboardEntry = z.infer<typeof leaderboardEntrySchema>;

/**
 * What a notification is about.
 *
 * The topic picks the glyph and the colour a row is drawn with, and the filter
 * the row falls under, so it is an enum rather than free text: a topic the app
 * has no entry for would otherwise reach the list as a blank disc nobody can
 * filter to.
 */
export const notificationTopicSchema = z.enum([
  'steps',
  'workout',
  'streak',
  'hydration',
  'coins',
  'challenge',
  'reward',
  'health',
  'system',
]);
export type NotificationTopic = z.infer<typeof notificationTopicSchema>;

/**
 * The three groups the notification filter offers, "All" aside.
 *
 * Derived from the topic rather than stored next to it — see
 * `NOTIFICATION_CATEGORY` in the notifications store. A row free to claim it
 * was a coin award filed under System would be unexplainable on screen and
 * invisible in a fixture until someone read the counts.
 */
export const notificationCategorySchema = z.enum([
  'activity',
  'reward',
  'system',
]);
export type NotificationCategory = z.infer<typeof notificationCategorySchema>;

/**
 * `AppNotification` rather than `Notification`: the DOM lib defines a type of
 * that name, and a screen importing the wrong one would still compile.
 */
/**
 * What the user has agreed to be told about (BACKEND §5 Notification
 * Settings): eight subject switches, the quiet window and the two other
 * channels. The server enforces these before any push, SMS or email.
 */
export const notificationPreferencesSchema = z.object({
  categories: z.object({
    activity: z.boolean(),
    coins: z.boolean(),
    challenges: z.boolean(),
    orders: z.boolean(),
    offers: z.boolean(),
    announcements: z.boolean(),
    referrals: z.boolean(),
    health: z.boolean(),
    /**
     * Daily motivation, goal check-ins, the weekly summary and tips (RULES
     * M9). Defaulted rather than required: an account written before the
     * switch existed has no value stored, and it is on until turned off.
     */
    motivation: z.boolean().default(true),
  }),
  quietHours: z.object({
    enabled: z.boolean(),
    /** 24-hour `HH:mm`, local. The window may run past midnight. */
    start: z.string(),
    end: z.string(),
  }),
  /** Order and delivery updates by text message. */
  sms: z.boolean(),
  email: z.boolean(),
});
export type NotificationPreferences = z.infer<
  typeof notificationPreferencesSchema
>;

/** `GET /notifications/counts`: totals per chip, and the unread figure the bell is drawn from. */
export const notificationCountsSchema = z.object({
  all: z.number().int().nonnegative(),
  activity: z.number().int().nonnegative(),
  reward: z.number().int().nonnegative(),
  system: z.number().int().nonnegative(),
  unread: z.number().int().nonnegative(),
});
export type NotificationCountsSummary = z.infer<
  typeof notificationCountsSchema
>;

export const appNotificationSchema = z.object({
  id: z.string(),
  topic: notificationTopicSchema,
  title: z.string(),
  /** A sentence or two. The row gives it two lines and truncates past that. */
  message: z.string(),
  /** ISO-8601. Drives both the day heading and the clock time on the row. */
  createdAt: z.string(),
  read: z.boolean().default(false),
  /**
   * Where tapping it goes, when that is somewhere more exact than the
   * topic's own screen (RULES M10): `product:<id>`, `wishlist`, `shop`,
   * `wallet`, `steps`, `home`, `update`. Null for the topic's screen. An
   * app that does not know a link falls back to the topic, so a new one
   * never needs a release to be safe.
   */
  link: z.string().nullable().default(null),
});
export type AppNotification = z.infer<typeof appNotificationSchema>;

export const userSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  avatarUrl: z.string().nullable().default(null),
  heightCm: z.number().positive().nullable().default(null),
  weightKg: z.number().positive().nullable().default(null),
  dateOfBirth: z.string().nullable().default(null),
  /** E.164, dial code included. Null until the user verifies a number. */
  phone: z.string().nullable().default(null),
  /**
   * When the user finished onboarding, or null while they still owe us the
   * details sign-up does not ask for. Server-set rather than inferred from
   * whether the fields happen to be filled: a user who genuinely leaves their
   * weight blank would otherwise be sent back through onboarding forever.
   */
  profileCompletedAt: z.string().nullable().default(null),
  gender: genderSchema.nullable().default(null),
  goal: fitnessGoalSchema.default('stay_active'),
  activityLevel: activityLevelSchema.default('moderate'),
  units: unitSystemSchema.default('metric'),
  /** Consecutive days with a completed workout. */
  streakDays: z.number().int().nonnegative().default(0),
  weeklyGoalWorkouts: z.number().int().positive().default(4),
  /** ISO-8601. Set by the server on account creation. */
  createdAt: z.string().nullable().default(null),
  /** ISO-3166-1 alpha-2. Launch is India-only (D-29). */
  country: z.string().nullable().default('IN'),
  phoneVerifiedAt: z.string().nullable().default(null),
  /** Null until the email OTP is passed. Gates spend and payout (D-20). */
  emailVerifiedAt: z.string().nullable().default(null),
  trustTier: z
    .enum(['trusted', 'normal', 'watch', 'restricted', 'banned'])
    .default('normal'),
  /**
   * Apple's Hide My Email has stopped forwarding to this account's relay
   * address (RULES O17), so nothing sent to it arrives. The app asks for an
   * address the member reads.
   */
  emailForwardingOff: z.boolean().default(false),
});
export type User = z.infer<typeof userSchema>;

export const authTokensSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  /** Epoch milliseconds. */
  expiresAt: z.number(),
});
export type AuthTokens = z.infer<typeof authTokensSchema>;

/**
 * What sign-up returns instead of a session: the number is not yet proven to
 * belong to whoever filled the form, so no tokens are issued until the code
 * comes back. `verificationId` is the handle for that half-finished sign-up —
 * the code alone is six digits and guessable, so it is never the only thing
 * identifying the attempt.
 */
export const verificationChannelSchema = z.enum(['sms', 'email']);
export type VerificationChannel = z.infer<typeof verificationChannelSchema>;

export const verificationChallengeSchema = z.object({
  verificationId: z.string(),
  /** E.164, echoed back so the screen shows the number the server will text. */
  phone: z.string(),
  /** Which channel the code went to. Email challenges follow phone ones. */
  channel: verificationChannelSchema.default('sms'),
  /** Masked destination — "+91••••••3210" or "a•••@example.com". */
  target: z.string().default(''),
  codeLength: z.number().int().positive().default(6),
  /** How long the code stays valid. */
  expiresInSeconds: z.number().int().nonnegative(),
  /** How long before another code may be requested. */
  resendInSeconds: z.number().int().nonnegative(),
  /**
   * The code itself — development only, when the server runs with
   * `OTP_DEV_ECHO`. Absent in production, always. The app shows it on the
   * OTP screen in dev builds so the flow can be walked without a mailbox.
   */
  devCode: z.string().nullable().default(null),
  /**
   * What the code is for. Only the step-up purpose changes what the screen
   * says — "Confirm it's you" rather than "Verify your email" — so the rest
   * are left as the server names them and never branched on.
   */
  purpose: z.string().nullable().optional(),
});
export type VerificationChallenge = z.infer<typeof verificationChallengeSchema>;

export const authResponseSchema = z.object({
  user: userSchema,
  tokens: authTokensSchema,
  /**
   * Present right after the sign-up code succeeds: the challenge for the
   * *other* contact (phone after email, or email after phone), already sent
   * so the app can ask for it without a second request. Null once both are
   * verified — or when that channel cannot deliver yet, in which case the
   * banner asks again later.
   */
  nextVerification: verificationChallengeSchema.nullable().default(null),
  /**
   * Present when the code that just passed was a step-up (RULES O8): a
   * short-lived token for one sensitive action — a redemption above the
   * threshold. Null on every other verification.
   */
  stepUpToken: z.string().nullable().default(null),
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

// ─── Shapes that exist only on the server side of the contract ──────────────

/** What `GET /wallet` returns. Coins are decimals (D-27). */
export const walletSchema = z.object({
  balance: z.number().nonnegative(),
  /** Step coins held pending verification (escrow). Not spendable. */
  pending: z.number().nonnegative().default(0),
  /**
   * When the earliest of those holds is due out (RULES E15), or null when
   * nothing is held — and on a server from before this was sent, which is
   * why it is defaulted rather than required. The window is the member's
   * own trust tier's, so it cannot be worked out here.
   */
  pendingReleaseAt: z.string().nullable().default(null),
  lifetimeEarned: z.number().nonnegative(),
  /**
   * When the coins in hand lapse, or null when there is nothing to expire
   * (RULES E11). The window runs from the member's newest step sync, not
   * their newest credit (RULES E9), so it cannot be worked out here.
   */
  expiresAt: z.string().nullable(),
  expiryDaysLeft: z.number().int().nonnegative(),
  /**
   * The idle window itself (⚙ `coins.expiryDays`) and the days-before at
   * which the user is warned (E10). Defaulted rather than required so a
   * server from before they were sent still parses; the defaults are the
   * rule card's own numbers.
   */
  expiryWindowDays: z.number().int().positive().default(90),
  expiryWarnDays: z.array(z.number().int().nonnegative()).default([14, 3]),
  /**
   * Which sources the history offers as filter chips, in this order
   * (⚙ `coins.historyFilters`).
   *
   * The filtering was always the server's — the screen sends `?source=` and
   * the server answers — but the row of chips was built here from the whole
   * `CoinSource` enum, so taking one off meant a release. Defaulted rather
   * than required so a server from before this still draws a row, and
   * defaulted *without* `workout`: it is the one the owner took off.
   */
  historyFilters: z
    .array(coinSourceSchema)
    .default([
      'steps',
      'streak',
      'challenge',
      'referral',
      'purchase',
      'refund',
    ]),
  monthSummary: z.object({
    earned: z.number().nonnegative(),
    spent: z.number().nonnegative(),
    net: z.number(),
  }),
  /** The hard per-day ceiling and where the user stands against it. */
  dailyCap: z.number().nonnegative(),
  earnedToday: z.number().nonnegative(),
  remainingToday: z.number().nonnegative(),
  /**
   * The price at and above which a redemption asks for a code first
   * (⚙ `coins.stepUpThreshold`, RULES O8), so the checkout can say so before
   * the server does.
   */
  stepUpThreshold: z.number().nonnegative().default(1000),
});
export type Wallet = z.infer<typeof walletSchema>;

export const earnRuleSchema = z.object({
  source: coinSourceSchema,
  title: z.string(),
  detail: z.string(),
  reward: z.number().nonnegative(),
});
export type EarnRule = z.infer<typeof earnRuleSchema>;

export const pageSchema = <T extends z.ZodTypeAny>(item: T) =>
  z.object({ data: z.array(item), nextCursor: z.string().nullable() });

export const deviceRegistrationSchema = z.object({
  deviceId: z.string(),
  trustTier: z.enum(['trusted', 'normal', 'watch', 'restricted', 'banned']),
  mustUpgrade: z.boolean(),
  minVersion: z.string(),
});
export type DeviceRegistration = z.infer<typeof deviceRegistrationSchema>;

/**
 * `GET/PUT /me/settings`: the user's own targets and switches, kept by the
 * server so a new phone opens on the same goal (RULES P3). Clamped there
 * the same way the settings store clamps them. The step goal's bounds here
 * are only the outer limit: its range is ⚙ `activity.goal`, checked when
 * one is saved (D-55).
 */
export const userSettingsSchema = z.object({
  units: unitSystemSchema,
  dailyStepGoal: z.number().int().min(1000).max(50000),
  dailyWaterGoalMl: z.number().int().min(500).max(8000),
  restTimerSeconds: z.number().int().min(15).max(600),
  hapticsEnabled: z.boolean(),
  workoutRemindersEnabled: z.boolean(),
  keepAwakeDuringWorkout: z.boolean(),
});
export type UserSettings = z.infer<typeof userSettingsSchema>;

/**
 * `POST /devices/:id/attestation/challenge`: what the next Keystore key is
 * bound to. The server finds it again in the key's certificate, which is how
 * it knows the key was made just now, for this device, and not replayed.
 */
export const attestationChallengeSchema = z.object({
  /** 1–128 bytes of UTF-8 — what `attestDevice()` accepts. */
  challenge: z.string().min(1).max(128),
  /** ISO-8601. */
  expiresAt: z.string(),
});
export type AttestationChallenge = z.infer<typeof attestationChallengeSchema>;

/** `POST /devices/:id/attestation`: what the server made of the key it was handed. */
export const deviceAttestationResultSchema = z.object({
  keyId: z.string(),
  /** The chain verified up to Google's hardware attestation root. */
  attested: z.boolean(),
  securityLevel: z
    .enum(['strongbox', 'tee', 'software', 'unknown'])
    .catch('unknown'),
});
export type DeviceAttestationResult = z.infer<
  typeof deviceAttestationResultSchema
>;

// ─── Account: profile, privacy, sessions, support ──────────────────────────

/**
 * What the account screen shows about a member, all of it derived from what
 * they have actually done (RULES P4, P6): the level from lifetime coins,
 * the stats from the ledger, the activity days, the workouts and the orders.
 * Nothing here is stored — recomputing costs a handful of counts and can
 * never drift from the rows it is counting.
 */
export const profileStatsSchema = z.object({
  /** Spendable coins, as the wallet holds them. */
  coins: z.number().nonnegative(),
  /** Every coin ever credited — what the level is measured on. */
  lifetimeCoins: z.number().nonnegative(),
  currentStreak: z.number().int().nonnegative(),
  longestStreak: z.number().int().nonnegative(),
  totalSteps: z.number().int().nonnegative(),
  activeDays: z.number().int().nonnegative(),
  totalWorkouts: z.number().int().nonnegative(),
  totalWorkoutMinutes: z.number().int().nonnegative(),
  /** Orders that are not waiting on a payment (RULES R7). */
  orders: z.number().int().nonnegative(),
  /** Friends who joined on this member's code and qualified (RULES F3). */
  referrals: z.number().int().nonnegative(),
});
export type ProfileStats = z.infer<typeof profileStatsSchema>;

/** The glyph a badge is drawn with. A closed set so the app never has to guess. */
export const profileBadgeIconSchema = z.enum([
  'flame',
  'footprints',
  'dumbbell',
  'coins',
  'package',
  'users',
  'medal',
]);
export type ProfileBadgeIcon = z.infer<typeof profileBadgeIconSchema>;

/**
 * One thing a member has earned, or is on the way to earning. A locked badge
 * carries its progress rather than being hidden: what is nearly won is the
 * reason to come back tomorrow.
 */
export const profileBadgeSchema = z.object({
  id: z.string(),
  label: z.string(),
  /** What it took, in the member's words — "30-day streak". */
  description: z.string(),
  icon: profileBadgeIconSchema,
  /** Whether the figure has reached the goal. */
  unlocked: z.boolean().default(false),
  /**
   * ISO-8601 when it was earned, when that is on record — null when it is
   * not. A milestone is worked out from the member's running totals, which
   * carry no history, so the server cannot say which day it was crossed;
   * `unlocked` is what the app reads, and a date is never invented for it.
   */
  unlockedAt: z.string().nullable().default(null),
  /** How far along a locked one is, 0–1. Always 1 once unlocked. */
  progress: z.number().min(0).max(1),
  /** Where the progress stands and what it is counting towards. */
  value: z.number().nonnegative(),
  goal: z.number().positive(),
});
export type ProfileBadge = z.infer<typeof profileBadgeSchema>;

/** A field the profile is still missing, and what filling it is worth. */
export const profileGapSchema = z.object({
  /** Matches a field the edit form knows how to focus. */
  field: z.enum([
    'name',
    'avatarUrl',
    'dateOfBirth',
    'gender',
    'heightCm',
    'weightKg',
    'goal',
    'email',
    'phone',
    'address',
  ]),
  label: z.string(),
  /** Percentage points of completeness this one is worth. */
  weight: z.number().int().positive(),
});
export type ProfileGap = z.infer<typeof profileGapSchema>;

export const profileSummarySchema = z.object({
  /** `floor(sqrt(lifetimeCoins / 100))`, floored at 1 (RULES P4). */
  level: z.number().int().positive(),
  /** The name that goes with the level band — "Athlo Warrior". */
  tierTitle: z.string(),
  /** Lifetime coins, the figure the level is read from. */
  xp: z.number().nonnegative(),
  /** Coins earned since this level started, and what the next one costs. */
  xpIntoLevel: z.number().nonnegative(),
  xpForNextLevel: z.number().positive(),
  /** 0–1 across the current level, for the bar. */
  levelProgress: z.number().min(0).max(1),
  /** ISO-8601 of the account's first day. */
  memberSince: z.string(),
  /** Place by lifetime coins among members who are not hidden; null when unranked. */
  rank: z.number().int().positive().nullable(),
  totalMembers: z.number().int().nonnegative(),
  stats: profileStatsSchema,
  badges: z.array(profileBadgeSchema),
  /** 0–100, and what would raise it (RULES P6). */
  completeness: z.number().int().min(0).max(100),
  gaps: z.array(profileGapSchema),
  trustTier: z.enum(['trusted', 'normal', 'watch', 'restricted', 'banned']),
});
export type ProfileSummary = z.infer<typeof profileSummarySchema>;

/**
 * The choices a member makes about their own data (RULES P7). Deliberately
 * short: every switch here changes something the server actually does, so
 * there is nothing on this screen that only pretends to be a setting.
 */
export const privacySettingsSchema = z.object({
  /** Off drops this account's `POST /events` rows on arrival. */
  analytics: z.boolean(),
  /** Off skips any notification marked as a targeted offer. */
  personalisedOffers: z.boolean(),
  /** Off means a referral never names this member to the friend who invited them. */
  shareNameWithReferrer: z.boolean(),
});
export type PrivacySettings = z.infer<typeof privacySettingsSchema>;

/** A device with a live session, as the security screen lists them. */
export const accountSessionSchema = z.object({
  id: z.string(),
  platform: z.enum(['ios', 'android']),
  model: z.string().nullable().default(null),
  brand: z.string().nullable().default(null),
  osVersion: z.string().nullable().default(null),
  appVersion: z.string().nullable().default(null),
  firstSeenAt: z.string().nullable().default(null),
  lastSeenAt: z.string().nullable().default(null),
  /** The phone asking. It cannot revoke itself — signing out is how that is done. */
  isCurrent: z.boolean().default(false),
});
export type AccountSession = z.infer<typeof accountSessionSchema>;

/**
 * Where a deletion stands (RULES P5). Scheduled rather than immediate: the
 * grace window is what makes a tap in anger recoverable, and signing in
 * during it is enough to call it off.
 */
/**
 * How the member proves it is them before deleting (RULES O16): the
 * account's own way in. `apple` wherever Apple is connected — that sign-in
 * is also what lets the server revoke the Apple authorisation — then the
 * password, then Google, then Facebook for an account that has neither
 * (RULES O18).
 */
export const deletionConfirmationSchema = z.enum([
  'password',
  'apple',
  'google',
  'facebook',
]);
export type DeletionConfirmation = z.infer<typeof deletionConfirmationSchema>;

export const accountDeletionSchema = z.object({
  /** ISO-8601 when it was asked for, or null when nothing is scheduled. */
  scheduledAt: z.string().nullable(),
  /** ISO-8601 when the data actually goes. */
  purgeAt: z.string().nullable(),
  reason: z.string().nullable(),
  graceDays: z.number().int().positive(),
  confirmWith: deletionConfirmationSchema.default('password'),
});
export type AccountDeletion = z.infer<typeof accountDeletionSchema>;

/**
 * The ways into an account (RULES O15): a password, and each provider
 * identity connected to it. `canDisconnect` is the server's answer to
 * "would this leave the account with no way in", so the app does not keep
 * its own copy of that rule.
 */
export const signInProviderSchema = z.enum(['google', 'apple', 'facebook']);
export type SignInProvider = z.infer<typeof signInProviderSchema>;

export const signInMethodsSchema = z.object({
  password: z.boolean(),
  /** How a change to the account — its email — is confirmed (RULES O17). */
  confirmChangesWith: deletionConfirmationSchema.default('password'),
  providers: z.array(
    z.object({
      provider: signInProviderSchema,
      linked: z.boolean(),
      canDisconnect: z.boolean(),
    }),
  ),
});
export type SignInMethods = z.infer<typeof signInMethodsSchema>;

export const supportCategorySchema = z.enum([
  'account',
  'coins',
  'orders',
  'tracking',
  'payments',
  /** Data, consent and account safety — the help centre's own shelf for it. */
  'privacy',
  'other',
]);
export type SupportCategory = z.infer<typeof supportCategorySchema>;

/**
 * The glyphs a help topic may wear, and the washes behind them. Closed on
 * purpose: the row is drawn by the app, so a name it cannot draw would be a
 * blank tile. A new glyph ships with a release; the titles, the order and
 * which shelf a row opens do not (⚙ `support.topics`).
 */
export const supportIconSchema = z.enum([
  'question',
  'mail',
  'alert',
  'package',
  'coins',
  'user',
  'shield',
  'guide',
]);
export type SupportIcon = z.infer<typeof supportIconSchema>;

export const supportTintSchema = z.enum([
  'primary',
  'brandAccent',
  'success',
  'warning',
  'destructive',
  'gold',
  'purple',
]);
export type SupportTint = z.infer<typeof supportTintSchema>;

/** What a help row opens when it is tapped. */
export const supportTopicKindSchema = z.enum([
  /** A shelf of articles — all of them, or one category's. */
  'faq',
  /** The ways support can be reached. */
  'contact',
  /** The form that opens a ticket. */
  'report',
  /** The step-by-step guide to the app. */
  'guide',
]);
export type SupportTopicKind = z.infer<typeof supportTopicKindSchema>;

/** One row on the help centre's front page. */
export const supportTopicSchema = z.object({
  id: z.string(),
  title: z.string(),
  subtitle: z.string(),
  kind: supportTopicKindSchema,
  /** Which shelf a `faq` row opens; null for all of them, and for the rest. */
  category: supportCategorySchema.nullable().default(null),
  icon: supportIconSchema,
  tint: supportTintSchema,
  /**
   * How many articles sit behind it, counted as the row is served; null
   * where the row is not a shelf. A row whose shelf is empty is not sent
   * at all, so the page never offers a door onto nothing.
   */
  count: z.number().int().nonnegative().nullable().default(null),
});
export type SupportTopic = z.infer<typeof supportTopicSchema>;

/**
 * A way of reaching support, ready to open: the app hands `url` straight to
 * the OS rather than assembling `mailto:` or `tel:` itself, so a change of
 * number or address never needs a release.
 */
export const supportChannelSchema = z.object({
  kind: z.enum(['email', 'phone', 'whatsapp']),
  label: z.string(),
  /** What the member reads — the address, the number as it is dialled. */
  value: z.string(),
  url: z.string(),
  note: z.string().nullable().default(null),
});
export type SupportChannel = z.infer<typeof supportChannelSchema>;

/**
 * The help centre's front page in one answer (RULES P12): the rows, how to
 * reach a human, and what we promise about answering.
 *
 * The promise is the server's to make — "we usually reply within 24 hours"
 * is a commitment support has to be able to change without an app release,
 * and a screen that invented it could promise what nobody can keep.
 */
export const supportHomeSchema = z.object({
  topics: z.array(supportTopicSchema),
  /** The card at the foot of the page, and what its button does. */
  chat: z.object({
    title: z.string(),
    subtitle: z.string(),
    /** "We usually reply within 24 hours." */
    responseTime: z.string(),
    /**
     * A conversation already going, which "Chat Now" carries on; null when
     * there is none and the button opens a new one.
     */
    openTicketId: z.string().nullable().default(null),
  }),
  channels: z.array(supportChannelSchema),
  /** When support is at their desks; null when the line is always open. */
  hours: z.string().nullable().default(null),
});
export type SupportHome = z.infer<typeof supportHomeSchema>;

/** One step of the app guide: what to do, and what it gets you. */
export const appGuideStepSchema = z.object({
  title: z.string(),
  body: z.string(),
});

/** One chapter of the guide — "Earning coins", in the order it is read. */
export const appGuideSectionSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  icon: supportIconSchema,
  tint: supportTintSchema,
  steps: z.array(appGuideStepSchema),
});
export type AppGuideSection = z.infer<typeof appGuideSectionSchema>;

export const appGuideSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  sections: z.array(appGuideSectionSchema),
});
export type AppGuide = z.infer<typeof appGuideSchema>;

export const supportFaqSchema = z.object({
  id: z.string(),
  category: supportCategorySchema,
  question: z.string(),
  answer: z.string(),
});
export type SupportFaq = z.infer<typeof supportFaqSchema>;

export const supportTicketStatusSchema = z.enum([
  'open',
  'in_progress',
  'resolved',
  'closed',
]);
export type SupportTicketStatus = z.infer<typeof supportTicketStatusSchema>;

export const supportMessageSchema = z.object({
  id: z.string(),
  /** Who wrote it. Support replies are written by a human in the admin tool. */
  from: z.enum(['user', 'support']),
  body: z.string(),
  createdAt: z.string(),
});
export type SupportMessage = z.infer<typeof supportMessageSchema>;

export const supportTicketSchema = z.object({
  id: z.string(),
  /** Short, quotable in an email — "VK-7Q2M". */
  reference: z.string(),
  subject: z.string(),
  category: supportCategorySchema,
  status: supportTicketStatusSchema,
  messages: z.array(supportMessageSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SupportTicket = z.infer<typeof supportTicketSchema>;

/** What the About screen shows, judged against the version that asked. */
export const appAboutSchema = z.object({
  name: z.string(),
  company: z.string(),
  /** The caller's own version, echoed so the screen never has to guess. */
  version: z.string(),
  build: z.string().nullable(),
  latestVersion: z.string().nullable(),
  minVersion: z.string(),
  /** The caller is below `minVersion` and the API will refuse it. */
  updateRequired: z.boolean(),
  /** There is a newer release than the caller's, but theirs still works. */
  updateAvailable: z.boolean(),
  storeUrl: z.string(),
  releaseNotes: z.array(
    z.object({
      version: z.string(),
      releasedAt: z.string().nullable(),
      notes: z.string().nullable(),
    }),
  ),
  links: z.object({
    privacy: z.string(),
    terms: z.string(),
    licenses: z.string(),
    /**
     * The website's Photo credits page (D-142). Optional: a server from
     * before it does not send one, and the row is simply not shown.
     */
    photoCredits: z.string().optional(),
    website: z.string(),
  }),
  supportEmail: z.string(),
});
export type AppAbout = z.infer<typeof appAboutSchema>;

// ─── Updating the app ──────────────────────────────────────────────────────

/**
 * What this build must do about its own version.
 *
 * `hard` is a wall: the API has retired this build and the app shows one
 * screen until the store has been visited. `soft` is a knock: there is
 * something newer, this build still works, and the member may say "later".
 * `none` is silence, which is the answer on almost every launch.
 */
export const updateUrgencySchema = z.enum(['none', 'soft', 'hard']);
export type UpdateUrgency = z.infer<typeof updateUrgencySchema>;

/** `GET /app/update` — the server's verdict on the caller's own version. */
export const appUpdateSchema = z.object({
  status: updateUrgencySchema,
  installed: z.object({ version: z.string(), build: z.string().nullable() }),
  latest: z
    .object({
      version: z.string(),
      build: z.string().nullable(),
      releasedAt: z.string().nullable(),
      /** What is new, as the release says it — the soft prompt shows it. */
      notes: z.string().nullable(),
    })
    .nullable(),
  minVersion: z.string(),
  storeUrl: z.string(),
  /** Every word is the server's, so a wall can be reworded without a release. */
  title: z.string(),
  message: z.string(),
  actionLabel: z.string(),
  /** The way out of a soft prompt; null on a hard one, which has none. */
  laterLabel: z.string().nullable(),
  dismissible: z.boolean(),
  /** How long a dismissed soft prompt stays quiet. */
  remindAfterHours: z.number().int().positive().nullable(),
  reason: z.string().nullable(),
});
export type AppUpdate = z.infer<typeof appUpdateSchema>;

// ─── The launcher icon ─────────────────────────────────────────────────────

/**
 * `GET /app/icon` — which launcher icon this phone should show (RULES DV13).
 *
 * Keys, not pictures: an icon has to be inside the build to be shown, so a
 * key this build does not carry is ignored and the phone keeps `base`.
 */
export const appIconSchema = z.object({
  /** The everyday icon. */
  base: z.string(),
  /** A festive icon that is on right now, or null. A member may turn these off. */
  festive: z.string().nullable(),
});
export type AppIconDecision = z.infer<typeof appIconSchema>;

// ─── Maintenance ───────────────────────────────────────────────────────────

/**
 * `GET /app/status` — whether the app is in maintenance, and what that means
 * for this caller (RULES DV14). Asked on launch, on every return to the
 * foreground, and every half minute while maintenance is on.
 */
export const appStatusSchema = z.object({
  maintenance: z.object({
    /** On: members are shown the maintenance screen instead of the app. */
    active: z.boolean(),
    /** This caller is a tester or staff and carries on — with a strip, not the screen. */
    bypass: z.boolean(),
    title: z.string(),
    message: z.string(),
    /** When the team expects to be back, where they said; null otherwise. */
    endsAt: z.string().nullable(),
  }),
});
export type AppStatus = z.infer<typeof appStatusSchema>;

// ─── Streak ────────────────────────────────────────────────────────────────

/** An unbroken run of counting days, both ends included. */
export const streakRunSchema = z.object({
  length: z.number().int().positive(),
  /** `YYYY-MM-DD`. */
  start: z.string(),
  /** `YYYY-MM-DD`. */
  end: z.string(),
});
export type StreakRun = z.infer<typeof streakRunSchema>;

/** One rung of the milestone ladder (⚙ `coins.streakMilestones`, RULES S8). */
export const streakMilestoneSchema = z.object({
  days: z.number().int().positive(),
  coins: z.number().nonnegative(),
  /** Reached by the longest streak on record — once reached, it stays reached. */
  achieved: z.boolean(),
  /** The coins are in the ledger. Can trail `achieved` by a sync. */
  paid: z.boolean(),
});
export type StreakMilestone = z.infer<typeof streakMilestoneSchema>;

/**
 * `GET /streak` — every figure the streak screen shows, worked out by the
 * server from the days it recorded (RULES §S). The calendar and the figures
 * read the same day lists, so they cannot disagree.
 */
export const streakSummarySchema = z.object({
  /** The user's today, `YYYY-MM-DD`, as the server counts it. */
  today: z.string(),
  currentStreak: z.number().int().nonnegative(),
  longestStreak: streakRunSchema.nullable(),
  /** Days earned by the rules in `howToEarn`, `YYYY-MM-DD`, oldest first. */
  completedDays: z.array(z.string()),
  /** Days a freeze or a restore covered, `YYYY-MM-DD`, oldest first. */
  protectedDays: z.array(z.string()),
  freezesAvailable: z.number().int().nonnegative(),
  /** The most freezes that can be held at once (⚙). */
  maxFreezes: z.number().int().nonnegative(),
  /** Today already counts — earned, or frozen. */
  todayCovered: z.boolean(),
  /** Today counts because of a freeze. */
  todayFrozen: z.boolean(),
  /** There is a recent gap a restore would bridge (RULES S6). */
  canRestore: z.boolean(),
  /** The days a restore would cover, `YYYY-MM-DD`. Empty when `canRestore` is false. */
  restoreGap: z.array(z.string()),
  restoreCostCoins: z.number().nonnegative(),
  restoreWindowDays: z.number().int().positive(),
  milestones: z.array(streakMilestoneSchema),
  /** The next rung above the current run, or null past the top. */
  nextMilestone: streakMilestoneSchema.nullable(),
  /** What makes a day count, worded by the server from its rules. */
  howToEarn: z.string(),
});
export type StreakSummary = z.infer<typeof streakSummarySchema>;

/** `POST /streak/restore`: the streak after the restore, and the wallet after the debit. */
export const streakRestoreResultSchema = z.object({
  streak: streakSummarySchema,
  balance: z.number().nonnegative(),
});
export type StreakRestoreResult = z.infer<typeof streakRestoreResultSchema>;

/**
 * How one day of the streak history went.
 *
 * `frozen` and `restored` are kept apart from `completed` rather than folded
 * into it: all three keep the run alive, but only one of them was walked, and
 * a history that drew them the same way would let a member believe they had
 * earned a run they had paid for.
 */
export const streakHistoryStatusSchema = z.enum([
  'completed',
  'frozen',
  'restored',
  'missed',
]);
export type StreakHistoryStatus = z.infer<typeof streakHistoryStatusSchema>;

/** One day on the streak's record. */
export const streakHistoryDaySchema = z.object({
  /** `YYYY-MM-DD`. */
  date: z.string(),
  /**
   * Which day of its own run this was — the "Day 18" on the row. Null for a
   * day no run covers, which is every missed one.
   */
  day: z.number().int().positive().nullable().default(null),
  status: streakHistoryStatusSchema,
  /**
   * What carried the day, in the server's words — "10,428 steps", "Workout
   * completed", "Freeze used", "Restored (50 coins)". Worded here because
   * what a restore cost is the ledger's to say, not the app's.
   */
  detail: z.string(),
  /** Verified steps that day, for a row that wants the figure itself. */
  steps: z.number().nonnegative().default(0),
});
export type StreakHistoryDay = z.infer<typeof streakHistoryDaySchema>;

/**
 * `GET /streak/history`: the streak's record, newest first, paged back from
 * today to the first day that ever counted.
 *
 * Missed days are in it. They are not rows in the database — a day that did
 * not count is simply absent — but they are the whole reason a member opens
 * the history, so the server fills the gaps rather than leaving the app to
 * infer them from what is missing.
 */
export const streakHistoryPageSchema = z.object({
  data: z.array(streakHistoryDaySchema),
  /** The day to continue before, or null once the first day is on screen. */
  nextCursor: z.string().nullable().default(null),
  /** Days from the first that ever counted to today, missed ones included. */
  total: z.number().int().nonnegative(),
});
export type StreakHistoryPage = z.infer<typeof streakHistoryPageSchema>;

/**
 * How one day went, on the day's own screen.
 *
 * The record's four states (`streakHistoryStatusSchema`) plus `upcoming`: the
 * calendar can be paged into the current month's future days, and a day that
 * has not happened yet is not a missed one.
 */
export const streakDayStatusSchema = z.enum([
  'completed',
  'frozen',
  'restored',
  'missed',
  'upcoming',
]);
export type StreakDayStatus = z.infer<typeof streakDayStatusSchema>;

/**
 * One figure on the day, already worded and formatted by the server.
 *
 * `id` is not an enum on purpose: the server decides which figures a day is
 * worth showing, and a day that starts carrying a new one must not make an
 * installed build fail to parse it (RULES X2). The app draws an icon for the
 * ids it knows and a neutral one for the rest.
 */
export const streakDayMetricSchema = z.object({
  /** `steps`, `distance`, `activeMinutes`, `calories`, `workouts`, `water`, `food`, … */
  id: z.string(),
  label: z.string(),
  /** Ready to print — "3.4 km", "2,100 ml". */
  value: z.string(),
  /** The line under it — "Goal 3,000 ml" — or null. */
  caption: z.string().nullable().default(null),
});
export type StreakDayMetric = z.infer<typeof streakDayMetricSchema>;

/**
 * `GET /streak/day?date=` — one day of the streak in full, opened from a cell
 * of the calendar or a row of the record.
 *
 * Everything on it is the server's. What makes a day count is config (⚙
 * `streak.earnedBy`, RULES S9), what a restore cost is the ledger's to say,
 * and whether a day can still be bought back depends on a window the app does
 * not own — so the app words none of it.
 *
 * `previousDate` and `nextDate` are how the screen pages a day at a time
 * without having to know where the record starts: the server stops at the
 * first day it ever recorded and at today.
 */
export const streakDayDetailSchema = z.object({
  /** The day this is about, `YYYY-MM-DD`. */
  date: z.string(),
  /** The user's today, as the server counts it, so the screen agrees with the calendar. */
  today: z.string(),
  status: streakDayStatusSchema,
  /** The headline — "Day 18 of your current streak", "Day missed". */
  title: z.string(),
  /** The line under it — "10,428 steps", "Freeze used", "Restored (50 coins)". */
  detail: z.string(),
  /**
   * Which day of its own run this was — the "Day 18". Null for a day no run
   * covers, which is every missed and every upcoming one.
   */
  day: z.number().int().positive().nullable().default(null),
  /** The run the day belongs to, for "Day 18 of 23". Null when none does. */
  run: streakRunSchema.nullable().default(null),
  /** The day counts towards a streak — earned, frozen or restored (RULES S1). */
  counted: z.boolean(),
  /** Verified steps on the day, and the goal they are read against. */
  steps: z.number().nonnegative().default(0),
  stepGoal: z.number().int().positive(),
  goalMet: z.boolean().default(false),
  /** The day's steps passed the checks (RULES A20). Unverified steps never earn a day. */
  verified: z.boolean().default(false),
  /** The day's other figures, in the order the server wants them read. */
  metrics: z.array(streakDayMetricSchema),
  /** Coins the day moved, net — a restore that covered it counts against it. */
  coinsEarned: z.number().default(0),
  /** What can still be done about the day, in the server's words, or null. */
  note: z.string().nullable().default(null),
  /** The day before on the record, or null at the first day there is. */
  previousDate: z.string().nullable().default(null),
  /** The day after, or null on today — there is nothing past it to look at. */
  nextDate: z.string().nullable().default(null),
});
export type StreakDayDetail = z.infer<typeof streakDayDetailSchema>;

/**
 * One thing that happened on the day: the step goal being reached, a workout,
 * coins in or out, a glass of water, something eaten.
 *
 * `kind` is an open string for the reason `streakDayMetricSchema.id` is
 * (RULES X2) — the day's log grows as the app does, and an installed build
 * draws what it knows and a dot for the rest.
 */
export const streakDayEventSchema = z.object({
  id: z.string(),
  /** `streak`, `workout`, `coins`, `water`, `meal`, … */
  kind: z.string(),
  title: z.string(),
  detail: z.string().nullable().default(null),
  /** When it happened, ISO; null for something the day carries without a time. */
  at: z.string().nullable().default(null),
  /** Coins the row moved, signed, or null when it moved none. */
  coins: z.number().nullable().default(null),
});
export type StreakDayEvent = z.infer<typeof streakDayEventSchema>;

/**
 * `GET /streak/day/events?date=&cursor=&limit=`: the day's log, newest first,
 * a page at a time.
 *
 * Paged rather than served whole because one day can hold a great many rows —
 * eight glasses of water, a day of meals, every coin movement — and the
 * screen above it must paint before they are all in. The cursor is an offset
 * into one day's log, which for a day that is over can never shift.
 */
export const streakDayEventsPageSchema = z.object({
  data: z.array(streakDayEventSchema),
  /** Where to continue, or null once the last row is on screen. */
  nextCursor: z.string().nullable().default(null),
  /** Rows the day has in all. */
  total: z.number().int().nonnegative(),
});
export type StreakDayEventsPage = z.infer<typeof streakDayEventsPageSchema>;

// ─── Leaderboard ───────────────────────────────────────────────────────────

/** One prize rung (⚙ `leaderboard.tiers`, RULES L7). */
export const rewardTierSchema = z.object({
  id: z.string(),
  fromRank: z.number().int().positive(),
  toRank: z.number().int().positive(),
  /** "Rank 1", "Rank 2 – 3". */
  label: z.string(),
  coins: z.number().nonnegative(),
  /** The gear on top of the coins, one item each. */
  perks: z.array(z.string()),
});
export type RewardTierInfo = z.infer<typeof rewardTierSchema>;

/**
 * `GET /leaderboard/reward-tiers`: what each place pays and how a place is
 * won, worded by the server from the rules in force — so a changed prize or
 * score weight never needs a release.
 */
export const leaderboardRulesSchema = z.object({
  /** The board's country, for people — "India". */
  scope: z.string(),
  tiers: z.array(rewardTierSchema),
  /** The rules in the order they happen to the user. */
  howItWorks: z.array(z.object({ title: z.string(), detail: z.string() })),
  /** The line under the tiers. */
  note: z.string(),
  /**
   * The three lines across the top of the screen (⚙ `leaderboard.banner`).
   *
   * Optional on the wire: a build installed before this existed never reads
   * it, and one talking to a server that does not send it falls back to the
   * copy it shipped with. Marketing's line about winning things is the most
   * likely string in the app to be rewritten and was the one that needed a
   * release (D-89).
   */
  banner: z
    .object({ kicker: z.string(), title: z.string(), subtitle: z.string() })
    .optional(),
});
export type LeaderboardRules = z.infer<typeof leaderboardRulesSchema>;

export const leaderboardPeriodSchema = z.object({
  /** The week's Monday, `YYYY-MM-DD` — the period's id. */
  id: z.string(),
  start: z.string(),
  /** The week's Sunday, `YYYY-MM-DD`. */
  end: z.string(),
  /** ISO-8601: when the week ends in the board's zone. */
  resetsAt: z.string(),
  /** ISO 3166-1 alpha-2 — the country the board is scoped to (RULES L2). */
  country: z.string(),
  status: z.enum(['live', 'closed']),
});
export type LeaderboardPeriod = z.infer<typeof leaderboardPeriodSchema>;

/** `GET /leaderboard`: this week's board, a page of it, and the caller's own place. */
export const leaderboardBoardSchema = z.object({
  period: leaderboardPeriodSchema,
  /** In rank order (RULES L5: no two share a rank). */
  entries: z.array(leaderboardEntrySchema),
  /** Where this page starts, and how many it was served (L2b). */
  offset: z.number().int().nonnegative().default(0),
  limit: z.number().int().positive().default(50),
  /**
   * The board's own length — everyone scoring, up to ⚙
   * `leaderboard.boardSize`. Not `ranked`: the board is the top 50 and the
   * country may hold thousands.
   */
  total: z.number().int().nonnegative().default(0),
  /** Whether another page exists above this one. */
  hasMore: z.boolean().default(false),
  /** The caller's place; null until they have scored this week. */
  me: z
    .object({
      rank: z.number().int().positive(),
      score: z.number().nonnegative(),
      /** What the place would pay if the week ended now. */
      coins: z.number().nonnegative(),
      /** Share of the ranked who are at or below the caller, 0–100. */
      percentile: z.number().min(0).max(100),
    })
    .nullable(),
  /** How many have a score this week. */
  ranked: z.number().int().nonnegative(),
});
export type LeaderboardBoard = z.infer<typeof leaderboardBoardSchema>;

/** `GET /leaderboard/history`: the caller's record over the weeks that have closed. */
export const leaderboardHistorySchema = z.object({
  bestRank: z.number().int().positive().nullable(),
  /** The last day of the week the best rank was won, `YYYY-MM-DD`. */
  bestRankAchievedOn: z.string().nullable(),
  topTenFinishes: z.number().int().nonnegative(),
  /** Leaderboard coins actually paid. */
  rewardCoinsEarned: z.number().nonnegative(),
  /** Weeks that won gear. */
  rewardsWon: z.number().int().nonnegative(),
  /** Newest first. */
  periods: z.array(
    z.object({
      id: z.string(),
      start: z.string(),
      end: z.string(),
      rank: z.number().int().positive(),
      score: z.number().nonnegative(),
      /** Coins actually credited for the week. */
      coins: z.number().nonnegative(),
      /**
       * What the place *won* by the tiers in force at the close, which is
       * not always what was paid (D-90). A zero `coins` against a `won` of
       * 5,000 is the whole reason `state` exists.
       */
      won: z.number().nonnegative().default(0),
      /** The gear the place won, if any. */
      perks: z.array(z.string()).default([]),
      /**
       * How the week ended for this member:
       *
       *   `paid`    the coins are in the wallet
       *   `held`    the place pays and prizes were not running at the close
       *   `skipped` the place was under review (RULES L9)
       *   `none`    the place is below the last one that pays
       */
      state: z.enum(['paid', 'held', 'skipped', 'none']).default('none'),
      /** Why, in the server's words (⚙ `leaderboard.outcomes`). */
      reason: z.string().default(''),
    }),
  ),
  /**
   * Coins the places won that were never credited — the sum of every `held`
   * week. Worth a line of its own: a member looking at "2,350 earned" has
   * no way to know that another 5,000 was won and not paid.
   */
  rewardCoinsHeld: z.number().nonnegative().default(0),
  /** Whether prizes are being credited *now* (⚙ `coins.steps.enabled`). */
  prizesRunning: z.boolean().default(true),
});
export type LeaderboardHistory = z.infer<typeof leaderboardHistorySchema>;

// ─── Hydration ─────────────────────────────────────────────────────────────

/**
 * How much water the server will take, and where it starts objecting
 * (RULES Y1b).
 *
 * Carried on every day payload rather than fetched once, so the app can ask
 * "would this tap be too much?" before it sends anything, and can never be
 * working from a stale copy of a limit the server has since moved. Four
 * numbers is a cheap price for a client that is always right about them.
 */
export const hydrationLimitsSchema = z.object({
  /** The smallest and largest single drink. */
  minMl: z.number().int().positive(),
  maxMl: z.number().int().positive(),
  /** A day beyond this is refused outright: no real day looks like it. */
  maxDailyMl: z.number().int().positive(),
  /** Past this in a day, the app asks before logging rather than refusing. */
  confirmAboveMl: z.number().int().positive(),
  /** Past this in `hourlyMinutes`, the app asks: this is the rate that harms. */
  hourlyMl: z.number().int().positive(),
  hourlyMinutes: z.number().int().positive(),
});
export type HydrationLimits = z.infer<typeof hydrationLimitsSchema>;

/**
 * The server's health note about a day's intake, or null when there is
 * nothing to say.
 *
 * Worded by the server (⚙ `hydration.caution*`) rather than the app: this is
 * the one place hydration touches on health rather than habit, and the
 * sentence a user reads about diluting their blood salts should be
 * changeable without shipping a release.
 */
export const hydrationCautionSchema = z.object({
  /** `high` is the day's total; `rate` is how fast it went in. */
  kind: z.enum(['high', 'rate']),
  title: z.string(),
  message: z.string(),
});
export type HydrationCaution = z.infer<typeof hydrationCautionSchema>;

/** `GET /hydration/today`, and the answer to every log and delete: one day's water. */
export const hydrationDaySchema = z.object({
  /** The user's day, `YYYY-MM-DD`, as the server counts it. */
  date: z.string(),
  consumedMl: z.number().int().nonnegative(),
  /** The user's own goal (`/me/settings`). */
  goalMl: z.number().int().positive(),
  /** Newest first. */
  entries: z.array(hydrationEntrySchema),
  limits: hydrationLimitsSchema,
  /** Null on an ordinary day, which is almost every day. */
  caution: hydrationCautionSchema.nullable(),
});
export type HydrationDay = z.infer<typeof hydrationDaySchema>;

/** One day in the history, as `GET /hydration/history` lists it. */
export const hydrationHistoryDaySchema = z.object({
  date: z.string(),
  consumedMl: z.number().int().nonnegative(),
  /** The goal in force now, so every row is read against the same target. */
  goalMl: z.number().int().positive(),
  /** Whether the day reached the goal — the server's answer, not a division. */
  goalMet: z.boolean(),
  /** How many drinks were logged. Zero means nobody logged, not nobody drank. */
  entries: z.number().int().nonnegative(),
});
export type HydrationHistoryDay = z.infer<typeof hydrationHistoryDaySchema>;

/**
 * `GET /hydration/history?from=&to=`: a span of days and what it came to.
 *
 * The summary is the server's arithmetic, not the app's. Every figure here
 * is one the stats card already states for a different window, and two
 * screens dividing by a different denominator — days in the range, or days
 * that had any water — is how a history ends up disagreeing with the card
 * above it.
 */
export const hydrationHistorySchema = z.object({
  from: z.string(),
  to: z.string(),
  /** Newest first. */
  days: z.array(hydrationHistoryDaySchema),
  summary: z.object({
    /** Over the days that had any water; 0 when none did. */
    dailyAverageMl: z.number().int().nonnegative(),
    totalMl: z.number().int().nonnegative(),
    /** Days with at least one drink, and days in the span at all. */
    daysLogged: z.number().int().nonnegative(),
    daysInRange: z.number().int().positive(),
    /** Days at or above the goal ÷ days logged. */
    goalHitRatePercent: z.number().int().min(0).max(100),
    /** The longest run of days at or above the goal inside the span. */
    bestStreakDays: z.number().int().nonnegative(),
    /** The heaviest day, or null when nothing was logged at all. */
    bestDay: z
      .object({ date: z.string(), consumedMl: z.number().int().nonnegative() })
      .nullable(),
  }),
});
export type HydrationHistory = z.infer<typeof hydrationHistorySchema>;

/** `GET /hydration/stats`: the habit rather than the day (RULES Y4). */
export const hydrationStatsSchema = z.object({
  /** The longest run of days at or above the goal. */
  bestStreakDays: z.number().int().nonnegative(),
  /** Over the last 30 days that have any water logged. */
  dailyAverageMl: z.number().int().nonnegative(),
  /** Days at or above the goal ÷ days with any water, last 30 days. */
  goalHitRatePercent: z.number().int().min(0).max(100),
  /** Reminders that will actually arrive today. */
  reminderCount: z.number().int().nonnegative(),
});
export type HydrationStats = z.infer<typeof hydrationStatsSchema>;

/**
 * What one block of the plan will take (RULES Y5b).
 *
 * A block is a part of the day, so its times belong to that part of the day:
 * `period` is the half of the clock its picker offers and `maxTimes` is how
 * many times it holds. Both are the server's (⚙ `hydration.*`) so they can
 * be re-cut without a release; the app carries the same three blocks as its
 * offline fallback.
 */
export const reminderSlotRuleSchema = z.object({
  period: z.enum(['am', 'pm', 'any']),
  maxTimes: z.number().int().min(1).max(100),
});
export type ReminderSlotRule = z.infer<typeof reminderSlotRuleSchema>;

/** `GET/PUT /hydration/reminders`: the whole reminder plan (RULES Y5). */
export const hydrationReminderPlanSchema = z.object({
  /** The master switch. */
  enabled: z.boolean(),
  reminders: z.array(hydrationReminderSchema),
  /** The notification sound, by name. */
  sound: z.string(),
  vibration: z.boolean(),
  /** Weekday indices the plan repeats on, 0 = Monday. */
  repeatDays: z.array(z.number().int().min(0).max(6)),
  /**
   * What each block will take. Optional on the wire: a build installed
   * before this existed never sees it, and one talking to a server that
   * does not send it falls back to its own copy of the same three rules.
   */
  slots: z
    .object({
      morning: reminderSlotRuleSchema,
      afternoon: reminderSlotRuleSchema,
      evening: reminderSlotRuleSchema,
      custom: reminderSlotRuleSchema,
    })
    .optional(),
});
export type HydrationReminderPlan = z.infer<typeof hydrationReminderPlanSchema>;

/**
 * `GET /hydration/reminders/sounds`: the sounds a reminder may arrive with.
 *
 * Server-driven so the picker is never out of step with what the plan will
 * accept. The `id` is what `HydrationReminderPlan.sound` holds and what the
 * app names its own audio file after; an id the app has no file for falls
 * back to the device's default sound rather than arriving silent.
 */
export const reminderSoundSchema = z.object({
  id: z.string(),
  label: z.string(),
  /** One line under the label, saying what it sounds like. */
  description: z.string(),
});
export type ReminderSound = z.infer<typeof reminderSoundSchema>;

// ─── Content ───────────────────────────────────────────────────────────────

export const contentTopicSchema = z.enum([
  'motivation',
  'hydration',
  'reminders',
  'nutrition',
  'health',
  'heart_rate',
  'blood_pressure',
]);
export type ContentTopic = z.infer<typeof contentTopicSchema>;

/** `GET /content/tips/:topic`: the day's tip or quote for one place in the app. */
export const contentTipSchema = z.object({
  id: z.string(),
  topic: contentTopicSchema,
  /** A heading, where the card has room for one. */
  title: z.string().nullable(),
  text: z.string(),
});
export type ContentTip = z.infer<typeof contentTipSchema>;

/** The screens the server may put a referral card on. */
export const referralScreenSchema = z.enum([
  'home',
  'wallet',
  'shop',
  'challenges',
  'nutrition',
  'health',
  'hydration',
  'streak',
  'analytics',
  'account',
]);
export type ReferralScreen = z.infer<typeof referralScreenSchema>;

/** Which of the app's tints the card is drawn in. A name; the palette is the app's. */
export const referralAccentSchema = z.enum([
  'brand',
  'primary',
  'success',
  'gold',
]);
export type ReferralAccent = z.infer<typeof referralAccentSchema>;

/**
 * Where down the screen the banner sits. Three anchors, because each is a gap
 * the screen was built to open — not a free coordinate.
 */
export const referralPositionSchema = z.enum(['top', 'middle', 'bottom']);
export type ReferralPosition = z.infer<typeof referralPositionSchema>;

/**
 * One invite card, as the screen it belongs to should draw it.
 *
 * Every word is the server's and its placeholders are already filled, so the
 * app cannot promise a reward the economy is not paying. The accent is a
 * token name rather than a colour: the server decides *which* of the app's
 * tints, the app decides what that tint is in each theme.
 */
export const referralCardSchema = z.object({
  id: z.string(),
  screen: referralScreenSchema,
  title: z.string(),
  message: z.string(),
  ctaLabel: z.string().default('Invite friends'),
  accent: referralAccentSchema.default('brand'),
  /** Defaulted, so a server from before this shipped still puts it at the foot. */
  position: referralPositionSchema.default('bottom'),
  emoji: z.string().default('\u{1F381}'),
  /** Coins per friend who qualifies, as the server is paying them. */
  inviterCoins: z.number().nonnegative().default(0),
  inviteeCoins: z.number().nonnegative().default(0),
});
export type ReferralCard = z.infer<typeof referralCardSchema>;

/**
 * `GET /content/referral-cards`: every screen's card in one answer.
 *
 * One read for the whole app rather than one per screen — the cards change
 * once a day, and ten screens asking ten times would be ten round trips to
 * say the same thing. A screen with no card is absent from the map, and the
 * screen then draws nothing.
 */
export const referralCardsSchema = z.object({
  cards: z.record(z.string(), referralCardSchema),
});
export type ReferralCards = z.infer<typeof referralCardsSchema>;

// ─── Home (RULES P23) ──────────────────────────────────────────────────────

/**
 * The blocks Home is built from, each one a thing the app knows how to draw.
 *
 * The header, the step-counting prompt, the campaign banner and the invite
 * cards are not among them: those are the server's own decisions about one
 * member, made elsewhere, and a layout that could switch them off would be a
 * second switch for the same thing.
 */
export const APP_HOME_SECTION_IDS = [
  'stepGoal',
  'activity',
  'savingFor',
  'weeklySteps',
  'quickActions',
  'challenges',
  'foods',
  'hydration',
  'products',
  'leaderboard',
  'motivation',
] as const;
export const appHomeSectionIdSchema = z.enum(APP_HOME_SECTION_IDS);
export type AppHomeSectionId = z.infer<typeof appHomeSectionIdSchema>;

/** The blocks drawn under a heading the operator words; the rest carry their own. */
export const APP_HOME_TITLED_SECTIONS: readonly AppHomeSectionId[] = [
  'challenges',
  'foods',
  'products',
  'leaderboard',
];

/**
 * One block of Home, in the order it is drawn. `title` is the heading over a
 * block that has one (the recommendation shelves, the challenges, the
 * leaderboard) and null over one that carries its own.
 *
 * `id` is a plain string on the wire, not the enum: a block a later server
 * adds reaches builds that cannot draw it, and they skip it rather than
 * failing the whole layout.
 */
export const appHomeSectionSchema = z.object({
  id: z.string(),
  title: z.string().nullable().default(null),
});
export type AppHomeSection = z.infer<typeof appHomeSectionSchema>;

/** `GET /content/home`: the blocks that are switched on, top to bottom. */
export const appHomeLayoutSchema = z.object({
  sections: z.array(appHomeSectionSchema).default([]),
});
export type AppHomeLayout = z.infer<typeof appHomeLayoutSchema>;

/**
 * What Home draws when the server has not said — before the first answer,
 * offline on a first launch, or against a server that predates the layout.
 * The server's shipped list, so a phone that cannot ask draws what an
 * untouched panel would have sent.
 */
export const DEFAULT_APP_HOME_LAYOUT: AppHomeLayout = {
  sections: [
    { id: 'stepGoal', title: null },
    { id: 'activity', title: null },
    { id: 'savingFor', title: null },
    { id: 'weeklySteps', title: null },
    { id: 'quickActions', title: null },
    { id: 'challenges', title: 'Your challenges' },
    { id: 'foods', title: 'Recommended food' },
    { id: 'hydration', title: null },
    { id: 'products', title: 'Recommended products' },
    { id: 'leaderboard', title: 'This week’s leaderboard' },
    { id: 'motivation', title: null },
  ],
};

// ─── Campaign banners (RULES M13) ──────────────────────────────────────────

/** The three places a campaign banner can stand. */
export const campaignPlacementSchema = z.enum(['home', 'shop', 'nutrition']);
export type CampaignPlacement = z.infer<typeof campaignPlacementSchema>;

/**
 * One campaign banner for this member, words filled in by the server.
 *
 * Every field but the id is defaulted, so a banner the server grows a field
 * for still parses here, and the accent is a token name for the app's own
 * palette, as on the invite card. An unknown placement is dropped by the
 * list's own parse rather than failing the whole answer.
 */
export const campaignBannerSchema = z.object({
  id: z.string(),
  placement: z.string(),
  title: z.string().default(''),
  message: z.string().default(''),
  ctaLabel: z.string().default('Open'),
  /** A tap link (`shop`, `nutrition`, `product:<id>`), opened like a notification's. */
  link: z.string().nullable().default(null),
  accent: z.string().default('brand'),
  emoji: z.string().default('\u{1F381}'),
  /** A coupon code to show while it is live. */
  coupon: z
    .object({ code: z.string(), title: z.string() })
    .nullable()
    .default(null),
});
export type CampaignBanner = z.infer<typeof campaignBannerSchema>;

/** `GET /content/campaign-banners`: the newest live banner for each place, usually none. */
export const campaignBannersSchema = z.object({
  banners: z.array(campaignBannerSchema).default([]),
});
export type CampaignBanners = z.infer<typeof campaignBannersSchema>;

// ─── App-open pop-ups (RULES M14) ──────────────────────────────────────────

/**
 * One window the app shows as it opens — an offer, a new product, a
 * sponsor's ad — chosen, ordered and worded by the server for this member.
 *
 * Every field but the id is defaulted, so a pop-up the server grows a field
 * for still parses; a layout or shape this build does not know is read as
 * the nearest one it does (`resolveLaunchPopup`), never as an error.
 */
export const launchPopupSchema = z.object({
  id: z.string(),
  /** `image` — the picture is the ad; `card` — words, maybe a picture; `fullscreen` — the picture fills the screen. */
  layout: z.string().default('image'),
  imageUrl: z.string().nullable().default(null),
  /** Width:height of the picture, so the window has its size before the picture loads. */
  aspect: z.string().default('4:5'),
  title: z.string().nullable().default(null),
  message: z.string().nullable().default(null),
  ctaLabel: z.string().nullable().default(null),
  dismissLabel: z.string().nullable().default(null),
  accent: z.string().default('brand'),
  emoji: z.string().nullable().default(null),
  /** "Sponsored" (with a name) for a paid ad; null for the app's own. */
  sponsor: z.string().nullable().default(null),
  /** A tap link (`shop`, `product:<id>`…) or an https address for the browser; null only closes. */
  link: z.string().nullable().default(null),
  coupon: z
    .object({ code: z.string(), title: z.string() })
    .nullable()
    .default(null),
  delaySeconds: z.number().default(1),
  closeAfterSeconds: z.number().default(0),
  backdropCloses: z.boolean().default(true),
  allowNeverAgain: z.boolean().default(false),
  /** Sent from the panel's "show it on this phone" — the member is a tester. */
  test: z.boolean().default(false),
});
export type LaunchPopup = z.infer<typeof launchPopupSchema>;

/** `GET /content/popups`: what to show as the app opens, usually nothing. */
export const launchPopupsSchema = z.object({
  mode: z.string().default('carousel'),
  /** Seconds a carousel stays on one before moving on; 0 waits for a swipe. */
  autoAdvanceSeconds: z.number().default(5),
  /** How long away makes a return to the app an open; 0 is cold starts only. */
  resumeAfterMinutes: z.number().default(30),
  popups: z.array(launchPopupSchema).default([]),
});
export type LaunchPopups = z.infer<typeof launchPopupsSchema>;
export type LaunchPopupTrigger = 'launch' | 'resume';
export type LaunchPopupAction = 'view' | 'tap' | 'close' | 'never';

// ─── Nutrition ─────────────────────────────────────────────────────────────

/** What a set of food adds up to. */
export const nutritionTotalsSchema = z.object({
  calories: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  carbsG: z.number().nonnegative(),
  fatsG: z.number().nonnegative(),
  fiberG: z.number().nonnegative().default(0),
});
export type NutritionTotals = z.infer<typeof nutritionTotalsSchema>;

/** The day's targets (RULES N4). */
export const nutritionGoalsSchema = z.object({
  calories: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  carbsG: z.number().nonnegative(),
  fatsG: z.number().nonnegative(),
});
export type NutritionGoals = z.infer<typeof nutritionGoalsSchema>;

/** How the user eats, which the diet plan is chosen by. */
export const nutritionPreferencesSchema = z.object({
  dietType: dietTypeSchema,
  mealPlan: mealPlanSchema,
  goal: nutritionGoalSchema,
});
export type NutritionPreferences = z.infer<typeof nutritionPreferencesSchema>;

/** `GET/PUT /nutrition/profile`: the targets, the preferences and the chosen plan. */
export const nutritionProfileSchema = z.object({
  goals: nutritionGoalsSchema,
  preferences: nutritionPreferencesSchema,
  /**
   * The plan the member picked from the library (RULES N10), or null while
   * the server is still choosing one from their preferences. A choice made by
   * hand outranks the preferences: it is the one the member can see the name
   * of, and silently replacing it when they change their diet type would
   * answer a question they did not ask.
   */
  selectedPlanId: z.string().nullable().default(null),
});
export type NutritionProfile = z.infer<typeof nutritionProfileSchema>;

/** `GET /nutrition/day`, and the answer to every log and delete: one day's food. */
export const nutritionDaySchema = z.object({
  /** `YYYY-MM-DD`. */
  date: z.string(),
  /** In the order they were logged. */
  entries: z.array(foodEntrySchema),
  totals: nutritionTotalsSchema,
  goals: nutritionGoalsSchema,
});
export type NutritionDay = z.infer<typeof nutritionDaySchema>;

/** One row of `GET /nutrition/days`: what a day came to. Every day asked for is present. */
export const nutritionDayTotalSchema = z.object({
  date: z.string(),
  /** How many things were logged, across every meal. */
  items: z.number().int().nonnegative(),
  calories: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  carbsG: z.number().nonnegative(),
  fatsG: z.number().nonnegative(),
});
export type NutritionDayTotal = z.infer<typeof nutritionDayTotalSchema>;

/** `GET /diet-plan?date=`: the plan for a day — the user's chosen one, else one from their preferences (RULES N6, N7, N10). */
export const dietPlanDaySchema = z.object({
  date: z.string(),
  /** In clock order. */
  meals: z.array(plannedMealSchema),
  totals: nutritionTotalsSchema,
  /** How many days the plan cycles through before it repeats. */
  cycleLength: z.number().int().positive(),
  /** What the plan was chosen by, for people — "Vegetarian · Balanced". */
  basis: z.string(),
  /** The plan this day came out of. Null only where the library is empty. */
  planId: z.string().nullable().default(null),
  /** Its name, for the screen's header — "Everyday Veg". */
  planName: z.string().default(''),
  /** Which day of the plan this is, counting from 1. */
  dayNumber: z.number().int().positive().default(1),
  /** True where the user picked this plan themselves rather than the server choosing it. */
  chosenByUser: z.boolean().default(false),
});
export type DietPlanDay = z.infer<typeof dietPlanDaySchema>;

/** One row of `GET /diet-plan/days`: a day's plan in brief. */
export const dietPlanDaySummarySchema = z.object({
  date: z.string(),
  meals: z.number().int().nonnegative(),
  calories: z.number().nonnegative(),
});
export type DietPlanDaySummary = z.infer<typeof dietPlanDaySummarySchema>;

/**
 * One row of `GET /diet-plans`: a plan the user may pick (RULES N10).
 *
 * A plan is a named programme of several days, not one day's menu: the
 * library is something a user browses and chooses from, and a row with no
 * name is nothing to choose between.
 */
export const dietPlanSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().default(''),
  emoji: z.string().default('🥗'),
  /** Who it is written for. */
  dietTypes: z.array(dietTypeSchema).default([]),
  mealPlans: z.array(mealPlanSchema).default([]),
  /** How many days it runs before it starts again. */
  dayCount: z.number().int().positive(),
  /** How many meals one of its days holds. */
  mealsPerDay: z.number().int().nonnegative().default(0),
  /** What an average day of it comes to. */
  perDay: nutritionTotalsSchema,
  /** True where it is made for the user's own diet type and meal plan. */
  suitsPreferences: z.boolean().default(false),
  /** True where it is the plan in force for this user. */
  selected: z.boolean().default(false),
});
export type DietPlanSummary = z.infer<typeof dietPlanSummarySchema>;

/** One day of a plan, as the library shows it — not tied to a date. */
export const dietPlanProgramDaySchema = z.object({
  /** Counting from 1, in the order the plan runs. */
  dayNumber: z.number().int().positive(),
  /** A heading where the plan gives one — "Day 1 · Light start". */
  label: z.string().default(''),
  /** In clock order. */
  meals: z.array(plannedMealSchema),
  totals: nutritionTotalsSchema,
});
export type DietPlanProgramDay = z.infer<typeof dietPlanProgramDaySchema>;

/** `GET /diet-plans/:id`: one plan with every day of it (RULES N10). */
export const dietPlanDetailSchema = dietPlanSummarySchema.extend({
  days: z.array(dietPlanProgramDaySchema),
});
export type DietPlanDetail = z.infer<typeof dietPlanDetailSchema>;

// ─── Vitals and health ─────────────────────────────────────────────────────

/** `GET /vitals/latest`: the newest reading of each kind, and the BMI worked out from them. */
export const vitalsLatestSchema = z.object({
  heart_rate: vitalReadingSchema.nullable(),
  blood_pressure: vitalReadingSchema.nullable(),
  weight: vitalReadingSchema.nullable(),
  /**
   * Derived, never entered (RULES V1, V3): the latest weight over the
   * height on the profile. Null without both.
   */
  bmi: vitalReadingSchema.nullable(),
  /** The wellness line every vitals answer carries (RULES V9). */
  disclaimer: z.string(),
});
export type VitalsLatest = z.infer<typeof vitalsLatestSchema>;

/** One part of the health score (RULES V8). */
export const healthScoreFactorSchema = z.object({
  id: z.enum(['activity', 'hydration', 'vitals', 'bmi', 'consistency']),
  label: z.string(),
  /** The most points this part is worth. */
  weight: z.number().nonnegative(),
  /** The points it earned. */
  points: z.number().nonnegative(),
  /** Why, in a sentence. */
  detail: z.string(),
});
export type HealthScoreFactor = z.infer<typeof healthScoreFactorSchema>;

/** `GET /health/score`: one number for how the user is doing, and what made it (RULES V8). */
export const healthScoreSchema = z.object({
  score: z.number().int().nonnegative(),
  outOf: z.number().int().positive(),
  /** The score in a word — "Good", "Fair", "Needs work". */
  band: z.string(),
  factors: z.array(healthScoreFactorSchema),
  disclaimer: z.string(),
});
export type HealthScore = z.infer<typeof healthScoreSchema>;

// ─── Telemetry: what the member does, and what the phone allows ────────────

/**
 * The permissions this app asks the OS for, by the name the server files
 * them under. Closed: a key the server does not know is refused, so a new
 * permission needs a line here and a line there, which is the point.
 */
export const appPermissionSchema = z.enum([
  /** Android's `ACTIVITY_RECOGNITION` — without it nothing counts steps. */
  'activityRecognition',
  /** `POST_NOTIFICATIONS` on Android 13+, the Firebase grant on iOS. */
  'notifications',
  /** Health Connect `READ_STEPS` — a watch's steps, and another app's. */
  'healthConnectReadSteps',
  /** Health Connect `WRITE_STEPS` — this phone's own steps, written back (D-57). */
  'healthConnectWriteSteps',
  /** This app is exempt from battery optimisation, so counting survives doze. */
  'batteryUnrestricted',
  /** `CAMERA`, for a profile photo taken rather than picked. */
  'camera',
  /** The photo library, for a profile photo picked rather than taken. */
  'photos',
]);
export type AppPermission = z.infer<typeof appPermissionSchema>;

/**
 * What the OS answers about one permission. `blocked` is a refusal the app
 * can no longer ask about — only Settings can change it — which is why it is
 * not folded into `denied`; `unavailable` is a permission this phone does
 * not have at all; `unknown` is "could not find out", which is not a no.
 */
export const permissionStateSchema = z.enum([
  'granted',
  'denied',
  'blocked',
  'unavailable',
  'unknown',
]);
export type PermissionState = z.infer<typeof permissionStateSchema>;

/** One permission as the app reports it. */
export const permissionEntrySchema = z.object({
  key: appPermissionSchema,
  state: permissionStateSchema,
  /** What the OS said, where a word helps: "update_required", "aggressive OEM". */
  detail: z.string().max(120).optional(),
});
export type PermissionEntry = z.infer<typeof permissionEntrySchema>;

/** One permission as the server holds it, with when it last changed. */
export const permissionStatusSchema = permissionEntrySchema.extend({
  /** When this state was first seen. */
  since: z.string(),
  /** When it was last confirmed still so. */
  checkedAt: z.string(),
});
export type PermissionStatusReport = z.infer<typeof permissionStatusSchema>;

/** `GET`/`PUT /me/permissions`: what this install last told the server. */
export const permissionSnapshotSchema = z.object({
  deviceId: z.string(),
  permissions: z.array(permissionStatusSchema),
  updatedAt: z.string().nullable(),
});
export type PermissionSnapshot = z.infer<typeof permissionSnapshotSchema>;

/**
 * One thing the member did. The device, platform and app version are *not*
 * here: the server reads those from the headers every request already
 * carries, where a hurried build cannot leave them out.
 */
export interface AnalyticsEvent {
  /** `screen_view`, `water_logged`, `order_paid` — lower_snake_case. */
  name: string;
  /** When it happened on this phone, which may be long before it is sent. */
  at: string;
  /** The app launch it belongs to, so a visit can be read as a session. */
  sessionId?: string;
  /** Whatever the event needs said about it — never anything secret. */
  props?: Record<string, string | number | boolean | null>;
}

/** `POST /events`: how much of the batch the server took (RULES P7 drops the rest). */
export const eventIntakeSchema = z.object({
  accepted: z.number().int().nonnegative(),
  dropped: z.number().int().nonnegative().optional(),
});
export type EventIntake = z.infer<typeof eventIntakeSchema>;

/** Where a fault came from (RULES P17). */
export type AppErrorKind = 'boundary' | 'js' | 'api' | 'native';

/**
 * One thing that went wrong, on its way to `POST /me/errors`.
 *
 * Like an event, the device and the build are not here — the headers carry
 * them. Unlike an event, this is kept for a member who turned usage
 * analytics off: it is the record of the app failing them.
 */
export interface AppError {
  kind: AppErrorKind;
  /** The error's own class, where there is one: `TypeError`, `ApiError`. */
  name?: string;
  message: string;
  /** Who was running: a screen name, or a service's own scope. */
  scope?: string;
  screen?: string;
  stack?: string;
  /** It ended something — a screen replaced by the fallback, or the app. */
  fatal: boolean;
  at: string;
  sessionId?: string;
  context?: Record<string, string | number | boolean | null>;
}

export const appErrorIntakeSchema = z.object({
  accepted: z.number().int().nonnegative(),
  dropped: z.number().int().nonnegative().optional(),
});
export type AppErrorIntake = z.infer<typeof appErrorIntakeSchema>;

/**
 * Whether this install is working (`PUT /me/device-health`, RULES P17): the
 * tracker's own health, Health Connect's grants, the state of the sync.
 *
 * Every part optional, so a phone that cannot read one still reports the
 * rest — and so a build from before a field existed is not a refusal.
 */
export interface DeviceHealthReport {
  tracking?: {
    state?: string;
    wanted?: boolean;
    serviceAlive?: boolean;
    /** Should be running and is not: an OEM killed the service. */
    looksDead?: boolean;
    heartbeatAgeMs?: number;
    recoveryCount?: number;
    lastRecoveryReason?: string | null;
    batteryOptimizationEnabled?: boolean;
    aggressiveOem?: boolean;
    manufacturer?: string | null;
  };
  healthConnect?: {
    availability?: string | null;
    canRead?: boolean;
    canWrite?: boolean;
    grantedReadTypes?: string[];
  };
  sync?: {
    status?: 'idle' | 'syncing' | 'failed';
    lastSyncedAt?: string | null;
    queued?: number;
    error?: string | null;
    todaySteps?: number;
  };
  /**
   * Work waiting to leave the phone that is not steps (RULES P17).
   *
   * `sync.queued` has always covered the step snapshots, because those are
   * the ones that age out of the ingest window and cost somebody their day.
   * Everything else written offline — a meal, a glass, a reading — sits in
   * its own store's outbox, and a phone with forty stuck meals used to
   * report itself in perfect health.
   */
  outbox?: {
    nutrition?: number;
    hydration?: number;
    vitals?: number;
    /** When the queue stopped being empty. A deep queue is not a stuck one. */
    oldestQueuedAt?: string | null;
  };
  /** This phone's clock against the server's, measured on an ordinary reply. */
  clock?: {
    /** Phone minus server. Positive means the phone is ahead. */
    skewMs?: number;
    timezone?: string | null;
  };
  /** How reachable this phone has been since its last accepted report. */
  network?: {
    type?: string | null;
    reachable?: boolean | null;
    offlineMs?: number;
    offlineSince?: string | null;
  };
}

/**
 * A push arrived on this phone (RULES P17).
 *
 * Sent for every push the app sees. Until it existed the server knew only
 * that a provider had accepted a message, and the two failures that hides
 * want opposite answers: a push that never arrived is a force-stopped or
 * offline phone, which only the member can fix; one that arrived and
 * changed nothing is this app's bug.
 */
export interface PushAck {
  messageId?: string;
  /** The `data.type` the push carried, where it carried one. */
  type?: string;
  receivedAt: string;
  /** Where the app was when it landed. `quit` is the headless handler. */
  state: 'foreground' | 'background' | 'quit';
  outcome?: string;
}

export const pushAckResultSchema = z.object({
  /** The round trip the server measured, or null when it could not. */
  deliveryMs: z.number().nullable(),
});
export type PushAckResult = z.infer<typeof pushAckResultSchema>;

/** The same report back, with when the server took it. */
export const deviceHealthSnapshotSchema = z.object({
  deviceId: z.string(),
  at: z.string(),
});
export type DeviceHealthSnapshot = z.infer<typeof deviceHealthSnapshotSchema> &
  DeviceHealthReport;
