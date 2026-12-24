import { z } from "zod";

export const MAX_QUANTITY = 20; // of one dish

export const addToCartInput = z
  .strictObject({
    dishId: z.string().trim().toUpperCase().regex(/^D\d{4}$/, "Use a dish id like D0001."),
    quantity: z.number().int().min(0).max(MAX_QUANTITY).default(1),
    // "add" puts more in the cart. "set" makes the quantity exactly this, and 0 removes the dish.
    mode: z.enum(["add", "set"]).default("add"),
    // Empties the cart first. Needed to switch to another restaurant.
    startNewCart: z.boolean().default(false),
  })
  .refine((v) => v.quantity > 0 || v.mode === "set", 'To remove a dish, use mode "set" with quantity 0.');

export const placeOrderInput = z.strictObject({ confirmationId: z.string().trim().min(1).max(100) });

export type AddToCartInput = z.output<typeof addToCartInput>;
