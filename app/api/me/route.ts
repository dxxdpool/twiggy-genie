import { getDb } from "@/lib/db/client";
import { readBody, requireUser, route } from "@/lib/http";
import { profileUpdate } from "@/lib/profile";
import { updateProfile } from "@/lib/services/users";

export const GET = route(async (request) => Response.json(await requireUser(request)));

export const PATCH = route(async (request) => {
  const user = await requireUser(request);
  const changes = await readBody(request, profileUpdate);
  return Response.json(await updateProfile(getDb(), user.id, changes));
});
