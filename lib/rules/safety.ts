import type { Dish } from "@/lib/db/schema";
import { type Allergen, dishAllergens } from "./allergens";

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export type FoodProfile = { diet: Diet; allergens: readonly Allergen[] };
export type FoodFacts = Pick<Dish, "name" | "vegType" | "jainFriendly" | "allergens">;

function fitsDiet(diet: Diet, dish: FoodFacts): boolean {
  switch (diet) {
    case "nonveg":
      return true;
    case "eggetarian":
      return dish.vegType !== "nonveg";
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
  }
}

/**
 * The one place that decides whether a user may have a dish.
 * Returns the reasons it is unsafe; an empty list means it is safe.
 */
export function unsafeReasons(profile: FoodProfile, dish: FoodFacts): string[] {
  const reasons: string[] = [];
  if (!fitsDiet(profile.diet, dish)) reasons.push(`does not fit a ${profile.diet} diet`);
  const contains = dishAllergens(dish);
  for (const allergen of profile.allergens) {
    if (contains.includes(allergen)) reasons.push(`contains ${allergen}`);
  }
  return reasons;
}
