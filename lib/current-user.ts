import { cookies } from "next/headers";
import { getDb } from "./db/client";
import { AppError } from "./errors";
import { type CurrentUser, userFromToken } from "./services/users";
import { SESSION_COOKIE } from "./session";

/** For pages: who is logged in, or null. */
export async function currentUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    return await userFromToken(getDb(), token);
  } catch (error) {
    if (error instanceof AppError) return null; // an old or unknown token: treat as logged out
    throw error;
  }
}
