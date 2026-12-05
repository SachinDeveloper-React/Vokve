import {
  Baby,
  Backpack,
  Bike,
  CupSoda,
  Dumbbell,
  Flower2,
  Footprints,
  Gift,
  Headphones,
  HeartPulse,
  LayoutGrid,
  Mars,
  Medal,
  Mountain,
  Percent,
  Shirt,
  ShoppingBag,
  Tag,
  Trophy,
  Venus,
  Volleyball,
  Watch,
  WavesLadder,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import type { ThemeColors } from '../../constants/colors';
import type {
  ShopCategory,
  ShopCategoryIcon,
  ShopCategorySummary,
  ShopDepartmentSummary,
} from '../../types/models';

/**
 * A colour token name rather than a colour: the row and the tile grid render
 * in both themes, and a literal picked for one of them would be wrong in the
 * other. Resolved with `colors[tint]` at render.
 */
export type CategoryTint = Extract<
  keyof ThemeColors,
  'brandAccent' | 'primary' | 'avatarPurple' | 'avatarGreen' | 'warning'
>;

export interface ShopCategoryPresentation {
  value: ShopCategory;
  label: string;
  icon: LucideIcon;
  tint: CategoryTint;
}

/**
 * The glyph each icon key draws.
 *
 * The shelves are rows an operator writes, so the server sends a key and
 * this maps it to something the app ships. A key this build has never heard
 * of falls through to the plain grid tile — which is the whole point: a
 * shelf added this afternoon has to draw itself on a phone installed last
 * month.
 */
const GLYPHS: Record<ShopCategoryIcon, LucideIcon> = {
  shirt: Shirt,
  dumbbell: Dumbbell,
  trophy: Trophy,
  watch: Watch,
  shoe: Footprints,
  bottle: CupSoda,
  bag: ShoppingBag,
  headphones: Headphones,
  heart: HeartPulse,
  gift: Gift,
  tag: Tag,
  man: Mars,
  woman: Venus,
  kid: Baby,
  bike: Bike,
  swim: WavesLadder,
  yoga: Flower2,
  ball: Volleyball,
  mountain: Mountain,
  backpack: Backpack,
  medal: Medal,
  category: LayoutGrid,
};

/** The glyph for an icon key, or the plain grid for one this build does not know. */
export function glyphOf(icon: ShopCategoryIcon | string): LucideIcon {
  return GLYPHS[icon as ShopCategoryIcon] ?? LayoutGrid;
}

/**
 * The colours the design gave the shop's own four, by slug.
 *
 * By slug and not by position: a shelf keeps its colour when another is
 * added in front of it, which matters because the filter row and the tile
 * grid are on the same screen — one that was purple above and green below
 * would read as two different shelves.
 */
const TINTS: Record<string, CategoryTint> = {
  clothing: 'avatarPurple',
  gym: 'primary',
  sports: 'brandAccent',
  accessories: 'avatarGreen',
  // The departments (D-127). Keyed by slug like the shelves, in a separate
  // namespace in practice: a department's colour is only ever looked up
  // through `departmentsOf`, where `sports` is the department.
  men: 'primary',
  women: 'avatarPurple',
  kids: 'warning',
};

/** The five the theme offers, for a shelf the design never named. */
const SPARE: readonly CategoryTint[] = [
  'avatarPurple',
  'primary',
  'brandAccent',
  'avatarGreen',
  'warning',
];

/**
 * A stable colour for a shelf nobody chose one for: the same slug always
 * lands on the same tint, so it does not change colour between launches.
 */
function tintOf(slug: string): CategoryTint {
  const known = TINTS[slug];
  if (known) return known;
  let sum = 0;
  for (let index = 0; index < slug.length; index += 1) {
    sum = (sum + slug.charCodeAt(index)) % 997;
  }
  return SPARE[sum % SPARE.length];
}

/** `yoga-pilates` → `Yoga Pilates`, for a shelf the server sent no label for. */
function labelOfSlug(slug: string): string {
  return slug
    .split(/[-_]/)
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * What the shop draws before the server has answered.
 *
 * The four it opened with, in the order the design lists them. Only a
 * fallback now: `GET /shop/categories` is the real list, and it is what
 * every screen below prefers — but a cold start with no cached catalogue
 * still has a filter row rather than an empty card.
 */
export const SHOP_CATEGORIES: readonly ShopCategoryPresentation[] = [
  {
    value: 'clothing',
    label: 'Sportswear',
    icon: Shirt,
    tint: 'avatarPurple',
  },
  { value: 'gym', label: 'Gym & Fitness', icon: Dumbbell, tint: 'primary' },
  { value: 'sports', label: 'Sports Gear', icon: Trophy, tint: 'brandAccent' },
  {
    value: 'accessories',
    label: 'Accessories',
    icon: Watch,
    tint: 'avatarGreen',
  },
];

/**
 * The shelves to draw, from what the server said.
 *
 * The summaries are already in the operator's order, so this keeps it: the
 * row, the grid and the search chips are then one list in one order, which
 * is how somebody reading the panel expects their shelves to appear.
 */
export function shopCategoriesOf(
  summaries?: readonly ShopCategorySummary[] | null,
): readonly ShopCategoryPresentation[] {
  if (!summaries || summaries.length === 0) return SHOP_CATEGORIES;
  return summaries.map(summary => ({
    value: summary.category,
    label: summary.label || labelOfSlug(summary.category),
    icon: glyphOf(summary.icon),
    tint: tintOf(summary.category),
  }));
}

/**
 * A department as the shop draws it (D-127) — Men, Women, Kids, Sports —
 * with its shelves in their order. `MORE_DEPARTMENT` is the one the app
 * makes up for shelves nobody has placed under a department yet, so that
 * a shelf added in the panel and not yet filed is still reachable.
 */
export interface ShopDepartmentPresentation {
  value: string;
  label: string;
  icon: LucideIcon;
  tint: CategoryTint;
  imageUrl: string | null;
  /** Distinct rewards listed anywhere under it. */
  count: number;
  /** Its shelves, in order, each with something on it. */
  categories: readonly ShopCategorySummary[];
}

export const MORE_DEPARTMENT = 'more';

/**
 * The departments to draw, from what the server said — plus "More" for the
 * shelves under none, when there are any. Empty when the server has no
 * departments at all, which is the signal to draw the shelves flat as the
 * shop always did.
 */
export function departmentsOf(
  departments?: readonly ShopDepartmentSummary[] | null,
  summaries?: readonly ShopCategorySummary[] | null,
): readonly ShopDepartmentPresentation[] {
  if (!departments || departments.length === 0) return [];
  const shelves = summaries ?? [];
  const out: ShopDepartmentPresentation[] = departments.map(department => ({
    value: department.department,
    label: department.label,
    icon: glyphOf(department.icon),
    tint: tintOf(department.department),
    imageUrl: department.imageUrl,
    count: department.count,
    categories: department.categories.flatMap(slug => {
      const shelf = shelves.find(entry => entry.category === slug);
      return shelf ? [shelf] : [];
    }),
  }));
  const unplaced = shelves.filter(
    shelf => shelf.department === null && shelf.count > 0,
  );
  if (unplaced.length > 0) {
    out.push({
      value: MORE_DEPARTMENT,
      label: 'More',
      icon: LayoutGrid,
      tint: 'avatarGreen',
      imageUrl: null,
      count: unplaced.reduce((sum, shelf) => sum + shelf.count, 0),
      categories: unplaced,
    });
  }
  return out;
}

/**
 * Where a shelf sits, as a member reads it: "Men › Clothing". A shelf under
 * no department is just its own name.
 */
export function trailOf(
  category: ShopCategory,
  summaries?: readonly ShopCategorySummary[] | null,
  departments?: readonly ShopDepartmentSummary[] | null,
): string[] {
  const shelf = summaries?.find(entry => entry.category === category);
  const label = shelf?.label || labelOfSlug(category);
  const department = shelf?.department
    ? departments?.find(entry => entry.department === shelf.department)
    : undefined;
  return department ? [department.label, label] : [label];
}

/**
 * The presentation for one shelf, for a screen opened on it.
 *
 * Falls back to the shelf's own slug rather than to another shelf: a page
 * opened on a category the summaries have not arrived for should say what
 * it is, not quietly claim to be Clothes.
 */
export function presentationOf(
  category: ShopCategory,
  summaries?: readonly ShopCategorySummary[] | null,
): ShopCategoryPresentation {
  const known = shopCategoriesOf(summaries).find(
    entry => entry.value === category,
  );
  return (
    known ?? {
      value: category,
      label: labelOfSlug(category),
      icon: LayoutGrid,
      tint: tintOf(category),
    }
  );
}

/**
 * The two filter chips that are not categories. `all` clears the filter;
 * `deals` cuts across every category to the items flagged as deals.
 */
export const ALL_FILTER = {
  value: 'all',
  label: 'All',
  icon: LayoutGrid,
  tint: 'brandAccent',
} as const;

export const DEALS_FILTER = {
  value: 'deals',
  label: 'Deals',
  icon: Percent,
  tint: 'warning',
} as const;
