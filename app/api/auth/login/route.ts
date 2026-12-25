import { getDb } from "@/lib/db/client";
import { readBody, route } from "@/lib/http";
import { logInInput } from "@/lib/profile";
import { logIn } from "@/lib/services/users";
import { sessionCookie } from "@/lib/session";

export const POST = route(async (request) => {
  const input = await readBody(request, logInInput);
  const result = await logIn(getDb(), input);
  return Response.json(result, { headers: { "Set-Cookie": sessionCookie(result.token) } });
});
