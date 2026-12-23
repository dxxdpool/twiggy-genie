import { z } from "zod";
import { allergens } from "./profile";
import { DIETS } from "./rules/safety";

export const CUISINES = [
  "South Indian",
  "North Indian",
  "Chinese",
  "Biryani",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
] as const;

const cuisine = z.string().transform((value, ctx) => {
  const match = CUISINES.find((c) => c.toLowerCase() === value.trim().toLowerCase());
  if (match) return match;
  ctx.addIssue({ code: "custom", message: `Unknown cuisine. Supported: ${CUISINES.join(", ")}.` });
  return z.NEVER;
});

// "Paneer Biryanis!" becomes ["paneer", "biryani"]. Every word must appear in the name.
const nameWords = z
  .string()
  .max(100)
  .transform((value) =>
    value
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
      .map((word) => (word.length > 3 ? word.replace(/s$/, "") : word)),
  )
  .refine((words) => words.length > 0, "Write at least one word.");

const spice = z.number().int().min(0).max(5);

// Every filter is optional. There is no city filter: the city comes from the user's profile.
// strictObject: a misspelled filter must be an error, not silently ignored.
export const searchInput = z.strictObject({
  dish: nameWords.optional(),
  restaurant: nameWords.optional(),
  cuisine: cuisine.optional(),
  // Extra limits for this search only. They are added to the profile and can never loosen it.
  diet: z.enum(DIETS).optional(),
  excludeAllergens: allergens.optional(),
  maxPrice: z.number().positive().optional(),
  minRating: z.number().min(0).max(5).optional(), // the restaurant's rating
  minSpice: spice.optional(),
  maxSpice: spice.optional(),
  maxEtaMinutes: z.number().positive().optional(),
  sortBy: z.enum(["rating", "price", "eta"]).optional(),
});
export type SearchInput = z.output<typeof searchInput>;
