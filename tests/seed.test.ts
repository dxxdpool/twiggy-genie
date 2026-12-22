import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import dishData from "@/data/dishes.json";
import restaurantData from "@/data/restaurants.json";
import { dishes, restaurants } from "@/lib/db/schema";
import { seed } from "@/lib/db/seed";
import { createTestDb } from "./db";

const raw = { restaurants: restaurantData, dishes: dishData };
let testDb: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  testDb = await createTestDb();
  await seed(testDb.db, raw);
});
afterAll(() => testDb.close());

it("loads every row and keeps dataset ids", async () => {
  const { db } = testDb;
  expect(await db.$count(restaurants)).toBe(120);
  expect(await db.$count(dishes)).toBe(3000);
  const [first] = await db.select().from(dishes).where(eq(dishes.id, "D0001"));
  expect(first).toMatchObject({ restaurantId: "R001", name: "Mysore Masala Dosa", price: 343 });
});

it("keeps the nine closed restaurants closed", async () => {
  const closed = await testDb.db.select().from(restaurants).where(eq(restaurants.isOpen, false));
  expect(closed.map((r) => r.id).sort()).toEqual(
    ["R013", "R026", "R039", "R052", "R065", "R078", "R091", "R104", "R117"],
  );
});

it("can run twice: restores changed rows and adds no duplicates", async () => {
  const { db } = testDb;
  await db.update(dishes).set({ price: 1 }).where(eq(dishes.id, "D0001"));
  await seed(db, raw);
  const [first] = await db.select().from(dishes).where(eq(dishes.id, "D0001"));
  expect(first?.price).toBe(343);
  expect(await db.$count(dishes)).toBe(3000);
});

it("refuses a dish with an allergen tag we cannot check", async () => {
  const bad = { ...raw, dishes: [{ ...dishData[0], allergens: ["sesame"] }] };
  await expect(seed(testDb.db, bad)).rejects.toThrow();
});
