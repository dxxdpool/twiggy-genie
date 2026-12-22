import { getDb } from "@/lib/db/client";
import { readBody, route } from "@/lib/http";
import { signUpInput } from "@/lib/profile";
import { signUp } from "@/lib/services/users";

export const POST = route(async (request) => {
  const input = await readBody(request, signUpInput);
  return Response.json(await signUp(getDb(), input), { status: 201 });
});
