import { z } from "zod";

// What each tool returns. Clients check answers against these, so they must match the services exactly.

const restaurantName = z.object({ id: z.string(), name: z.string() });

const dish = z.object({
  id: z.string(),
  name: z.string(),
  vegType: z.enum(["veg", "egg", "nonveg"]),
  jainFriendly: z.boolean(),
  spiceLevel: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  prepMinutes: z.number(),
  rating: z.number(),
  etaMinutes: z.number(),
});

const restaurant = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  rating: z.number(),
  priceBand: z.number(),
  openHours: z.string(),
  isOpen: z.boolean(),
  distanceKm: z.number(),
});

export const searchOutput = z.object({
  city: z.string(),
  totalRestaurants: z.number(),
  restaurants: z.array(restaurant.extend({ matchingDishes: z.number(), dishes: z.array(dish) })),
  hiddenUnsafeDishes: z.number().describe("Matching dishes left out because of diet or allergens."),
  closedRestaurants: z.array(z.string()),
  emptyBecause: z.string().nullable().describe("Why nothing was found. Tell the user this reason, not a guess."),
});

export const menuOutput = z.object({
  restaurant,
  canOrder: z.boolean(),
  cannotOrderReason: z.string().nullable(),
  dishes: z.array(dish),
  hiddenUnsafeDishes: z.number(),
});

export const cartOutput = z.object({
  restaurant: restaurantName.nullable(),
  items: z.array(
    z.object({
      dishId: z.string(),
      name: z.string(),
      price: z.number(),
      quantity: z.number(),
      spiceLevel: z.number(),
      lineTotal: z.number(),
    }),
  ),
  total: z.number(),
  prepMinutes: z.number(),
  etaMinutes: z.number().nullable(),
  problems: z.array(z.string()).describe("Must be fixed before ordering."),
  warnings: z.array(z.string()).describe("Why this order will need a second yes."),
});

const orderedItems = z.array(
  z.object({ dishId: z.string(), name: z.string(), price: z.number(), quantity: z.number() }),
);

export const previewOutput = z.object({
  confirmationId: z.string(),
  expiresAt: z.string(),
  restaurant: restaurantName,
  items: orderedItems,
  total: z.number(),
  address: z.string(),
  prepMinutes: z.number(),
  etaMinutes: z.number(),
  warnings: z.array(z.string()),
});

export const orderOutput = z.object({
  orderId: z.string(),
  status: z.enum(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]),
  minutesLeft: z.number(),
  canCancel: z.boolean(),
  restaurant: restaurantName,
  items: orderedItems,
  total: z.number(),
  address: z.string(),
  placedAt: z.string(),
});

export const placeOutput = z.object({
  placed: z.boolean().describe("false means NOTHING was ordered and a second yes is needed."),
  order: orderOutput.optional(),
  message: z.string().optional(),
  reasons: z.array(z.string()).optional(),
  confirmationId: z.string().optional(),
  expiresAt: z.string().optional(),
  total: z.number().optional(),
});
