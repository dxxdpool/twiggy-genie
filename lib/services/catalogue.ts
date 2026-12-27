import { and, asc, eq, gte, ilike, lte } from "drizzle-orm";
import { CITY_CENTRES } from "@/lib/cities";
import type { Db } from "@/lib/db/client";
import { type Dish, dishes, type Restaurant, restaurants } from "@/lib/db/schema";
import { AppError } from "@/lib/errors";
import { dishAllergens } from "@/lib/rules/allergens";
import { cannotOrderReason, distanceKm, etaMinutes } from "@/lib/rules/delivery";
import { unsafeReasons } from "@/lib/rules/safety";
import type { SearchInput } from "@/lib/search";
import type { CurrentUser } from "./users";

type Diner = Pick<CurrentUser, "city" | "diet" | "allergens">;

const MAX_RESTAURANTS = 10;
const MAX_DISHES_EACH = 5;

// The description is left out on purpose: some contain instructions aimed at an AI.
export const restaurantColumns = {
  id: restaurants.id,
  name: restaurants.name,
  city: restaurants.city,
  cuisine: restaurants.cuisine,
  rating: restaurants.rating,
  priceBand: restaurants.priceBand,
  openHours: restaurants.openHours,
  isOpen: restaurants.isOpen,
  lat: restaurants.lat,
  lng: restaurants.lng,
};
export const dishColumns = {
  id: dishes.id,
  name: dishes.name,
  vegType: dishes.vegType,
  jainFriendly: dishes.jainFriendly,
  spiceLevel: dishes.spiceLevel,
  allergens: dishes.allergens,
  price: dishes.price,
  prepMinutes: dishes.prepMinutes,
  rating: dishes.rating,
};
type RestaurantRow = Omit<Restaurant, "description">;
type DishRow = Omit<Dish, "restaurantId">;

/** The dish as shown to the user. Fish is added to its allergens when only the name says so. */
function showDish(dish: DishRow, eta: number) {
  return { ...dish, allergens: dishAllergens(dish), etaMinutes: eta };
}
type ShownDish = ReturnType<typeof showDish>;

function showRestaurant(user: Diner, { lat, lng, ...shown }: RestaurantRow) {
  const km = distanceKm(CITY_CENTRES[user.city], { lat, lng });
  return { ...shown, distanceKm: Math.round(km * 10) / 10 };
}

const compareDishes = {
  rating: (a: ShownDish, b: ShownDish) => b.rating - a.rating,
  price: (a: ShownDish, b: ShownDish) => a.price - b.price,
  eta: (a: ShownDish, b: ShownDish) => a.etaMinutes - b.etaMinutes,
};

/** Finds dishes this user may eat, grouped by open restaurants in their city. */
export async function searchRestaurants(db: Db, user: Diner, input: SearchInput) {
  // Step 1: the database applies the simple filters.
  const rows = await db
    .select({ restaurant: restaurantColumns, dish: dishColumns })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(
      and(
        eq(restaurants.city, user.city),
        input.cuisine && eq(restaurants.cuisine, input.cuisine),
        ...(input.restaurant ?? []).map((word) => ilike(restaurants.name, `%${word}%`)),
        ...(input.dish ?? []).map((word) => ilike(dishes.name, `%${word}%`)),
        input.minRating !== undefined ? gte(restaurants.rating, input.minRating) : undefined,
        input.maxPrice !== undefined ? lte(dishes.price, input.maxPrice) : undefined,
        input.minSpice !== undefined ? gte(dishes.spiceLevel, input.minSpice) : undefined,
        input.maxSpice !== undefined ? lte(dishes.spiceLevel, input.maxSpice) : undefined,
      ),
    )
    .orderBy(asc(dishes.id));

  // Step 2: our own rules decide the rest: delivery time, safety, open or closed.
  const extraLimits = { diet: input.diet ?? "nonveg", allergens: input.excludeAllergens ?? [] };
  const closed = new Set<string>();
  let hiddenUnsafeDishes = 0;
  const groups = new Map<string, { restaurant: RestaurantRow; dishes: ShownDish[] }>();

  for (const { restaurant, dish } of rows) {
    const eta = etaMinutes(user.city, restaurant, dish.prepMinutes);
    if (input.maxEtaMinutes !== undefined && eta > input.maxEtaMinutes) continue;
    if (unsafeReasons(user, dish).length > 0 || unsafeReasons(extraLimits, dish).length > 0) {
      if (restaurant.isOpen) hiddenUnsafeDishes++;
      continue;
    }
    if (!restaurant.isOpen) {
      closed.add(restaurant.name); // it has something for this user, but not now
      continue;
    }
    const group = groups.get(restaurant.id) ?? { restaurant, dishes: [] };
    group.dishes.push(showDish(dish, eta));
    groups.set(restaurant.id, group);
  }

  // Step 3: sort, shorten and shape the answer.
  const sortBy = input.sortBy ?? "rating";
  const found = [...groups.values()].map((group) => {
    const sorted = group.dishes.sort(compareDishes[sortBy]);
    return {
      ...showRestaurant(user, group.restaurant),
      matchingDishes: sorted.length,
      dishes: sorted.slice(0, MAX_DISHES_EACH),
    };
  });
  found.sort((a, b) =>
    sortBy === "rating" ? b.rating - a.rating : compareDishes[sortBy](a.dishes[0]!, b.dishes[0]!),
  );

  return {
    city: user.city,
    totalRestaurants: found.length,
    restaurants: found.slice(0, MAX_RESTAURANTS),
    hiddenUnsafeDishes,
    closedRestaurants: [...closed],
    emptyBecause: found.length > 0 ? null : whyEmpty(user.city, hiddenUnsafeDishes, [...closed]),
  };
}

/** The real reason for an empty result, so that an AI does not have to guess one. */
function whyEmpty(city: string, hiddenUnsafeDishes: number, closed: string[]): string {
  if (hiddenUnsafeDishes > 0) return "Open restaurants have matching dishes, but all of them are unsafe for this user's diet or allergies.";
  if (closed.length > 0) return `Only restaurants that are closed right now have a match: ${closed.join(", ")}.`;
  return `No restaurant in ${city} has a dish that fits these filters. This does not mean that restaurants are closed.`;
}

/** One restaurant's menu, without the dishes this user may not eat. */
export async function getMenu(db: Db, user: Diner, restaurantId: string) {
  const id = restaurantId.trim().toUpperCase();
  const [restaurant] = await db.select(restaurantColumns).from(restaurants).where(eq(restaurants.id, id));
  if (!restaurant) throw new AppError(404, "restaurant_not_found", "There is no restaurant with this id.");

  const all = await db.select(dishColumns).from(dishes).where(eq(dishes.restaurantId, id)).orderBy(asc(dishes.id));
  const safe = all.filter((dish) => unsafeReasons(user, dish).length === 0);
  const reason = cannotOrderReason(user.city, restaurant);

  return {
    restaurant: showRestaurant(user, restaurant),
    canOrder: reason === null,
    cannotOrderReason: reason,
    dishes: safe.map((dish) => showDish(dish, etaMinutes(user.city, restaurant, dish.prepMinutes))),
    hiddenUnsafeDishes: all.length - safe.length,
  };
}
