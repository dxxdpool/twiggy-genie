import { z } from "zod";
import { getDb } from "./db/client";
import { AppError } from "./errors";
import { userFromToken } from "./services/users";
import { cookieToken } from "./session";

/**
 * Wraps a route so every error becomes a clean JSON answer.
 * Extra holds what Next.js passes after the request, such as the id in the address.
 */
export function route<Extra extends unknown[]>(
  handler: (request: Request, ...extra: Extra) => Promise<Response>,
) {
  return async (request: Request, ...extra: Extra): Promise<Response> => {
    try {
      return await handler(request, ...extra);
    } catch (error) {
      if (error instanceof AppError) return errorResponse(error.status, error.code, error.message);
      console.error(`${request.method} ${new URL(request.url).pathname} failed:`, error);
      return errorResponse(500, "server_error", "Something went wrong on our side.");
    }
  };
}

function errorResponse(status: number, code: string, message: string) {
  // The standard hint that this address needs a bearer token.
  const headers = status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined;
  return Response.json({ error: { code, message } }, { status, headers });
}

/** Reads the JSON body and checks it against a Zod schema. */
export async function readBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new AppError(400, "bad_json", "The request body must be valid JSON.");
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    const message = result.error.issues
      .map((issue) => (issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
      .join(" ");
    throw new AppError(400, "invalid_input", message);
  }
  return result.data;
}

function bearerToken(request: Request) {
  return request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
}

/** The token that came with a request: from the header, or from our website's cookie. */
export function requestToken(request: Request) {
  return bearerToken(request) ?? cookieToken(request);
}

/** Finds the user from the "Authorization: Bearer <token>" header, or from our website's cookie. */
export async function requireUser(request: Request) {
  return findUser(requestToken(request));
}

/** For AI programs: only the header counts, never a cookie. */
export async function requireBearerUser(request: Request) {
  return findUser(bearerToken(request));
}

async function findUser(token: string | undefined) {
  if (!token) throw new AppError(401, "missing_token", "Send an Authorization: Bearer <token> header.");
  return userFromToken(getDb(), token);
}
