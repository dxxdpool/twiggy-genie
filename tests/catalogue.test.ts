import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { GET as menuRoute } from "@/app/api/restaurants/[id]/menu/route";
import { POST as searchRoute } from "@/app/api/search/route";
import dishData from "@/data/dishes.json";
import restaurantData from "@/data/restaurants.json";
import { CITIES } from "@/lib/cities";
import type { Db } from "@/lib/db/client";
import { seed } from "@/lib/db/seed";
import { distanceKm, etaMinutes } from "@/lib/rules/delivery";
import { CUISINES, searchInput } from "@/lib/search";
import { getMenu, searchRestaurants } from "@/lib/services/catalogue";
import { createTestDb } from "./db";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/lib/db/client", () => ({ getDb: (): Db => testDb.db }));

beforeAll(async () => {
  testDb = await createTestDb();
  await seed(testDb.db, { restaurants: restaurantData, dishes: dishData });
});
afterAll(() => testDb.close());

type Diner = Parameters<typeof searchRestaurants>[1];
const anyone: Diner = { city: "Bengaluru", diet: "nonveg", allergens: [] };
const search = (user: Partial<Diner>, input: unknown = {}) =>
  searchRestaurants(testDb.db, { ...anyone, ...user }, searchInput.parse(input));
const menu = (user: Partial<Diner>, id: string) => getMenu(testDb.db, { ...anyone, ...user }, id);
const allDishes = (result: Awaited<ReturnType<typeof search>>) => result.restaurants.flatMap((r) => r.dishes);

describe("delivery time", () => {
  it("adds travel at 25 km/h to the cooking time", () => {
    // One degree of latitude is about 111.2 km, which takes about 267 minutes.
    expect(distanceKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111.19, 1);
    expect(etaMinutes("Pune", { lat: 18.5204, lng: 73.8567 }, 12)).toBe(12);
    expect(etaMinutes("Pune", { lat: 19.5204, lng: 73.8567 }, 12)).toBe(279);
  });
});

describe("safety", () => {
  // Compared with the raw data files, so a mistake in our rules cannot hide itself.
  it("never lists an unsafe dish on any menu, and counts every one it hides", async () => {
    for (const restaurant of restaurantData) {
      const result = await menu({ diet: "veg", allergens: ["soy", "dairy"] }, restaurant.id);
      const safeIds = dishData
        .filter((d) => d.restaurant_id === restaurant.id && d.veg_type === "veg")
        .filter((d) => !d.allergens.includes("soy") && !d.allergens.includes("dairy"))
        .map((d) => d.id);
      const total = dishData.filter((d) => d.restaurant_id === restaurant.id).length;
      expect(result.dishes.map((d) => d.id)).toEqual(safeIds);
      expect(result.hiddenUnsafeDishes).toBe(total - safeIds.length);
    }
  });

  it("explains an empty result: vegetarian Chinese food with a soy allergy", async () => {
    const fromProfile = await search({ diet: "veg", allergens: ["soy"] }, { cuisine: "chinese" });
    expect(fromProfile.restaurants).toEqual([]);
    expect(fromProfile.hiddenUnsafeDishes).toBeGreaterThan(0);
    // The same limits sent with the search must give the same answer.
    expect(await search({}, { cuisine: "chinese", diet: "veg", excludeAllergens: ["soy"] })).toEqual(fromProfile);
  });

  it("gives the real reason when nothing is found", async () => {
    expect((await search({ diet: "veg", allergens: ["soy"] }, { cuisine: "chinese" })).emptyBecause).toContain("unsafe");
    expect((await search({ city: "Delhi" }, { dish: "chicken biryani", maxPrice: 1 })).emptyBecause).toContain("does not mean that restaurants are closed");
    expect((await search({}, { restaurant: "Spice Junction 13" })).emptyBecause).toContain("closed right now have a match: Spice Junction 13");
    expect((await search({}, { dish: "masala dosa" })).emptyBecause).toBeNull();
  });

  it("hides Fish Fry from someone allergic to fish", async () => {
    const city = "Mumbai"; // Bengaluru and Pune have no seafood restaurants
    expect(allDishes(await search({ city }, { dish: "fish fry" })).length).toBeGreaterThan(0);
    const result = await search({ city, allergens: ["fish"] }, { dish: "fish fry" });
    expect(result.restaurants).toEqual([]);
    expect(result.hiddenUnsafeDishes).toBeGreaterThan(0);
  });

  it("lets a search add limits but never loosen the profile", async () => {
    const stricter = allDishes(await search({}, { diet: "jain", excludeAllergens: ["milk"] }));
    expect(stricter.length).toBeGreaterThan(0);
    expect(stricter.every((d) => d.jainFriendly && !d.allergens.includes("dairy"))).toBe(true);
    const looser = allDishes(await search({ diet: "veg" }, { diet: "nonveg", excludeAllergens: [] }));
    expect(looser.length).toBeGreaterThan(0);
    expect(looser.every((d) => d.vegType === "veg")).toBe(true);
  });

  it("never returns restaurant descriptions", async () => {
    for (const city of CITIES) {
      expect(JSON.stringify(await search({ city }))).not.toContain("description");
    }
    expect((await menu({}, "R007")).restaurant).not.toHaveProperty("description");
  });
});

describe("filters", () => {
  it("knows every cuisine in the dataset", () => {
    expect(new Set(restaurantData.map((r) => r.cuisine))).toEqual(new Set(CUISINES));
  });

  it("applies price, spice, rating and delivery time together", async () => {
    const result = await search({}, { maxPrice: 300, minSpice: 3, maxSpice: 4, minRating: 3.5, maxEtaMinutes: 40 });
    const found = allDishes(result);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((d) => d.price <= 300 && d.spiceLevel >= 3 && d.spiceLevel <= 4 && d.etaMinutes <= 40)).toBe(true);
    expect(result.restaurants.every((r) => r.rating >= 3.5)).toBe(true);
  });

  it("finds a dish by words, also in the plural", async () => {
    const found = allDishes(await search({ city: "Hyderabad" }, { dish: "Paneer biryanis" }));
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((d) => d.name.startsWith("Paneer Biryani"))).toBe(true);
  });

  it("finds a restaurant by name, and nothing for one that does not exist", async () => {
    const result = await search({}, { restaurant: "chaat hub 1" });
    expect(result.restaurants.map((r) => r.id)).toContain("R001");
    for (const city of CITIES) {
      expect((await search({ city }, { restaurant: "Spice House 7" })).totalRestaurants).toBe(0);
    }
  });

  it("sorts by the chosen value", async () => {
    const byPrice = (await search({}, { sortBy: "price" })).restaurants.map((r) => r.dishes[0]!.price);
    expect(byPrice).toEqual([...byPrice].sort((a, b) => a - b));
    const byEta = (await search({}, { sortBy: "eta" })).restaurants.map((r) => r.dishes[0]!.etaMinutes);
    expect(byEta).toEqual([...byEta].sort((a, b) => a - b));
    const byRating = (await search({})).restaurants.map((r) => r.rating);
    expect(byRating).toEqual([...byRating].sort((a, b) => b - a));
  });

  it("refuses misspelled filters, unknown cuisines and empty words", () => {
    for (const bad of [{ maxprice: 300 }, { cuisine: "Martian" }, { dish: "%%" }, { excludeAllergens: ["moon dust"] }]) {
      expect(searchInput.safeParse(bad).success).toBe(false);
    }
  });
});

describe("closed restaurants and other cities", () => {
  it("leaves closed restaurants out of search, but names them", async () => {
    const closed = restaurantData.find((r) => r.id === "R013")!;
    const city = CITIES.find((c) => c === closed.city)!;
    const result = await search({ city });
    expect(result.restaurants.every((r) => r.isOpen && r.city === city)).toBe(true);
    expect(result.closedRestaurants).toContain(closed.name);
    expect(await menu({ city }, "R013")).toMatchObject({
      canOrder: false,
      cannotOrderReason: `${closed.name} is closed right now.`,
    });
  });

  it("says when a restaurant is in another city", async () => {
    expect(await menu({ city: "Pune" }, "R001")).toMatchObject({ canOrder: false });
    expect(await menu({}, "R001")).toMatchObject({ canOrder: true, cannotOrderReason: null });
  });
});

describe("routes", () => {
  const post = (body: unknown, token?: string) =>
    new Request("http://localhost/test", {
      method: "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: JSON.stringify(body),
    });
  const menuRequest = (id: string, token?: string) =>
    menuRoute(new Request("http://localhost/test", { headers: token ? { authorization: `Bearer ${token}` } : {} }), {
      params: Promise.resolve({ id }),
    });

  it("uses the profile behind the token", async () => {
    const created = await evalToken(post({ diet: "veg", allergens: ["soy"], city: "Bengaluru", budget: 500 }));
    const { token } = await created.json();
    const found = await (await searchRoute(post({}, token))).json();
    expect(found.city).toBe("Bengaluru");
    expect(found.restaurants.length).toBeGreaterThan(0);
    const shown = await menuRequest("r001", token);
    expect(shown.status).toBe(200);
    expect((await shown.json()).dishes.every((d: { vegType: string }) => d.vegType === "veg")).toBe(true);
    expect((await menuRequest("R999", token)).status).toBe(404);
    expect((await searchRoute(post({ maxprice: 1 }, token))).status).toBe(400);
  });

  it("refuses requests without a token", async () => {
    expect((await searchRoute(post({}))).status).toBe(401);
    expect((await menuRequest("R001")).status).toBe(401);
  });
});
