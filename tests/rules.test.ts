import { describe, expect, it } from "vitest";
import { normaliseAllergens, UnknownAllergenError } from "@/lib/rules/allergens";
import { type FoodFacts, unsafeReasons } from "@/lib/rules/safety";

const dish = (over: Partial<FoodFacts> = {}): FoodFacts => ({
  name: "Idli Sambar",
  vegType: "veg",
  jainFriendly: true,
  allergens: [],
  ...over,
});

describe("normaliseAllergens", () => {
  it("accepts capitals, spaces, plurals and synonyms", () => {
    expect(normaliseAllergens([" Tree Nuts ", "MILK", "eggs", "Peanuts"])).toEqual([
      "tree_nut",
      "dairy",
      "egg",
      "peanut",
    ]);
  });

  it("maps a vague word to everything it could mean", () => {
    expect(normaliseAllergens(["nuts"])).toEqual(["peanut", "tree_nut"]);
    expect(normaliseAllergens(["seafood"])).toEqual(["shellfish", "fish"]);
  });

  it("rejects an allergen it does not know", () => {
    expect(() => normaliseAllergens(["mustard"])).toThrow(UnknownAllergenError);
    expect(() => normaliseAllergens(["constructor"])).toThrow(UnknownAllergenError);
    expect(() => normaliseAllergens([""])).toThrow(UnknownAllergenError);
  });
});

describe("unsafeReasons", () => {
  it.each([
    ["veg", "veg", false, true],
    ["veg", "egg", false, false],
    ["veg", "nonveg", false, false],
    ["jain", "veg", true, true],
    ["jain", "veg", false, false],
    ["eggetarian", "egg", false, true],
    ["eggetarian", "nonveg", false, false],
    ["nonveg", "nonveg", false, true],
  ] as const)("%s diet, %s dish, jain friendly %s: safe is %s", (diet, vegType, jainFriendly, safe) => {
    const reasons = unsafeReasons({ diet, allergens: [] }, dish({ vegType, jainFriendly }));
    expect(reasons.length === 0).toBe(safe);
  });

  it("blocks a tagged allergen and says which one", () => {
    const upma = dish({ name: "Rava Upma", allergens: ["gluten", "tree_nut"] });
    expect(unsafeReasons({ diet: "veg", allergens: ["tree_nut"] }, upma)).toEqual(["contains tree_nut"]);
  });

  it("blocks Fish Fry for a fish allergy even though the dataset has no tag", () => {
    const fishFry = dish({ name: "Fish Fry (Combo)", vegType: "nonveg" });
    expect(unsafeReasons({ diet: "nonveg", allergens: ["fish"] }, fishFry)).toEqual(["contains fish"]);
  });
});
