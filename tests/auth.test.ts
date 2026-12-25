import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { POST as signup } from "@/app/api/auth/signup/route";
import { GET as getMe, PATCH as patchMe } from "@/app/api/me/route";
import type { Db } from "@/lib/db/client";
import { tokens, users } from "@/lib/db/schema";
import { createTestDb } from "./db";

// Routes ask for the database with getDb(). Here that returns the in-memory one.
let testDb: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/lib/db/client", () => ({ getDb: (): Db => testDb.db }));

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(() => testDb.close());

type Handler = (request: Request) => Promise<Response>;

async function call(handler: Handler, body?: unknown, token?: string) {
  const response = await handler(
    new Request("http://localhost/test", {
      method: body === undefined ? "GET" : "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return { status: response.status, body: await response.json() };
}

const asha = {
  email: "Asha@Example.com",
  password: "a long password",
  address: "12 Lake Road, Pune",
  city: "Pune",
  diet: "veg",
  allergens: ["Peanuts"],
  budget: 400,
};
const evalUser = { diet: "jain", allergens: ["milk"], city: "bengaluru", budget: 500 };

describe("sign up and log in", () => {
  it("creates an account whose token returns the profile, without the password hash", async () => {
    const created = await call(signup, asha);
    expect(created.status).toBe(201);
    const me = await call(getMe, undefined, created.body.token);
    expect(me.body).toEqual({
      id: expect.any(String),
      email: "asha@example.com",
      address: "12 Lake Road, Pune",
      city: "Pune",
      diet: "veg",
      allergens: ["peanut"],
      budget: 400,
    });
  });

  it("refuses the same email twice, whatever the capitals", async () => {
    expect((await call(signup, { ...asha, email: "ASHA@example.com" })).status).toBe(409);
  });

  it("logs in with the right password only, and does not reveal which part was wrong", async () => {
    const good = await call(login, { email: asha.email, password: asha.password });
    expect(good.status).toBe(200);
    expect((await call(getMe, undefined, good.body.token)).status).toBe(200);

    const wrongPassword = await call(login, { email: asha.email, password: "wrong password" });
    const wrongEmail = await call(login, { email: "nobody@example.com", password: asha.password });
    expect(wrongPassword.status).toBe(401);
    expect(wrongEmail).toEqual(wrongPassword);
  });

  it("stores neither the password nor the token as plain text", async () => {
    const { body } = await call(login, { email: asha.email, password: asha.password });
    const saved = JSON.stringify([await testDb.db.select().from(users), await testDb.db.select().from(tokens)]);
    expect(saved).not.toContain(asha.password);
    expect(saved).not.toContain(body.token);
  });

  it.each([
    ["a short password", { password: "short" }],
    ["an unknown allergen", { allergens: ["mustard"] }],
    ["missing allergens", { allergens: undefined }],
    ["a misspelled field", { alergens: ["peanut"] }],
    ["an unknown city", { city: "Paris" }],
    ["a negative budget", { budget: -5 }],
  ])("refuses %s", async (_name, change) => {
    const result = await call(signup, { ...asha, email: "new@example.com", ...change });
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe("invalid_input");
  });
});

describe("tokens", () => {
  it("refuses a missing, made-up or expired token", async () => {
    expect((await call(getMe)).status).toBe(401);
    expect((await call(getMe, undefined, "made-up")).status).toBe(401);

    const { body } = await call(evalToken, evalUser);
    const { body: me } = await call(getMe, undefined, body.token);
    await testDb.db.update(tokens).set({ expiresAt: new Date(0) }).where(eq(tokens.userId, me.id));
    expect((await call(getMe, undefined, body.token)).status).toBe(401);
  });
});

describe("the website's login cookie", () => {
  const post = (body: unknown, headers = {}) =>
    new Request("http://localhost/test", { method: "POST", headers, body: JSON.stringify(body) });
  const meWith = (cookie: string) => getMe(new Request("http://localhost/test", { headers: { cookie } }));

  it("logs the browser in, cannot be read by scripts, and stops working after log-out", async () => {
    const response = await login(post({ email: asha.email, password: asha.password }));
    const setCookie = response.headers.get("set-cookie")!;
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    const cookie = `theme=dark; ${setCookie.split(";")[0]}`;
    expect((await meWith(cookie)).status).toBe(200);

    const out = await logout(post({}, { cookie }));
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await meWith(cookie)).status).toBe(401); // a stolen copy is useless too
  });

  it("is not sent when the login fails", async () => {
    const response = await login(post({ email: asha.email, password: "wrong password" }));
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});

describe("profile changes", () => {
  it("changes only the fields sent, and only for the token's user", async () => {
    const [first, second] = await Promise.all([call(evalToken, evalUser), call(evalToken, evalUser)]);
    const updated = await call(patchMe, { budget: 900 }, first.body.token);
    expect(updated.body).toMatchObject({ budget: 900, diet: "jain", allergens: ["dairy"] });
    expect((await call(getMe, undefined, second.body.token)).body.budget).toBe(500);
  });

  it("refuses an empty change and an attempt to set another user's id", async () => {
    const { body } = await call(evalToken, evalUser);
    expect((await call(patchMe, {}, body.token)).status).toBe(400);
    expect((await call(patchMe, { id: "someone-else", budget: 1 }, body.token)).status).toBe(400);
  });
});

describe("POST /api/eval/token", () => {
  it("creates a fresh user every time, with a central address", async () => {
    const first = await call(evalToken, evalUser);
    const second = await call(evalToken, evalUser);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ token: expect.any(String) });

    const a = (await call(getMe, undefined, first.body.token)).body;
    const b = (await call(getMe, undefined, second.body.token)).body;
    expect(a.id).not.toBe(b.id);
    expect(a).toMatchObject({
      email: null,
      address: "City Centre, Bengaluru",
      city: "Bengaluru",
      diet: "jain",
      allergens: ["dairy"],
      budget: 500,
    });
  });

  it("works without a budget", async () => {
    expect((await call(evalToken, { ...evalUser, budget: undefined })).status).toBe(200);
  });

  it("explains bad input, including text that is not JSON", async () => {
    const badDiet = await call(evalToken, { ...evalUser, diet: "vegan" });
    expect(badDiet.status).toBe(400);
    expect(badDiet.body.error.message).toContain("diet");
    expect((await call(evalToken, "{not json")).body.error.code).toBe("bad_json");
  });
});
