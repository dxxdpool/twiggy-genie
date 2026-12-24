import { getDb } from "@/lib/db/client";
import { requireUser, route } from "@/lib/http";
import { previewOrder } from "@/lib/services/orders";

export const POST = route(async (request) => {
  const user = await requireUser(request);
  return Response.json(await previewOrder(getDb(), user.id));
});
