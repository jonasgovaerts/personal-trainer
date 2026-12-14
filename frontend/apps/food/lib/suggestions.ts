// Starter suggestions per meal, ported from the old nutrition page. Values are
// what the old app logged for a 100 g/ml portion; the review step lets the user
// correct them before anything is saved.
import type { FoodKind, MealName } from './types'

export interface Suggestion {
  name: { en: string; nl: string }
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  type: FoodKind
}

const s = (
  en: string,
  nl: string,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  type: FoodKind = 'food',
): Suggestion => ({ name: { en, nl }, calories, protein, carbs, fat, fiber, type })

export const SUGGESTIONS: Record<MealName, Suggestion[]> = {
  breakfast: [
    s('Oatmeal with honey and milk', 'Havermout met honing en melk', 120, 4.2, 21, 2.5, 2),
    s('Scrambled eggs', 'Roerei', 143, 12.6, 0.8, 9.5, 0),
    s('Whole wheat toast', 'Volkoren toast', 240, 9, 46, 2, 4),
    s('Greek yogurt, plain, low fat', 'Griekse yoghurt, natuur, mager', 73, 10, 3.6, 2, 0),
    s('Banana', 'Banaan', 89, 1.1, 22.8, 0.3, 2.6),
    s('Whey protein shake', 'Wei-eiwitshake', 120, 24, 3, 1.5, 0, 'drink'),
  ],
  lunch: [
    s('Grilled chicken breast', 'Gegrilde kipfilet', 165, 31, 0, 3.6, 0),
    s('White rice, cooked', 'Witte rijst, gekookt', 130, 2.7, 28, 0.3, 0.4),
    s('Turkey and cheese sandwich', 'Broodje kalkoen en kaas', 320, 18, 34, 12, 2),
    s('Mixed greens with olive oil', 'Gemengde sla met olijfolie', 110, 1, 4, 10, 1.5),
    s('Canned tuna in water', 'Tonijn in water', 116, 26, 0, 1, 0),
  ],
  dinner: [
    s('Baked salmon fillet', 'Gebakken zalmfilet', 206, 22, 0, 12, 0),
    s('Steamed broccoli', 'Gestoomde broccoli', 34, 2.8, 7, 0.4, 2.6),
    s('Beef sirloin steak', 'Entrecote', 244, 24, 0, 16, 0),
    s('Baked sweet potato', 'Gebakken zoete aardappel', 86, 1.6, 20, 0.1, 3),
    s('Brown rice, cooked', 'Zilvervliesrijst, gekookt', 111, 2.6, 23, 0.9, 1.8),
  ],
  snack: [
    s('Almonds', 'Amandelen', 580, 21, 22, 49, 12.5),
    s('Apple with peanut butter', 'Appel met pindakaas', 190, 4.5, 25, 8.5, 3.5),
    s('Rice cakes, plain', 'Rijstwafels, natuur', 70, 1.5, 15, 0.6, 0.4),
    s('Dark chocolate, 70%', 'Pure chocolade, 70%', 170, 2, 13, 12, 3),
    s('Cottage cheese, low fat', 'Hüttenkäse, mager', 82, 11, 3.4, 2.3, 0),
  ],
}
