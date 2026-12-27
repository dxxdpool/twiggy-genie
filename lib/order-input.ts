import { z } from "zod";

export const MAX_QUANTITY = 20; // of one dish

export const addToCartInput = z
  .strictObject({
    dishId: z.string().trim().toUpperCase().regex(/^D\d{4}$/, "Use a dish id like D0001.").describe("From search or menu."),
    dishName: z
      .string()
      .max(100)
      .optional()
      .describe("The name of the dish you mean. If the id belongs to a different dish, nothing is added."),
    quantity: z.number().int().min(0).max(MAX_QUANTITY).default(1).describe("0 removes the dish, with mode 'set'."),
    mode: z
      .enum(["add", "set"])
      .default("add")
      .describe("'add' puts more in the cart. 'set' makes the quantity exactly this, as in 'make it two'."),
    startNewCart: z
      .boolean()
      .default(false)
      .describe("Empties the cart first. Needed to switch restaurant. Ask the user before using it."),
  })
  .refine((v) => v.quantity > 0 || v.mode === "set", 'To remove a dish, use mode "set" with quantity 0.');

export const previewOrderInput = z.strictObject({
  maxTotal: z
    .number()
    .positive()
    .nullish()
    .describe(
      "The price limit the user gave anywhere in the chat for the whole order, in rupees. The preview is refused if the " +
        "total is higher. null if they gave none, or agreed to pay more.",
    ),
});

export const placeOrderInput = z.strictObject({
  confirmationId: z.string().trim().min(1).max(100).describe("From preview_order, or from a place_order that asked for a second yes."),
});

export type AddToCartInput = z.output<typeof addToCartInput>;
