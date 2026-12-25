import { createMCPClient } from "@ai-sdk/mcp";
import { stepCountIs, ToolLoopAgent, type ToolSet, type UIMessage } from "ai";
import { whyNotPlace } from "./consent";
import { genieModel } from "./models";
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
    const tools: ToolSet = await mcp.tools();
    const agent = new ToolLoopAgent({
      model,
      instructions: [GENIE_PROMPT, mcp.instructions, `The time in India is ${indianTime()}.`].join("\n\n"),
      tools: { ...tools, place_order: onlyAfterYes(tools.place_order!, messages) },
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
