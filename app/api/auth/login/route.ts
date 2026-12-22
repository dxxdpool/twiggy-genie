import { getDb } from "@/lib/db/client";
import { readBody, route } from "@/lib/http";
import { logInInput } from "@/lib/profile";
import { logIn } from "@/lib/services/users";

export const POST = route(async (request) => {
  const input = await readBody(request, logInInput);
  return Response.json(await logIn(getDb(), input));
});
