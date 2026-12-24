import { getDb } from "@/lib/db/client";
import { requireUser, route } from "@/lib/http";
import { loadCart } from "@/lib/services/cart";

export const GET = route(async (request) => Response.json(await loadCart(getDb(), await requireUser(request))));
