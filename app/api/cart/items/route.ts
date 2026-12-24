import { getDb } from "@/lib/db/client";
import { readBody, requireUser, route } from "@/lib/http";
import { addToCartInput } from "@/lib/order-input";
import { addToCart } from "@/lib/services/cart";

export const POST = route(async (request) => {
  const user = await requireUser(request);
  const input = await readBody(request, addToCartInput);
  return Response.json(await addToCart(getDb(), user.id, input));
});
