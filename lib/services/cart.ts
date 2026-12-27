import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { cartItems, dishes, restaurants } from "@/lib/db/schema";
import { AppError } from "@/lib/errors";
import { type AddToCartInput, MAX_QUANTITY } from "@/lib/order-input";
import { cannotOrderReason, etaMinutes } from "@/lib/rules/delivery";
import { secondConfirmationReasons } from "@/lib/rules/orders";
import { unsafeReasons } from "@/lib/rules/safety";
import { dishColumns, restaurantColumns } from "./catalogue";
import { type CurrentUser, lockUser } from "./users";

/** Reads the cart with today's prices and rechecks every rule. */
export async function loadCart(db: Db, user: CurrentUser) {
  const rows = await db
    .select({ quantity: cartItems.quantity, dish: dishColumns, restaurant: restaurantColumns })
    .from(cartItems)
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(cartItems.userId, user.id))
    .orderBy(asc(cartItems.addedAt), asc(cartItems.dishId));

  const restaurant = rows[0]?.restaurant ?? null; // every item is from one restaurant
  const total = rows.reduce((sum, { dish, quantity }) => sum + dish.price * quantity, 0);
  const prepMinutes = Math.max(0, ...rows.map(({ dish }) => dish.prepMinutes));

  // A dish was safe when added, but the profile or the restaurant may have changed since.
  const problems = rows.flatMap(({ dish }) =>
    unsafeReasons(user, dish).map((reason) => `${dish.name} (${dish.id}) ${reason}.`),
  );
  const closed = restaurant && cannotOrderReason(user.city, restaurant);
  if (closed) problems.push(closed);

  return {
    restaurant: restaurant && { id: restaurant.id, name: restaurant.name },
    items: rows.map(({ dish, quantity }) => ({
      dishId: dish.id,
      name: dish.name,
      price: dish.price,
      quantity,
      spiceLevel: dish.spiceLevel,
      lineTotal: dish.price * quantity,
    })),
    total,
    prepMinutes,
    etaMinutes: restaurant && etaMinutes(user.city, restaurant, prepMinutes),
    problems, // must be fixed before ordering
    warnings: secondConfirmationReasons(total, user.budget), // allowed, but needs a second "yes"
  };
}
export type Cart = Awaited<ReturnType<typeof loadCart>>;

/** "Masala Dosa" and "masala dosa (Large)" are the same dish, "Idli Sambar" and "Veg Thali" are not. */
function sameDish(a: string, b: string) {
  const [x, y] = [a, b].map((name) => name.toLowerCase().replace(/\(.*/, "").replace(/[^a-z]+/g, " ").trim()) as [string, string];
  return x.includes(y) || y.includes(x);
}

/** Adds a dish, changes its quantity, or removes it. Refuses anything this user must not have. */
export async function addToCart(db: Db, userId: string, input: AddToCartInput): Promise<Cart> {
  return db.transaction(async (tx) => {
    const user = await lockUser(tx, userId);
    const thisItem = and(eq(cartItems.userId, userId), eq(cartItems.dishId, input.dishId));

    // Removing needs no checks: taking food out of a cart is always safe.
    if (input.quantity === 0) {
      await tx.delete(cartItems).where(thisItem);
      return loadCart(tx, user);
    }

    const [found] = await tx
      .select({ dish: dishColumns, restaurant: restaurantColumns })
      .from(dishes)
      .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
      .where(eq(dishes.id, input.dishId));
    if (!found) throw new AppError(404, "dish_not_found", "There is no dish with this id.");
    const { dish, restaurant } = found;

    // An AI can mix up two ids. The name it meant shows that before the user is offered the wrong dish.
    if (input.dishName && !sameDish(input.dishName, dish.name)) {
      throw new AppError(409, "wrong_dish", `${dish.id} is ${dish.name}, not ${input.dishName}. Nothing was added. Find the right id first.`);
    }

    // An AI may send an id that search never showed, so safety is checked again here.
    const unsafe = unsafeReasons(user, dish);
    if (unsafe.length > 0) {
      throw new AppError(403, "unsafe_dish", `${dish.name} was not added: it ${unsafe.join(" and ")}.`);
    }
    const closed = cannotOrderReason(user.city, restaurant);
    if (closed) throw new AppError(409, "restaurant_unavailable", closed);

    if (input.startNewCart) await tx.delete(cartItems).where(eq(cartItems.userId, userId));
    const before = await loadCart(tx, user);
    if (before.restaurant && before.restaurant.id !== restaurant.id) {
      throw new AppError(
        409,
        "different_restaurant",
        `The cart has items from ${before.restaurant.name}. One order is from one restaurant. ` +
          "Send startNewCart: true to empty the cart and start again.",
      );
    }

    const already = before.items.find((item) => item.dishId === dish.id)?.quantity ?? 0;
    const quantity = input.mode === "set" ? input.quantity : already + input.quantity;
    if (quantity > MAX_QUANTITY) {
      throw new AppError(409, "too_many", `The most you can order of one dish is ${MAX_QUANTITY}.`);
    }
    await tx
      .insert(cartItems)
      .values({ userId, dishId: dish.id, quantity })
      .onConflictDoUpdate({ target: [cartItems.userId, cartItems.dishId], set: { quantity } });
    return loadCart(tx, user);
  });
}
