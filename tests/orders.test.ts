import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as cartRoute } from "@/app/api/cart/route";
import { POST as addRoute } from "@/app/api/cart/items/route";
import { POST as cancelRoute } from "@/app/api/orders/[id]/cancel/route";
import { GET as trackRoute } from "@/app/api/orders/[id]/route";
import { POST as previewRoute } from "@/app/api/orders/preview/route";
import { POST as placeRoute } from "@/app/api/orders/route";
import dishData from "@/data/dishes.json";
import restaurantData from "@/data/restaurants.json";
import type { Db } from "@/lib/db/client";
import { dishes, orders, restaurants } from "@/lib/db/schema";
import { seed } from "@/lib/db/seed";
import { addToCartInput } from "@/lib/order-input";
import { type EvalUserInput } from "@/lib/profile";
import { orderStatus } from "@/lib/rules/orders";
import { addToCart, loadCart } from "@/lib/services/cart";
import { cancelOrder, placeOrder, previewOrder, trackOrder } from "@/lib/services/orders";
import { createEvalUser, updateProfile, userFromToken } from "@/lib/services/users";
import { createTestDb } from "./db";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/lib/db/client", () => ({ getDb: (): Db => testDb.db }));

beforeAll(async () => {
  testDb = await createTestDb();
  await seed(testDb.db, { restaurants: restaurantData, dishes: dishData });
});
afterAll(() => testDb.close());
// Only Date is faked, so the database keeps working while we jump ahead in time.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => void vi.useRealTimers());
const minutesLater = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

const DOSA = "D0001"; // R001 in Bengaluru, veg, no allergens, Rs 343
const CHICKEN = "D0002"; // R001, Chettinad Chicken
const UPMA = "D0003"; // R001, contains gluten and tree nuts

async function newUser(profile: Partial<EvalUserInput> = {}) {
  const { token } = await createEvalUser(testDb.db, {
    diet: "nonveg", allergens: [], city: "Bengaluru", budget: null, ...profile,
  });
  return { ...(await userFromToken(testDb.db, token)), token };
}
type User = Awaited<ReturnType<typeof newUser>>;
const add = (user: User, input: unknown) => addToCart(testDb.db, user.id, addToCartInput.parse(input));
const preview = (user: User) => previewOrder(testDb.db, user.id);
const place = (user: User, id: string) => placeOrder(testDb.db, user.id, id);
const refused = (code: string) => expect.objectContaining({ code });
const orderCount = (user: User) => testDb.db.$count(orders, eq(orders.userId, user.id));

async function placed(user: User) {
  await add(user, { dishId: DOSA });
  const result = await place(user, (await preview(user)).confirmationId);
  if (!result.placed) throw new Error("expected an order");
  return result.order;
}

describe("cart", () => {
  it("adds, sets and removes, and works out the total", async () => {
    const user = await newUser();
    expect(await add(user, { dishId: "d0001" })).toMatchObject({ total: 343, restaurant: { id: "R001" } });
    expect((await add(user, { dishId: DOSA })).items).toMatchObject([{ quantity: 2, lineTotal: 686 }]);
    expect((await add(user, { dishId: DOSA, mode: "set", quantity: 3 })).total).toBe(1029);
    expect(await add(user, { dishId: DOSA, mode: "set", quantity: 0 })).toMatchObject({ items: [], total: 0 });
  });

  it("refuses unsafe dishes even when their id is sent directly", async () => {
    const veg = await newUser({ diet: "veg", allergens: ["tree_nut"] });
    await expect(add(veg, { dishId: CHICKEN })).rejects.toEqual(refused("unsafe_dish"));
    await expect(add(veg, { dishId: UPMA })).rejects.toThrow("contains tree_nut");
    expect((await loadCart(testDb.db, veg)).items).toEqual([]);
  });

  it("refuses closed restaurants, other cities and unknown dishes", async () => {
    const closed = restaurantData.find((r) => r.id === "R013")!;
    const closedDish = dishData.find((d) => d.restaurant_id === "R013")!.id;
    const there = await newUser({ city: closed.city as User["city"] });
    await expect(add(there, { dishId: closedDish })).rejects.toThrow("closed right now");
    await expect(add(await newUser({ city: "Pune" }), { dishId: DOSA })).rejects.toThrow("does not deliver to Pune");
    await expect(add(there, { dishId: "D9999" })).rejects.toEqual(refused("dish_not_found"));
  });

  it("keeps one restaurant per cart, unless asked to start again", async () => {
    const user = await newUser();
    const other = restaurantData.find((r) => r.city === "Bengaluru" && r.is_open && r.id !== "R001")!;
    const otherDish = dishData.find((d) => d.restaurant_id === other.id)!.id;
    await add(user, { dishId: DOSA });
    await expect(add(user, { dishId: otherDish })).rejects.toEqual(refused("different_restaurant"));
    const cart = await add(user, { dishId: otherDish, startNewCart: true });
    expect(cart.items.map((i) => i.dishId)).toEqual([otherDish]);
    // A refused dish must not empty the cart on its way out.
    await expect(add(user, { dishId: "D9999", startNewCart: true })).rejects.toThrow();
    expect((await loadCart(testDb.db, user)).items).toHaveLength(1);
  });

  it("limits the quantity and checks the input", async () => {
    const user = await newUser();
    await add(user, { dishId: DOSA, quantity: 20 });
    await expect(add(user, { dishId: DOSA })).rejects.toEqual(refused("too_many"));
    for (const bad of [{}, { dishId: "Dosa" }, { dishId: DOSA, quantity: 0 }, { dishId: DOSA, quantity: -1 }, { dishId: DOSA, qty: 2 }]) {
      expect(addToCartInput.safeParse(bad).success).toBe(false);
    }
  });
});

describe("placing an order", () => {
  it("orders exactly what was previewed, then empties the cart", async () => {
    const user = await newUser();
    await add(user, { dishId: DOSA, quantity: 2 });
    const shown = await preview(user);
    expect(shown).toMatchObject({ total: 686, address: "City Centre, Bengaluru", warnings: [] });
    expect(await orderCount(user)).toBe(0); // a preview orders nothing
    const result = await place(user, shown.confirmationId);
    expect(result).toMatchObject({ placed: true, order: { status: "PLACED", total: 686, items: shown.items } });
    expect((await loadCart(testDb.db, user)).items).toEqual([]);
  });

  it("refuses made-up, reused, expired, replaced and other people's ids", async () => {
    const user = await newUser();
    const thief = await newUser();
    await add(user, { dishId: DOSA });
    await add(thief, { dishId: DOSA });
    await expect(place(user, "conf_madeup")).rejects.toEqual(refused("confirmation_not_found"));

    const old = await preview(user);
    const current = await preview(user);
    await expect(place(user, old.confirmationId)).rejects.toEqual(refused("confirmation_not_found"));
    await expect(place(thief, current.confirmationId)).rejects.toEqual(refused("confirmation_not_found"));

    minutesLater(10);
    await expect(place(user, current.confirmationId)).rejects.toEqual(refused("confirmation_expired"));
    expect(await orderCount(user)).toBe(0);

    const fresh = await preview(user);
    minutesLater(9);
    expect(await place(user, fresh.confirmationId)).toMatchObject({ placed: true });
    await add(user, { dishId: DOSA });
    await expect(place(user, fresh.confirmationId)).rejects.toEqual(refused("confirmation_used"));
    expect(await orderCount(user)).toBe(1);
  });

  it("places one order when the same id arrives twice at once", async () => {
    const user = await newUser();
    await add(user, { dishId: DOSA });
    const { confirmationId } = await preview(user);
    const results = await Promise.allSettled([place(user, confirmationId), place(user, confirmationId)]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await orderCount(user)).toBe(1);
  });

  it("refuses when anything changed after the preview", async () => {
    const { db } = testDb;
    const user = await newUser();
    await add(user, { dishId: DOSA });

    let shown = await preview(user);
    await add(user, { dishId: DOSA });
    await expect(place(user, shown.confirmationId)).rejects.toEqual(refused("order_changed"));

    shown = await preview(user);
    await updateProfile(db, user.id, { address: "Somewhere else" });
    await expect(place(user, shown.confirmationId)).rejects.toEqual(refused("order_changed"));

    shown = await preview(user);
    await db.update(dishes).set({ price: 999 }).where(eq(dishes.id, DOSA));
    await expect(place(user, shown.confirmationId)).rejects.toEqual(refused("order_changed"));
    await db.update(dishes).set({ price: 343 }).where(eq(dishes.id, DOSA));

    await db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, "R001"));
    await expect(place(user, shown.confirmationId)).rejects.toEqual(refused("cart_has_problems"));
    await expect(preview(user)).rejects.toThrow("closed right now");
    await db.update(restaurants).set({ isOpen: true }).where(eq(restaurants.id, "R001"));
    expect(await orderCount(user)).toBe(0);
  });

  it("refuses a dish that became unsafe after it was added", async () => {
    const user = await newUser();
    await add(user, { dishId: UPMA });
    const shown = await preview(user);
    await updateProfile(testDb.db, user.id, { allergens: ["gluten"] });
    await expect(place(user, shown.confirmationId)).rejects.toThrow("contains gluten");
    await expect(preview(user)).rejects.toEqual(refused("cart_has_problems"));
  });

  it("refuses to preview an empty cart", async () => {
    await expect(preview(await newUser())).rejects.toEqual(refused("cart_empty"));
  });
});

describe("large orders need a second yes", () => {
  it.each([
    ["above Rs 2,000", null, 6],
    ["over the user's budget", 500, 2],
  ])("%s", async (_, budget, quantity) => {
    const user = await newUser({ budget });
    await add(user, { dishId: DOSA, quantity });
    const shown = await preview(user);
    expect(shown.warnings).toHaveLength(1);

    const first = await place(user, shown.confirmationId);
    if (first.placed) throw new Error("ordered without a second yes");
    expect(first.reasons).toEqual(shown.warnings);
    expect(await orderCount(user)).toBe(0);
    await expect(place(user, shown.confirmationId)).rejects.toEqual(refused("confirmation_used"));

    expect(await place(user, first.confirmationId)).toMatchObject({ placed: true });
    expect(await orderCount(user)).toBe(1);
  });

  it("does not ask twice when the total is exactly the budget", async () => {
    const user = await newUser({ budget: 343 });
    await placed(user);
    expect(await orderCount(user)).toBe(1);
  });
});

describe("tracking and cancelling", () => {
  it("moves through every status in order", () => {
    const placedAt = new Date("2026-12-24T12:00:00Z");
    const order = { placedAt, cancelledAt: null, snapshot: { prepMinutes: 10, etaMinutes: 25 } };
    // At speed 5, one real minute counts as five.
    const after = (minutes: number) => orderStatus(order, new Date(placedAt.getTime() + (minutes / 5) * 60_000));
    expect(after(0)).toEqual({ status: "PLACED", minutesLeft: 25 });
    expect(after(1).status).toBe("ACCEPTED");
    expect(after(2).status).toBe("PREPARING");
    expect(after(10)).toEqual({ status: "OUT_FOR_DELIVERY", minutesLeft: 15 });
    expect(after(25)).toEqual({ status: "DELIVERED", minutesLeft: 0 });
  });

  it("tracks the latest order without an id, and only the user's own", async () => {
    const user = await newUser();
    const order = await placed(user);
    expect((await trackOrder(testDb.db, user.id)).orderId).toBe(order.orderId);
    const stranger = await newUser();
    await expect(trackOrder(testDb.db, stranger.id, order.orderId)).rejects.toEqual(refused("order_not_found"));
    await expect(cancelOrder(testDb.db, stranger.id, order.orderId)).rejects.toEqual(refused("order_not_found"));
  });

  it("cancels early, but not twice and not after it has left", async () => {
    const user = await newUser();
    const first = await placed(user);
    expect((await cancelOrder(testDb.db, user.id, first.orderId)).status).toBe("CANCELLED");
    await expect(cancelOrder(testDb.db, user.id, first.orderId)).rejects.toEqual(refused("cannot_cancel"));
    const second = await placed(user);
    minutesLater(3);
    expect((await trackOrder(testDb.db, user.id, second.orderId)).status).toBe("OUT_FOR_DELIVERY");
    await expect(cancelOrder(testDb.db, user.id, second.orderId)).rejects.toEqual(refused("cannot_cancel"));
  });
});

describe("routes", () => {
  type Handler<E extends unknown[]> = (request: Request, ...extra: E) => Promise<Response>;
  async function call<E extends unknown[]>(handler: Handler<E>, token: string, body?: unknown, ...extra: E) {
    const init = body === undefined ? {} : { method: "POST", body: JSON.stringify(body) };
    const request = new Request("http://localhost/test", { ...init, headers: token ? { authorization: `Bearer ${token}` } : {} });
    const response = await handler(request, ...extra);
    return { status: response.status, body: await response.json() };
  }

  it("goes from cart to cancelled order", async () => {
    const { token } = await newUser();
    expect((await call(addRoute, token, { dishId: DOSA })).status).toBe(200);
    expect((await call(cartRoute, token)).body.total).toBe(343);
    const shown = await call(previewRoute, token, {});
    const result = await call(placeRoute, token, { confirmationId: shown.body.confirmationId });
    expect(result.status).toBe(201);
    const params = { params: Promise.resolve({ id: result.body.order.orderId as string }) };
    expect((await call(trackRoute, token, undefined, params)).body.status).toBe("PLACED");
    expect((await call(cancelRoute, token, {}, params)).body.status).toBe("CANCELLED");
  });

  it("needs a token, and a confirmation id to order", async () => {
    const { token } = await newUser();
    expect((await call(placeRoute, token, {})).status).toBe(400);
    const params = { params: Promise.resolve({ id: "x" }) };
    const answers = [call(cartRoute, ""), call(addRoute, "", {}), call(previewRoute, "", {}), call(placeRoute, "", {}),
      call(trackRoute, "", undefined, params), call(cancelRoute, "", {}, params)];
    expect((await Promise.all(answers)).map((a) => a.status)).toEqual(Array(6).fill(401));
  });
});
