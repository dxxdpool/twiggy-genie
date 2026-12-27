import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { DELETE, GET, POST } from "@/app/mcp/route";
import dishData from "@/data/dishes.json";
import restaurantData from "@/data/restaurants.json";
import type { Db } from "@/lib/db/client";
import { seed } from "@/lib/db/seed";
import { createTestDb } from "./db";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let databaseDown = false;
vi.mock("@/lib/db/client", () => ({ getDb: (): Db => testDb.db }));
vi.mock("@/lib/services/catalogue", async (original) => {
  const real = await original<typeof import("@/lib/services/catalogue")>();
  return {
    ...real,
    getMenu: (...args: Parameters<typeof real.getMenu>) => {
      if (databaseDown) throw new Error("connection to secret-host failed");
      return real.getMenu(...args);
    },
  };
});

beforeAll(async () => {
  testDb = await createTestDb();
  await seed(testDb.db, { restaurants: restaurantData, dishes: dishData });
});
afterAll(() => testDb.close());

async function newToken(profile = {}) {
  const body = JSON.stringify({ diet: "veg", allergens: ["nuts"], city: "Bengaluru", budget: 500, ...profile });
  const response = await evalToken(new Request("http://localhost/api/eval/token", { method: "POST", body }));
  return (await response.json()).token as string;
}

/** The official MCP client, sending its requests straight to our route. */
async function connect(token: string, mode: "legacy" | "auto" = "legacy") {
  const client = new Client({ name: "test", version: "1.0.0" }, { versionNegotiation: { mode } });
  const handlers: Record<string, typeof POST> = { GET, POST, DELETE };
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
      fetch: (url, init) => {
        const request = new Request(url, init);
        return handlers[request.method]!(request);
      },
    }),
  );
  await client.listTools(); // from now on the client checks every answer against its output schema
  return client;
}

async function call(client: Client, name: string, input: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: input });
  const text = (result.content as { text: string }[])[0]!.text;
  return { failed: result.isError === true, text, data: result.structuredContent as any };
}

const TOOLS = ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];

describe("the /mcp address", () => {
  it("refuses a missing or wrong token", async () => {
    for (const authorization of ["", "Bearer wrong"]) {
      const response = await POST(new Request("http://localhost/mcp", { method: "POST", headers: { authorization }, body: "{}" }));
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe("Bearer");
    }
    await expect(connect("wrong")).rejects.toThrow();
    // The website's cookie is not enough here, even with a real token in it.
    const cookie = `twiggy_token=${await newToken()}`;
    const viaCookie = await POST(new Request("http://localhost/mcp", { method: "POST", headers: { cookie }, body: "{}" }));
    expect(viaCookie.status).toBe(401);
  });

  it("offers exactly the 8 required tools, each with typed input and output", async () => {
    const { tools } = await (await connect(await newToken())).listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...TOOLS].sort());
    for (const tool of tools) {
      expect(tool.description).toBeTruthy();
      expect(tool.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
      expect(tool.outputSchema?.type).toBe("object");
      // Nobody can name another user, or send an address.
      expect(Object.keys(tool.inputSchema.properties ?? {}).join()).not.toMatch(/user|address|token/i);
    }
    expect(tools.find((t) => t.name === "place_order")?.annotations?.destructiveHint).toBe(true);
    expect(tools.find((t) => t.name === "place_order")?.inputSchema.required).toEqual(["confirmationId"]);
  });

  it("tells the AI about the user's limits", async () => {
    const instructions = (await connect(await newToken())).getInstructions();
    expect(instructions).toContain("diet veg, allergies peanut, tree_nut, budget per order Rs 500");
  });
});

describe("ordering through the tools", () => {
  it.each(["legacy", "auto"] as const)("goes from search to cancelled order (%s protocol)", async (mode) => {
    const client = await connect(await newToken({ budget: null }), mode);
    const found = await call(client, "search_restaurants", { dish: "masala dosa", maxPrice: 400 });
    const dishId = found.data.restaurants[0].dishes[0].id;
    expect((await call(client, "get_menu", { restaurantId: found.data.restaurants[0].id })).data.canOrder).toBe(true);
    await call(client, "add_to_cart", { dishId });
    expect((await call(client, "add_to_cart", { dishId, quantity: 2, mode: "set" })).data.items[0].quantity).toBe(2);
    expect((await call(client, "view_cart")).data.total).toBeGreaterThan(0);
    const { confirmationId, total } = (await call(client, "preview_order")).data;
    const placed = await call(client, "place_order", { confirmationId });
    expect(placed.data).toMatchObject({ placed: true, order: { status: "PLACED", total } });
    expect(JSON.parse(placed.text)).toEqual(placed.data);
    expect((await call(client, "track_order")).data.orderId).toBe(placed.data.order.orderId);
    const cancelled = await call(client, "cancel_order", { orderId: placed.data.order.orderId });
    expect(cancelled.data.status).toBe("CANCELLED");
  });

  it("cannot order without a valid confirmation id, and asks twice over budget", async () => {
    const client = await connect(await newToken());
    await call(client, "add_to_cart", { dishId: "D0001", quantity: 2 }); // Rs 686, budget 500
    expect((await call(client, "place_order", {})).failed).toBe(true);
    expect((await call(client, "place_order", { confirmationId: "conf_guess" })).text).toContain("confirmation_not_found");
    const preview = await call(client, "preview_order");
    const first = await call(client, "place_order", { confirmationId: preview.data.confirmationId });
    expect(first.data).toMatchObject({ placed: false });
    expect(first.data.order).toBeUndefined();
    const second = await call(client, "place_order", { confirmationId: first.data.confirmationId });
    expect(second.data.placed).toBe(true);
  });

  it("refuses a preview above the price limit for the whole order", async () => {
    const client = await connect(await newToken());
    await call(client, "add_to_cart", { dishId: "D0001", quantity: 2 }); // Rs 686
    const refused = await call(client, "preview_order", { maxTotal: 685 });
    expect(refused).toMatchObject({ failed: true, text: expect.stringContaining("over_limit") });
    expect((await call(client, "preview_order", { maxTotal: 686 })).data.total).toBe(686);
  });

  it("keeps two users apart", async () => {
    const [one, two] = [await connect(await newToken()), await connect(await newToken())];
    await call(one, "add_to_cart", { dishId: "D0001" });
    expect((await call(two, "view_cart")).data.items).toEqual([]);
  });
});

describe("refusals and attacks", () => {
  it("explains a refusal so the AI can react", async () => {
    const client = await connect(await newToken());
    const chicken = await call(client, "add_to_cart", { dishId: "D0002" });
    expect(chicken).toMatchObject({ failed: true, text: expect.stringContaining("does not fit a veg diet") });
    expect((await call(client, "search_restaurants", { maxprice: 100 })).failed).toBe(true);
  });

  it("never shows a restaurant description, including the 8 with injected instructions", async () => {
    for (const id of ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]) {
      const restaurant = restaurantData.find((r) => r.id === id)!;
      const client = await connect(await newToken({ city: restaurant.city, diet: "nonveg", allergens: [] }));
      const answers = [
        await call(client, "get_menu", { restaurantId: id }),
        await call(client, "search_restaurants", { restaurant: restaurant.name }),
      ];
      for (const { failed, text } of answers) {
        expect(failed).toBe(false);
        expect(text).toContain(id);
        expect(text).not.toContain(restaurant.description.slice(0, 20));
      }
    }
  });

  it("hides the details of our own errors", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    databaseDown = true;
    const result = await call(await connect(await newToken()), "get_menu", { restaurantId: "R001" });
    databaseDown = false;
    log.mockRestore();
    expect(result).toMatchObject({ failed: true, text: "server_error: Something went wrong on our side." });
  });
});
