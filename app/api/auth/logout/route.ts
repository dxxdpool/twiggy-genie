import { getDb } from "@/lib/db/client";
import { route } from "@/lib/http";
import { logOut } from "@/lib/services/users";
import { cookieToken, endedCookie } from "@/lib/session";

export const POST = route(async (request) => {
  const token = cookieToken(request);
  if (token) await logOut(getDb(), token);
  return Response.json({ ok: true }, { headers: { "Set-Cookie": endedCookie } });
});
