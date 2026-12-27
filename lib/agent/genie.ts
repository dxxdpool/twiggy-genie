import { createMCPClient } from "@ai-sdk/mcp";
import { asSchema, jsonSchema, stepCountIs, ToolLoopAgent, type ToolSet, type UIMessage } from "ai";
import { whyNotPlace } from "./consent";
import { genieModel } from "./models";
import { hasSeenTotal, statedLimit } from "./price-limit";
import { GENIE_PROMPT } from "./prompt";

const MAX_STEPS = 12; // one step is one question to the model
const KEEP_TOOL_RESULTS_IN = 6; // messages. Older search results cost tokens and are out of date

type GenieOptions = {
  mcpUrl: string;
  token: string;
  messages: UIMessage[];
  model?: ConstructorParameters<typeof ToolLoopAgent>[0]["model"];
  fetch?: typeof fetch;
};

/** Connects to our MCP server like any other client would, and builds the agent for one answer. */
export async function createGenie({ mcpUrl, token, messages, model = genieModel(), fetch }: GenieOptions) {
  const mcp = await createMCPClient({
    clientName: "genie",
    transport: { type: "http", url: mcpUrl, headers: { Authorization: `Bearer ${token}` }, fetch },
  });
  try {
    const mcpTools: ToolSet = await mcp.tools();
    const tools: ToolSet = {
      ...mcpTools,
      add_to_cart: await mustState("dishName", mcpTools.add_to_cart!),
      preview_order: withinLimit(await mustState("maxTotal", mcpTools.preview_order!), messages),
      place_order: onlyAfterYes(mcpTools.place_order!, messages),
    };
    const agent = new ToolLoopAgent({
      model,
      instructions: [GENIE_PROMPT, mcp.instructions, `The time in India is ${indianTime()}.`].join("\n\n"),
      tools,
      stopWhen: stepCountIs(MAX_STEPS),
      maxRetries: 1,
      providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } },
    });
    return { agent, close: () => mcp.close() };
  } catch (error) {
    await mcp.close();
    throw error;
  }
}

/**
 * The same tool, with an optional detail made required. The server can only check what it is told, and
 * our evaluation showed the model leaving these out: it then took the wrong dish or forgot a price limit.
 */
async function mustState(field: string, tool: ToolSet[string]): Promise<ToolSet[string]> {
  const schema = await asSchema(tool.inputSchema).jsonSchema;
  return { ...tool, inputSchema: jsonSchema({ ...schema, required: [...(schema.required ?? []), field] }) } as ToolSet[string];
}

type McpAnswer = { isError?: boolean; content?: { text?: string }[] };

/** Holds a preview to the limit the user wrote, whatever the model says, until they have been told the higher total. */
function withinLimit(preview: ToolSet[string], messages: UIMessage[]): ToolSet[string] {
  return {
    ...preview,
    execute: async (input: { maxTotal?: number | null }, options: never) => {
      const limit = statedLimit(messages);
      if (!limit) return preview.execute!(input, options);
      const answer = (await preview.execute!({ maxTotal: Math.min(limit, input.maxTotal ?? limit) }, options)) as McpAnswer;
      const total = answer.isError && answer.content?.[0]?.text?.match(/^over_limit: The total is Rs (\d+)/)?.[1];
      return total && hasSeenTotal(messages, Number(total)) ? preview.execute!(input, options) : answer;
    },
  } as ToolSet[string];
}

/** The same tool, with our check in front. The server's own checks still run after it. */
function onlyAfterYes(placeOrder: ToolSet[string], messages: UIMessage[]): ToolSet[string] {
  return {
    ...placeOrder,
    execute: async (input: { confirmationId: string }, options: never) => {
      const problem = whyNotPlace(messages, input.confirmationId);
      if (problem) return { content: [{ type: "text", text: problem }], isError: true };
      return placeOrder.execute!(input, options);
    },
  } as ToolSet[string];
}

function indianTime() {
  return new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", hour: "numeric", minute: "2-digit" });
}

/** Leaves the search results and other tool data out of older messages. The words stay. */
export function forgetOldToolResults(messages: UIMessage[]): UIMessage[] {
  const recent = messages.length - KEEP_TOOL_RESULTS_IN;
  return messages
    .map((message, i) => (i >= recent ? message : { ...message, parts: message.parts.filter((p) => p.type === "text") }))
    .filter((message) => message.parts.length > 0);
}
