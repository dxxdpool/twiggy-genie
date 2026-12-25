import { getDb } from "@/lib/db/client";
import { readBody, route } from "@/lib/http";
import { signUpInput } from "@/lib/profile";
import { signUp } from "@/lib/services/users";
import { sessionCookie } from "@/lib/session";

export const POST = route(async (request) => {
  const input = await readBody(request, signUpInput);
  const result = await signUp(getDb(), input);
  return Response.json(result, { status: 201, headers: { "Set-Cookie": sessionCookie(result.token) } });
});
