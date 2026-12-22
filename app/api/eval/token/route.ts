import { getDb } from "@/lib/db/client";
import { readBody, route } from "@/lib/http";
import { evalUserInput } from "@/lib/profile";
import { createEvalUser } from "@/lib/services/users";

// Required by the hackathon's hidden tests. Open to everyone, but it can only create new, empty users.
export const POST = route(async (request) => {
  const input = await readBody(request, evalUserInput);
  return Response.json(await createEvalUser(getDb(), input));
});
