import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { cartItems, confirmations, orders } from "@/lib/db/schema";
import { AppError } from "@/lib/errors";
import {
  canCancel,
  CONFIRMATION_LIFETIME_MS,
  orderStatus,
  type OrderSnapshot,
  secondConfirmationReasons,
} from "@/lib/rules/orders";
import { loadCart } from "./cart";
import { type CurrentUser, lockUser } from "./users";

const newId = (prefix: string) => `${prefix}_${randomBytes(8).toString("hex")}`;

/** Turns the cart into an exact order, or refuses if the cart is empty or breaks a rule. */
async function snapshotCart(tx: Db, user: CurrentUser): Promise<OrderSnapshot> {
  const cart = await loadCart(tx, user);
  if (!cart.restaurant || cart.etaMinutes === null) throw new AppError(409, "cart_empty", "The cart is empty.");
  if (cart.problems.length > 0) throw new AppError(409, "cart_has_problems", cart.problems.join(" "));
  return {
    restaurant: cart.restaurant,
    items: cart.items.map(({ dishId, name, price, quantity }) => ({ dishId, name, price, quantity })),
    total: cart.total,
    address: user.address,
    prepMinutes: cart.prepMinutes,
    etaMinutes: cart.etaMinutes,
  };
}

async function saveConfirmation(tx: Db, userId: string, snapshot: OrderSnapshot, isSecond: boolean) {
  // Only the newest confirmation may work, so an old "yes" can never be used later.
  await tx.delete(confirmations).where(and(eq(confirmations.userId, userId), isNull(confirmations.usedAt)));
  const id = newId("conf");
  const expiresAt = new Date(Date.now() + CONFIRMATION_LIFETIME_MS);
  await tx.insert(confirmations).values({ id, userId, snapshot, isSecond, expiresAt });
  return { confirmationId: id, expiresAt: expiresAt.toISOString() };
}

/** Shows exactly what would be ordered and returns the id needed to order it. Orders nothing. */
export async function previewOrder(db: Db, userId: string, maxTotal = Infinity) {
  return db.transaction(async (tx) => {
    const user = await lockUser(tx, userId);
    const snapshot = await snapshotCart(tx, user);
    if (snapshot.total > maxTotal) {
      throw new AppError(409, "over_limit", `The total is Rs ${snapshot.total}, above the user's limit of Rs ${maxTotal}. Nothing was previewed.`);
    }
    const confirmation = await saveConfirmation(tx, userId, snapshot, false);
    return { ...confirmation, ...snapshot, warnings: secondConfirmationReasons(snapshot.total, user.budget) };
  });
}

/** Places the order the user confirmed. A large order gets a second confirmation id instead. */
export async function placeOrder(db: Db, userId: string, confirmationId: string) {
  return db.transaction(async (tx) => {
    const user = await lockUser(tx, userId);
    const [confirmation] = await tx
      .select()
      .from(confirmations)
      .where(and(eq(confirmations.id, confirmationId), eq(confirmations.userId, userId)));

    // Someone else's id gets the same answer as a made-up one.
    if (!confirmation) {
      throw new AppError(404, "confirmation_not_found", "This confirmation id is not valid. Preview the order again.");
    }
    if (confirmation.usedAt) {
      throw new AppError(409, "confirmation_used", "This confirmation id was already used. Preview the order again.");
    }
    if (confirmation.expiresAt <= new Date()) {
      throw new AppError(409, "confirmation_expired", "This confirmation id has expired. Preview the order again.");
    }
    // Rebuilding the order rechecks safety, prices, address and whether the restaurant is open.
    if (!isDeepStrictEqual(await snapshotCart(tx, user), confirmation.snapshot)) {
      throw new AppError(409, "order_changed", "The order changed after the preview. Preview it again.");
    }

    const now = new Date();
    await tx.update(confirmations).set({ usedAt: now }).where(eq(confirmations.id, confirmation.id));

    const reasons = secondConfirmationReasons(confirmation.snapshot.total, user.budget);
    if (reasons.length > 0 && !confirmation.isSecond) {
      return {
        placed: false as const,
        message: "NOT ordered yet. Tell the user why, and use the new confirmation id only if they say yes again.",
        reasons,
        ...(await saveConfirmation(tx, userId, confirmation.snapshot, true)),
        total: confirmation.snapshot.total,
      };
    }

    const [order] = await tx
      .insert(orders)
      .values({ id: newId("ord"), userId, confirmationId, snapshot: confirmation.snapshot, placedAt: now })
      .returning();
    await tx.delete(cartItems).where(eq(cartItems.userId, userId));
    return { placed: true as const, order: describeOrder(order!) };
  });
}

/** One order and its current status. Without an id, the user's latest order. */
export async function trackOrder(db: Db, userId: string, orderId?: string) {
  return describeOrder(await findOrder(db, userId, orderId));
}

export async function cancelOrder(db: Db, userId: string, orderId: string) {
  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const order = await findOrder(tx, userId, orderId);
    const { status } = orderStatus(order);
    if (!canCancel(status)) {
      throw new AppError(409, "cannot_cancel", `This order can no longer be cancelled: its status is ${status}.`);
    }
    const [cancelled] = await tx
      .update(orders)
      .set({ cancelledAt: new Date() })
      .where(eq(orders.id, order.id))
      .returning();
    return describeOrder(cancelled!);
  });
}

async function findOrder(db: Db, userId: string, orderId?: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.userId, userId), orderId === undefined ? undefined : eq(orders.id, orderId)))
    .orderBy(desc(orders.placedAt))
    .limit(1);
  if (!order) throw new AppError(404, "order_not_found", "No such order was found for this user.");
  return order;
}

function describeOrder(order: typeof orders.$inferSelect) {
  const { status, minutesLeft } = orderStatus(order);
  const { restaurant, items, total, address } = order.snapshot;
  return {
    orderId: order.id,
    status,
    minutesLeft,
    canCancel: canCancel(status),
    restaurant,
    items,
    total,
    address,
    placedAt: order.placedAt.toISOString(),
  };
}
