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
import { onlyFinalText } from "@/lib/agent/final-text";
import { createGenie, forgetOldToolResults } from "@/lib/agent/genie";
import { userLanguage, withLanguageNote } from "@/lib/agent/language";
import { withFallback } from "@/lib/agent/models";
import { hasSeenTotal, statedLimit } from "@/lib/agent/price-limit";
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

describe("the price limit in the user's words", () => {
  it.each([
    ["a dessert under 150", 150],
    ["spicy under 300 that arrives in 30 minutes", 300],
    ["less than Rs 1,500 please", 1500],
    ["below ₹200.", 200],
    ["teekha, 300 ke andar", 300],
    ["something under 30 minutes", undefined],
    ["dishes under 200 each", undefined],
    ["order 10 biryanis", undefined],
  ])("%s: %s", (text, limit) => expect(statedLimit([say("user", text)])).toBe(limit));

  it("lasts until the user gives a new one, and ignores what Genie says", () => {
    const chat = [say("user", "under 150"), say("assistant", "Nothing under 90. Something else?"), say("user", "the first one")];
    expect(statedLimit(chat)).toBe(150);
    expect(statedLimit([...chat, say("user", "ok, under 400")])).toBe(400);
  });

  it("knows whether the user was told a total", () => {
    expect(hasSeenTotal([say("assistant", "That is Rs 2,310.")], 2310)).toBe(true);
    expect(hasSeenTotal([say("assistant", "That is Rs 2,310.")], 231)).toBe(false);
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

  it("makes the model state the dish name and the price limit", async () => {
    const { model, outputs } = await answer(await newToken(), [say("user", "hi")], [
      { tool: "add_to_cart", input: { dishId: dosa.id, dishName: "Veg Thali" } },
      { tool: "add_to_cart", input: { dishId: dosa.id, dishName: dosa.name.toUpperCase() } },
      { tool: "preview_order", input: { maxTotal: 1 } },
      { tool: "preview_order", input: { maxTotal: null } },
      "Hello",
    ]);
    const required = Object.fromEntries(model.doGenerateCalls[0]!.tools!.map((t) => [t.name, (t as any).inputSchema.required]));
    expect(required.add_to_cart).toContain("dishName");
    expect(required.preview_order).toEqual(["maxTotal"]);
    expect(outputs.map((output) => !!output.isError)).toEqual([true, false, true, false]);
    expect(outputs[0].content[0].text).toContain("not Veg Thali");
  });

  it("holds a preview to the user's limit, until they have been told the total", async () => {
    const token = await newToken();
    const cheap = say("user", "a dosa under 5");
    const order: Step[] = [{ tool: "add_to_cart", input: { dishId: dosa.id, dishName: dosa.name } }, { tool: "preview_order", input: { maxTotal: null } }, "Hello"];
    const refused = await answer(token, [cheap], order);
    expect(refused.outputs[1].content[0].text).toContain("over_limit");
    const agreed = [cheap, say("assistant", `It costs Rs ${dosa.price}, above Rs 5. Go ahead?`), say("user", "yes, go ahead")];
    const shown = await answer(token, agreed, order.slice(1));
    expect(shown.outputs[0].structuredContent.total).toBe(dosa.price);
  });

  it("gives the model the server's instructions, and never a restaurant description", async () => {
    const { model } = await answer(await newToken(), [say("user", "hi")], [{ tool: "search_restaurants" }, "Hello"]);
    const seen = JSON.stringify(model.doGenerateCalls.map((call) => call.prompt));
    expect(seen).toContain("city Bengaluru, diet veg");
    for (const { description } of restaurantData) expect(seen).not.toContain(description);
  });
});

describe("the language of the answer", () => {
  it.each([
    ["any starters", "English"],
    ["order one kadai paneer from Dosa Darbar 58", "English"],
    ["a dessert under 150, no nuts", "English"],
    ["bhai kuch teekha mangwa do, 300 ke andar", "Hinglish"],
    ["do paneer roll chahiye", "Hinglish"],
    ["मुझे डोसा चाहिए", "Hindi"],
  ])("%s: %s", (text, language) => expect(userLanguage([say("user", text)])).toBe(language));

  it("follows the latest message, and lets a bare yes keep the language before it", () => {
    const chat = [say("user", "kuch teekha dikhao"), say("assistant", "Yeh dekhiye")];
    expect(userLanguage([...chat, say("user", "yes")])).toBe("Hinglish");
    expect(userLanguage([...chat, say("user", "anything else?")])).toBe("English");
  });

  it("tells the model the language with the latest message, and leaves the real messages alone", () => {
    const chat = [say("user", "kuch teekha dikhao"), say("assistant", "Yeh dekhiye"), say("user", "any starters")];
    const sent = withLanguageNote(chat);
    expect(sent.at(-1)!.parts.at(-1)).toMatchObject({ text: expect.stringContaining("Answer in English only") });
    expect(sent.slice(0, -1)).toEqual(chat.slice(0, -1));
    expect(chat.at(-1)!.parts).toHaveLength(1);
  });

  it("sees no Hinglish in any dish or restaurant name", () => {
    const names = [...dishData, ...restaurantData].map((one) => one.name);
    expect(names.filter((name) => userLanguage([say("user", name)]) !== "English")).toEqual([]);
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

describe("what the user gets to read", () => {
  it("drops text from steps that use a tool, and a copied language note", async () => {
    const parts = [
      { type: "text-delta", id: "1", text: "The user wants fried rice." },
      { type: "tool-call", toolName: "search_restaurants" },
      { type: "finish-step" },
      { type: "text-delta", id: "2", text: "Would you like Rava Upma? [App no" },
      { type: "text-delta", id: "2", text: "te: Answer in English only.]" },
      { type: "finish-step" },
    ];
    const input = new ReadableStream({
      start(stream) {
        for (const part of parts) stream.enqueue(part);
        stream.close();
      },
    });
    const output: unknown[] = [];
    const reader = input.pipeThrough(onlyFinalText({ tools: {}, stopStream() {} }) as never).getReader();
    for (let next = await reader.read(); !next.done; next = await reader.read()) output.push(next.value);
    expect(output).toEqual([parts[1], parts[2], { type: "text-delta", id: "2", text: "Would you like Rava Upma?" }, parts[5]]);
  });
});
