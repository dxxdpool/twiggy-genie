import { getDb } from "@/lib/db/client";
import { readBody, requireUser, route } from "@/lib/http";
import { searchInput } from "@/lib/search";
import { searchRestaurants } from "@/lib/services/catalogue";

// POST, so the filters arrive as typed JSON, exactly as the MCP tool will receive them.
export const POST = route(async (request) => {
  const user = await requireUser(request);
  const input = await readBody(request, searchInput);
  return Response.json(await searchRestaurants(getDb(), user, input));
});
