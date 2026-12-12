import { create } from 'zustand';
import type { FoodItem } from '../types/models';

/** One row of the meal being assembled, with a key of its own. */
export interface DraftFood {
  /** So two helpings of the same food can be taken off separately. */
  key: string;
  name: string;
  portion: string;
  emoji: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fiberG: number;
}

/** What a food added by hand carries; the rest is filled in here. */
export interface CustomDraftFood {
  name: string;
  portion: string;
  emoji?: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fiberG: number;
}

interface MealDraftState {
  /** In the order they were added. Nothing here has reached the diary. */
  foods: DraftFood[];
  /** Adds a food from the library, the search or the quick-add row. */
  add: (item: FoodItem) => void;
  addCustom: (food: CustomDraftFood) => void;
  remove: (key: string) => void;
  /**
   * Takes one helping of a food back off — the latest one added, which is
   * the one a slip of the thumb just put there. Nothing happens when the
   * meal holds none of it.
   */
  removeOne: (food: Pick<FoodItem, 'name' | 'portion'>) => void;
  /** Empties the draft — what opening the Add Meal screen does. */
  clear: () => void;
}

/**
 * What makes two rows "the same food" when counting helpings: its name and
 * the portion the figures describe. A banana from the quick-add row, the
 * search and the library is one food; a banana of a different size is not.
 */
export const draftFoodKey = (food: Pick<FoodItem, 'name' | 'portion'>) =>
  `${food.name}|${food.portion}`;

/** How many helpings of each food are on the meal, by `draftFoodKey`. */
export function countDraftFoods(
  foods: readonly DraftFood[],
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const food of foods) {
    const key = draftFoodKey(food);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

let count = 0;
const nextKey = () => {
  count += 1;
  return `draft-${count}`;
};

/**
 * The meal being assembled, before Save Meal sends it (RULES N2).
 *
 * A store rather than the Add Meal screen's own state, because two screens
 * now add to one meal: the Add Meal screen itself and the food library it
 * opens. Passing the picks back through navigation params would make the
 * library's work depend on a screen it cannot see, and a user who added six
 * foods and tapped Back would lose them.
 *
 * Deliberately **not persisted**. An unsaved meal is a decision in progress,
 * not a record; the diary's own outbox (`nutritionStore`) is what survives a
 * restart, and it only ever holds meals the user actually saved. The Add Meal
 * screen clears this on the way in, so a meal abandoned yesterday is not
 * sitting in tomorrow's breakfast.
 */
export const useMealDraftStore = create<MealDraftState>()((set, get) => ({
  foods: [],

  add: item =>
    set(state => ({
      foods: [
        ...state.foods,
        {
          key: nextKey(),
          name: item.name,
          portion: item.portion,
          emoji: item.emoji,
          calories: item.calories,
          proteinG: item.proteinG,
          carbsG: item.carbsG,
          fatsG: item.fatsG,
          fiberG: item.fiberG,
        },
      ],
    })),

  addCustom: food =>
    set(state => ({
      foods: [
        ...state.foods,
        { key: nextKey(), emoji: food.emoji ?? '🍽️', ...food },
      ],
    })),

  remove: key =>
    set(state => ({ foods: state.foods.filter(food => food.key !== key) })),

  removeOne: food =>
    set(state => {
      const wanted = draftFoodKey(food);
      let index = -1;
      for (let i = state.foods.length - 1; i >= 0; i -= 1) {
        if (draftFoodKey(state.foods[i]) === wanted) {
          index = i;
          break;
        }
      }
      if (index === -1) {
        return state;
      }
      return {
        foods: [...state.foods.slice(0, index), ...state.foods.slice(index + 1)],
      };
    }),

  clear: () => {
    if (get().foods.length > 0) {
      set({ foods: [] });
    }
  },
}));

export const useMealDraftFoods = () => useMealDraftStore(s => s.foods);
export const useMealDraftCount = () => useMealDraftStore(s => s.foods.length);
