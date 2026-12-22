// The tags used in the dataset.
export const ALLERGEN_TAGS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;

// What a user can be allergic to. The dataset has no fish tag, so fish is checked by dish name.
export const ALLERGENS = [...ALLERGEN_TAGS, "fish"] as const;
export type Allergen = (typeof ALLERGENS)[number];

// When a word is vague ("nuts", "seafood"), it maps to every allergen it could mean.
const SYNONYMS: Record<string, readonly Allergen[]> = {
  milk: ["dairy"],
  lactose: ["dairy"],
  wheat: ["gluten"],
  soya: ["soy"],
  soybean: ["soy"],
  groundnut: ["peanut"],
  nut: ["peanut", "tree_nut"],
  cashew: ["tree_nut"],
  almond: ["tree_nut"],
  walnut: ["tree_nut"],
  pistachio: ["tree_nut"],
  prawn: ["shellfish"],
  shrimp: ["shellfish"],
  crab: ["shellfish"],
  seafood: ["shellfish", "fish"],
};

export class UnknownAllergenError extends Error {
  constructor(readonly allergen: string) {
    super(`Unknown allergen "${allergen}". Supported: ${ALLERGENS.join(", ")}.`);
    this.name = "UnknownAllergenError";
  }
}

function lookup(word: string): readonly Allergen[] | undefined {
  const exact = ALLERGENS.find((a) => a === word);
  if (exact) return [exact];
  return Object.hasOwn(SYNONYMS, word) ? SYNONYMS[word] : undefined;
}

/** Turns user input like ["Tree Nuts", "milk"] into known allergens. Throws rather than ignore one. */
export function normaliseAllergens(input: readonly string[]): Allergen[] {
  const found = new Set<Allergen>();
  for (const raw of input) {
    const word = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
    const match = lookup(word) ?? lookup(word.replace(/s$/, ""));
    if (!match) throw new UnknownAllergenError(raw);
    match.forEach((a) => found.add(a));
  }
  return [...found];
}

/** The dish's tags, plus fish when the name says so. */
export function dishAllergens(dish: { name: string; allergens: readonly string[] }): string[] {
  const isFish = /\bfish\b/i.test(dish.name);
  return isFish ? [...dish.allergens, "fish"] : [...dish.allergens];
}
