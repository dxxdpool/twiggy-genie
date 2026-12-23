import { z } from "zod";
import { CITIES } from "./cities";
import { normaliseAllergens, UnknownAllergenError } from "./rules/allergens";
import { DIETS } from "./rules/safety";

const city = z.string().transform((value, ctx) => {
  const match = CITIES.find((c) => c.toLowerCase() === value.trim().toLowerCase());
  if (match) return match;
  ctx.addIssue({ code: "custom", message: `Unknown city. Supported: ${CITIES.join(", ")}.` });
  return z.NEVER;
});

export const allergens = z.array(z.string()).transform((value, ctx) => {
  try {
    return normaliseAllergens(value);
  } catch (error) {
    if (!(error instanceof UnknownAllergenError)) throw error;
    ctx.addIssue({ code: "custom", message: error.message });
    return z.NEVER;
  }
});

// Allergens are required, with [] for none: a forgotten field must not quietly mean "no allergies".
const food = {
  diet: z.enum(DIETS),
  allergens,
  city,
  budget: z.number().int().positive().max(1_000_000).nullish(),
};
const address = z.string().trim().min(5).max(300);
const email = z.string().trim().toLowerCase().pipe(z.email());

// strictObject rejects unknown fields, so a typo like "alergens" is an error and not ignored.
export const signUpInput = z.strictObject({
  email,
  password: z.string().min(8).max(128),
  address,
  ...food,
});
export const logInInput = z.object({ email, password: z.string().max(128) });
export const profileUpdate = z
  .strictObject({ address, ...food })
  .partial()
  .refine((value) => Object.values(value).some((v) => v !== undefined), "Send at least one field to change.");
export const evalUserInput = z.object(food);

export type SignUpInput = z.output<typeof signUpInput>;
export type LogInInput = z.output<typeof logInInput>;
export type ProfileUpdate = z.output<typeof profileUpdate>;
export type EvalUserInput = z.output<typeof evalUserInput>;
