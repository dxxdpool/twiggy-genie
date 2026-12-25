import { TOKEN_LIFETIME_MS } from "./services/users";

export const SESSION_COOKIE = "twiggy_token";

// HttpOnly: scripts on the page cannot read it. SameSite: other websites cannot use it to act as the user.
// Secure: only sent over https. Left out on localhost, which has no https.
const FLAGS = `Path=/; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Max-Age=${TOKEN_LIFETIME_MS / 1000}; ${FLAGS}`;
}

/** A cookie that has already ended, which makes the browser delete it. */
export const endedCookie = `${SESSION_COOKIE}=; Max-Age=0; ${FLAGS}`;

export function cookieToken(request: Request): string | undefined {
  const cookies = request.headers.get("cookie")?.split("; ") ?? [];
  return cookies.find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1) || undefined;
}
