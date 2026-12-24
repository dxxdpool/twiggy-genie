import { getDb } from "@/lib/db/client";
import { requireUser, route } from "@/lib/http";
import { cancelOrder } from "@/lib/services/orders";

export const POST = route(async (request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(request);
  return Response.json(await cancelOrder(getDb(), user.id, (await params).id));
});
