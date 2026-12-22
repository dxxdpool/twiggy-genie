import { getDb } from "@/lib/db/client";
import { dishes, restaurants } from "@/lib/db/schema";

// Run on every request, not once at build time.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    const [restaurantCount, dishCount] = await Promise.all([db.$count(restaurants), db.$count(dishes)]);
    return Response.json({ ok: true, restaurants: restaurantCount, dishes: dishCount });
  } catch (error) {
    console.error("Health check failed:", error); // details stay in the server log
    return Response.json({ ok: false, error: "Database is not reachable" }, { status: 503 });
  }
}
