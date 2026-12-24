import { getDb } from "@/lib/db/client";
import { readBody, requireUser, route } from "@/lib/http";
import { placeOrderInput } from "@/lib/order-input";
import { placeOrder } from "@/lib/services/orders";

export const POST = route(async (request) => {
  const user = await requireUser(request);
  const { confirmationId } = await readBody(request, placeOrderInput);
  const result = await placeOrder(getDb(), user.id, confirmationId);
  return Response.json(result, { status: result.placed ? 201 : 200 });
});
