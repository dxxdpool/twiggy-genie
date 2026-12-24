import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
// Relative paths here: drizzle-kit reads this file too, and it does not know about "@/".
import type { City } from "../cities";
import type { Allergen } from "../rules/allergens";
import type { OrderSnapshot } from "../rules/orders";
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

// One row per dish in a user's cart. Prices are not stored: they are read fresh from the menu.
export const cartItems = pgTable(
  "cart_items",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.dishId] })],
);

// Proof that the user was shown an exact order. place_order cannot work without one.
export const confirmations = pgTable(
  "confirmations",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    snapshot: jsonb("snapshot").$type<OrderSnapshot>().notNull(),
    isSecond: boolean("is_second").notNull(), // the extra "yes" for a large order
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (t) => [index("confirmations_user_idx").on(t.userId)],
);

export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Unique: even a bug in our code could not turn one confirmation into two orders.
    confirmationId: text("confirmation_id").notNull().unique(),
    // A copy, so a later price or menu change does not rewrite past orders.
    snapshot: jsonb("snapshot").$type<OrderSnapshot>().notNull(),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    // No status column: the status is worked out from placedAt.
  },
  (t) => [index("orders_user_idx").on(t.userId, t.placedAt)],
);

export type Restaurant = typeof restaurants.$inferSelect;
export type Dish = typeof dishes.$inferSelect;
