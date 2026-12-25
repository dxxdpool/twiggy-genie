import { createMcpHandler } from "@modelcontextprotocol/server";
import { getDb } from "@/lib/db/client";
import { requireBearerUser, route } from "@/lib/http";
import { createTwiggyServer } from "@/lib/mcp/server";

// The token is checked first. The server is then built for that one user and that one request,
// so nothing is remembered between requests and users cannot be mixed up.
const handle = route(async (request) => {
  const user = await requireBearerUser(request);
  return createMcpHandler(() => createTwiggyServer(getDb(), user)).fetch(request);
});

export { handle as DELETE, handle as GET, handle as POST };
