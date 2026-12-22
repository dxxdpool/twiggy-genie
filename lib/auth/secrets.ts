import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// scrypt is slow and memory-hungry on purpose, so guessing stolen passwords is expensive.
const COST = { N: 16384, r: 8, p: 5 };
const KEY_LENGTH = 32;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, COST, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** Returns "salt.hash". The random salt gives two people with the same password different hashes. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `${salt.toString("base64url")}.${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt = "", expected = ""] = stored.split(".");
  const key = await derive(password, Buffer.from(salt, "base64url"));
  const expectedKey = Buffer.from(expected, "base64url");
  return key.length === expectedKey.length && timingSafeEqual(key, expectedKey);
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

// A fast hash is fine here: a token is 32 random bytes, so it cannot be guessed like a password.
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
