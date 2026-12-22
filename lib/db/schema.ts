import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
// Relative paths here: drizzle-kit reads this file too, and it does not know about "@/".
import type { City } from "../cities";
import type { Allergen } from "../rules/allergens";
import { DIETS } from "../rules/safety";

export const vegType = pgEnum("veg_type", ["veg", "egg", "nonveg"]);
export const diet = pgEnum("diet", DIETS);

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(), // dataset id, e.g. R001
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    // Untrusted: some of these contain prompt injections. Never send to the model.
    description: text("description").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: doublePrecision("rating").notNull(),
    openHours: text("open_hours").notNull(), // display only
    isOpen: boolean("is_open").notNull(), // the source of truth for taking orders
    priceBand: integer("price_band").notNull(),
  },
  (t) => [index("restaurants_city_idx").on(t.city)],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(), // dataset id, e.g. D0001
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    name: text("name").notNull(),
    vegType: vegType("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(), // 0 to 5
    allergens: text("allergens").array().notNull(),
    price: integer("price").notNull(), // whole rupees
    prepMinutes: integer("prep_minutes").notNull(),
    rating: doublePrecision("rating").notNull(),
  },
  (t) => [index("dishes_restaurant_idx").on(t.restaurantId)],
);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Both empty for eval users, who have a token but cannot log in.
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  address: text("address").notNull(),
  city: text("city").$type<City>().notNull(),
  diet: diet("diet").notNull(),
  allergens: text("allergens").array().$type<Allergen[]>().notNull(),
  budget: integer("budget"), // whole rupees; empty means no budget set
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tokens = pgTable("tokens", {
  // Only the hash is stored, so a leaked database does not leak working tokens.
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export type Restaurant = typeof restaurants.$inferSelect;
export type Dish = typeof dishes.$inferSelect;
