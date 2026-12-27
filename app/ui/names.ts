import type { Diet } from "@/lib/rules/safety";

export const DIET_NAMES: Record<Diet, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Vegetarian and eggs",
  nonveg: "I eat everything",
};

export const allergenName = (allergen: string) => allergen.replace("_", " ");
