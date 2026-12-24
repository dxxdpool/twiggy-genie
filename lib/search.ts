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

// The descriptions are what an AI reads to learn how to use each filter.
// Every filter is optional. There is no city filter: the city comes from the user's profile.
// strictObject: a misspelled filter must be an error, not silently ignored.
export const searchInput = z.strictObject({
  dish: nameWords.optional().describe("Words in the dish name, e.g. 'paneer biryani'. Not for moods like 'spicy'."),
  restaurant: nameWords.optional().describe("Words in the restaurant name."),
  cuisine: cuisine.optional().describe(`One of: ${CUISINES.join(", ")}.`),
  // Extra limits for this search only. They are added to the profile and can never loosen it.
  diet: z.enum(DIETS).optional().describe("A stricter diet for this search. The profile always applies too."),
  excludeAllergens: allergens.optional().describe("Extra allergens to avoid, e.g. ['peanut', 'dairy']."),
  maxPrice: z.number().positive().optional().describe("Highest price of one dish, in rupees."),
  minRating: z.number().min(0).max(5).optional().describe("Lowest restaurant rating, 0 to 5."),
  minSpice: spice.optional().describe("0 to 5. Use 3 for 'spicy'."),
  maxSpice: spice.optional().describe("0 to 5. Use 1 for 'mild'."),
  maxEtaMinutes: z.number().positive().optional().describe("Longest delivery time, in minutes."),
  sortBy: z.enum(["rating", "price", "eta"]).optional().describe("Default: rating."),
});
export type SearchInput = z.output<typeof searchInput>;
