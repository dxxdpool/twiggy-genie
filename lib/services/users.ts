import { and, eq, gt } from "drizzle-orm";
import { hashPassword, hashToken, newToken, verifyPassword } from "@/lib/auth/secrets";
import { CITY_CENTRES } from "@/lib/cities";
import type { Db } from "@/lib/db/client";
import { tokens, users } from "@/lib/db/schema";
import { AppError } from "@/lib/errors";
import type { EvalUserInput, LogInInput, ProfileUpdate, SignUpInput } from "@/lib/profile";

export const TOKEN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// The only columns that leave this file. The password hash is not one of them.
const profileColumns = {
  id: users.id,
  email: users.email,
  address: users.address,
  city: users.city,
  diet: users.diet,
  allergens: users.allergens,
  budget: users.budget,
};

async function issueToken(db: Db, userId: string): Promise<string> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + TOKEN_LIFETIME_MS);
  await db.insert(tokens).values({ tokenHash: hashToken(token), userId, expiresAt });
  return token;
}

export async function signUp(db: Db, { password, ...profile }: SignUpInput) {
  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx) => {
    // The database's unique rule decides, so two sign-ups at the same moment cannot both win.
    const [user] = await tx
      .insert(users)
      .values({ ...profile, passwordHash })
      .onConflictDoNothing({ target: users.email })
      .returning(profileColumns);
    if (!user) throw new AppError(409, "email_taken", "An account with this email already exists.");
    return { token: await issueToken(tx, user.id), user };
  });
}

// Checked when the email is unknown, so both kinds of failed login take the same time.
const dummyHash = hashPassword("no such user");

export async function logIn(db: Db, { email, password }: LogInInput) {
  const [found] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, email));
  const matches = await verifyPassword(password, found?.passwordHash ?? (await dummyHash));
  if (!found?.passwordHash || !matches) {
    throw new AppError(401, "wrong_login", "Wrong email or password.");
  }
  return { token: await issueToken(db, found.id) };
}

/** Deletes the token, so a copy of it stops working too. */
export async function logOut(db: Db, token: string) {
  await db.delete(tokens).where(eq(tokens.tokenHash, hashToken(token)));
}

/** Always creates a new user, so one test run can never see another's cart or orders. */
export async function createEvalUser(db: Db, input: EvalUserInput) {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ ...input, address: CITY_CENTRES[input.city].address })
      .returning({ id: users.id });
    if (!user) throw new Error("Insert returned no user");
    return { token: await issueToken(tx, user.id) };
  });
}

/** Turns a token into its user. This is the only way the app learns who is asking. */
export async function userFromToken(db: Db, token: string) {
  const [user] = await db
    .select(profileColumns)
    .from(tokens)
    .innerJoin(users, eq(users.id, tokens.userId))
    .where(and(eq(tokens.tokenHash, hashToken(token)), gt(tokens.expiresAt, new Date())));
  if (!user) throw new AppError(401, "bad_token", "The token is not valid or has expired.");
  return user;
}
export type CurrentUser = Awaited<ReturnType<typeof userFromToken>>;

export async function updateProfile(db: Db, userId: string, changes: ProfileUpdate): Promise<CurrentUser> {
  const [user] = await db.update(users).set(changes).where(eq(users.id, userId)).returning(profileColumns);
  if (!user) throw new AppError(404, "user_not_found", "This user no longer exists.");
  return user;
}

/**
 * Reads the user fresh and makes other cart and order changes for the same user wait their turn.
 * AI clients often call several tools at once. Only works inside a transaction.
 */
export async function lockUser(tx: Db, userId: string): Promise<CurrentUser> {
  const [user] = await tx.select(profileColumns).from(users).where(eq(users.id, userId)).for("update");
  if (!user) throw new AppError(404, "user_not_found", "This user no longer exists.");
  return user;
}
