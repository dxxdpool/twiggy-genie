import dishes from "@/data/dishes.json";
import restaurants from "@/data/restaurants.json";
import { closeDb, getDb } from "@/lib/db/client";
import { seed } from "@/lib/db/seed";

try {
  console.log("Seeded:", await seed(getDb(), { restaurants, dishes }));
} finally {
  await closeDb();
}
