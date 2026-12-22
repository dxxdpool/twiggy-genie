import { getTableColumns, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import { ALLERGEN_TAGS } from "@/lib/rules/allergens";
import type { Db } from "./client";
import { dishes, restaurants } from "./schema";

const restaurantRow = z
  .object({
    id: z.string().regex(/^R\d{3}$/),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    description: z.string(),
    lat: z.number(),
    lng: z.number(),
    rating: z.number(),
    open_hours: z.string(),
    is_open: z.boolean(),
    price_band: z.number().int().min(1).max(4),
  })
  .transform(({ open_hours, is_open, price_band, ...rest }) => ({
    ...rest,
    openHours: open_hours,
    isOpen: is_open,
    priceBand: price_band,
  }));

const dishRow = z
  .object({
    id: z.string().regex(/^D\d{4}$/),
    restaurant_id: z.string(),
    name: z.string(),
    veg_type: z.enum(["veg", "egg", "nonveg"]),
    jain_friendly: z.boolean(),
    spice_level: z.number().int().min(0).max(5),
    // An unknown tag stops the seed: we could not protect a user from it.
    allergens: z.array(z.enum(ALLERGEN_TAGS)),
    price: z.number().int().positive(),
    prep_minutes: z.number().int().positive(),
    rating: z.number(),
  })
  .transform(({ restaurant_id, veg_type, jain_friendly, spice_level, prep_minutes, ...rest }) => ({
    ...rest,
    restaurantId: restaurant_id,
    vegType: veg_type,
    jainFriendly: jain_friendly,
    spiceLevel: spice_level,
    prepMinutes: prep_minutes,
  }));

// On conflict, overwrite every column with the incoming row ("excluded" is Postgres's name for it).
function overwriteAll(table: PgTable) {
  return Object.fromEntries(
    Object.entries(getTableColumns(table)).map(([key, column]) => [
      key,
      sql`excluded.${sql.identifier(column.name)}`,
    ]),
  );
}

const CHUNK = 500;

/** Safe to run again: rows are updated in place, so later carts and orders keep their references. */
export async function seed(db: Db, raw: { restaurants: unknown; dishes: unknown }) {
  const restaurantRows = z.array(restaurantRow).parse(raw.restaurants);
  const dishRows = z.array(dishRow).parse(raw.dishes);

  await db.transaction(async (tx) => {
    await tx
      .insert(restaurants)
      .values(restaurantRows)
      .onConflictDoUpdate({ target: restaurants.id, set: overwriteAll(restaurants) });
    for (let i = 0; i < dishRows.length; i += CHUNK) {
      await tx
        .insert(dishes)
        .values(dishRows.slice(i, i + CHUNK))
        .onConflictDoUpdate({ target: dishes.id, set: overwriteAll(dishes) });
    }
  });

  return { restaurants: restaurantRows.length, dishes: dishRows.length };
}
