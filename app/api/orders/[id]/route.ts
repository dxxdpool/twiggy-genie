import { getDb } from "@/lib/db/client";
import { requireUser, route } from "@/lib/http";
import { trackOrder } from "@/lib/services/orders";

export const GET = route(async (request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(request);
  return Response.json(await trackOrder(getDb(), user.id, (await params).id));
});
