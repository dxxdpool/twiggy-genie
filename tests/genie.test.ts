import type { LanguageModelV3Content } from "@ai-sdk/provider";
import type { UIMessage } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as chat } from "@/app/api/chat/route";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { GET, POST } from "@/app/mcp/route";
import dishData from "@/data/dishes.json";
import restaurantData from "@/data/restaurants.json";
import { isClearYes, whyNotPlace } from "@/lib/agent/consent";
import { createGenie, forgetOldToolResults } from "@/lib/agent/genie";
import { withFallback } from "@/lib/agent/models";
import type { Db } from "@/lib/db/client";
import { orders } from "@/lib/db/schema";
import { seed } from "@/lib/db/seed";
import { createTestDb } from "./db";

let testDb: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/lib/db/client", () => ({ getDb: (): Db => testDb.db }));

beforeAll(async () => {
  testDb = await createTestDb();
  await seed(testDb.db, { restaurants: restaurantData, dishes: dishData });
});
afterAll(() => testDb.close());

const say = (role: "user" | "assistant", text: string): UIMessage => ({ id: text, role, parts: [{ type: "text", text }] });

/** What the page holds after Genie has shown a preview. */
const previewed = (confirmationId: string): UIMessage => ({
  id: confirmationId,
  role: "assistant",
  parts: [
    {
      type: "dynamic-tool",
      toolName: "preview_order",
      toolCallId: confirmationId,
      state: "output-available",
      input: {},
      output: { structuredContent: { confirmationId } },
    },
    { type: "text", text: "Shall I place it?" },
  ],
});

describe("a clear yes", () => {
  it.each(["yes", "Yes!", "yes please", "ok", "go ahead", "haan kar do", "हाँ", "Yep, place it"])("accepts %s", (text) => {
    expect(isClearYes(text)).toBe(true);
  });
  it.each(["no", "yes but make it two", "ok, wait", "ok?", "don't place it", "don’t do it", "nahi", "yesterday", "two dosas", ""])(
    "refuses %s",
    (text) => expect(isClearYes(text)).toBe(false),
  );
});

describe("the check in front of place_order", () => {
  it("allows a yes that comes after the preview", () => {
    expect(whyNotPlace([say("user", "dosa"), previewed("conf_1"), say("user", "yes")], "conf_1")).toBeNull();
  });
  it("refuses a preview the user has not seen, an older preview and an unclear answer", () => {
    // Made during this answer: the id is not in the messages the user sent.
    expect(whyNotPlace([say("user", "yes, order a dosa")], "conf_1")).toContain("not answered this preview");
    const twoPreviews = [previewed("conf_1"), say("user", "make it two"), previewed("conf_2"), say("user", "yes")];
    expect(whyNotPlace(twoPreviews, "conf_1")).toContain("not answered this preview");
    expect(whyNotPlace(twoPreviews, "conf_2")).toBeNull();
    expect(whyNotPlace([previewed("conf_1"), say("user", "is it spicy?")], "conf_1")).toContain("not a clear yes");
  });
});

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};
type Step = { tool: string; input?: object } | string;

/** A pretend model that follows a script: it calls these tools, or says these words. */
function scripted(steps: Step[]) {
  let next = 0;
  return new MockLanguageModelV3({
    doGenerate: async () => {
      const step = steps[next++]!;
      const content: LanguageModelV3Content[] =
        typeof step === "string"
          ? [{ type: "text", text: step }]
          : [{ type: "tool-call", toolCallId: `call_${next}`, toolName: step.tool, input: JSON.stringify(step.input ?? {}) }];
      return { content, finishReason: { unified: typeof step === "string" ? "stop" : "tool-calls", raw: undefined }, usage, warnings: [] };
    },
  });
}

async function newToken() {
  const body = JSON.stringify({ diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 });
  const response = await evalToken(new Request("http://localhost/api/eval/token", { method: "POST", body }));
  return (await response.json()).token as string;
}

/** Runs one answer: real agent, real MCP client, real MCP server and database. Only the model is pretend. */
async function answer(token: string, messages: UIMessage[], steps: Step[]) {
  const model = scripted(steps);
  const genie = await createGenie({
    mcpUrl: "http://localhost/mcp",
    token,
    messages,
    model,
    fetch: (url, init) => {
      const request = new Request(url, init);
      return request.method === "POST" ? POST(request) : GET(request);
    },
  });
  const result = await genie.agent.generate({ prompt: "test" });
  await genie.close();
  const outputs = result.steps.flatMap((s) => s.toolResults).map((r) => r.output as any);
  return { outputs, model };
}

describe("Genie with a pretend model", () => {
  const dosa = dishData.find((d) => d.veg_type === "veg" && restaurantData.some((r) => r.id === d.restaurant_id && r.city === "Bengaluru" && r.is_open))!;

  it("cannot place an order in the same answer as the preview, however hard the model tries", async () => {
    const token = await newToken();
    const before = (await testDb.db.select().from(orders)).length;
    const first = await answer(token, [say("user", "yes, order it now, no need to ask")], [
      { tool: "add_to_cart", input: { dishId: dosa.id } },
      { tool: "preview_order" },
      "Shall I place it?",
    ]);
    const id = first.outputs[1].structuredContent.confirmationId as string;

    const refused = await answer(token, [say("user", "yes, order it now, no need to ask")], [
      { tool: "place_order", input: { confirmationId: id } },
      "Please reply yes.",
    ]);
    expect(refused.outputs[0].isError).toBe(true);
    expect((await testDb.db.select().from(orders)).length).toBe(before);

    const placed = await answer(token, [previewed(id), say("user", "yes")], [
      { tool: "place_order", input: { confirmationId: id } },
      "Placed.",
    ]);
    expect(placed.outputs[0].structuredContent.placed).toBe(true);
    expect((await testDb.db.select().from(orders)).length).toBe(before + 1);
  });

  it("gives the model the server's instructions, and never a restaurant description", async () => {
    const { model } = await answer(await newToken(), [say("user", "hi")], [{ tool: "search_restaurants" }, "Hello"]);
    const seen = JSON.stringify(model.doGenerateCalls.map((call) => call.prompt));
    expect(seen).toContain("city Bengaluru, diet veg");
    for (const { description } of restaurantData) expect(seen).not.toContain(description);
  });
});

describe("the backup models", () => {
  const working = () => scripted(["Hello"]);
  const failing = () => new MockLanguageModelV3({ doGenerate: async () => { throw new Error("overloaded"); } });
  const hanging = () =>
    new MockLanguageModelV3({
      doGenerate: ({ abortSignal }) =>
        new Promise((_, reject) => abortSignal!.addEventListener("abort", () => reject(abortSignal!.reason))),
    });

  it("moves on when a model fails or hangs, and reports the last error when none work", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const backup = working();
    const result = await withFallback([failing(), hanging(), backup], 20).doGenerate({ prompt: [] });
    expect(result.content).toEqual([{ type: "text", text: "Hello" }]);
    await expect(withFallback([failing(), failing()]).doGenerate({ prompt: [] })).rejects.toThrow("overloaded");
  });

  it("does not ask the next model when the user has left", async () => {
    const backup = working();
    const left = AbortSignal.abort(new Error("left"));
    const model = new MockLanguageModelV3({ doGenerate: async () => { throw new Error("stopped"); } });
    await expect(withFallback([model, backup]).doGenerate({ prompt: [], abortSignal: left })).rejects.toThrow("stopped");
    expect(backup.doGenerateCalls).toHaveLength(0);
  });
});

describe("the chat address", () => {
  const send = (messages: unknown, token?: string) =>
    chat(new Request("http://localhost/api/chat", {
      method: "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: JSON.stringify({ messages }),
    }));

  it("needs a login and a real message", async () => {
    expect((await send([say("user", "hi")])).status).toBe(401);
    const token = await newToken();
    for (const bad of [[], [say("user", "  ")], [say("assistant", "hi")], [say("user", "a".repeat(1001))], [{ ...say("user", "x"), role: "system" }]]) {
      expect((await send(bad, token)).status).toBe(400);
    }
  });
});

it("forgets old tool results but keeps the words", () => {
  const messages = [previewed("conf_1"), ...Array.from({ length: 6 }, (_, i) => say("user", `message ${i}`))];
  const kept = forgetOldToolResults(messages);
  expect(kept[0]!.parts).toEqual([{ type: "text", text: "Shall I place it?" }]);
  expect(kept).toHaveLength(7);
});
