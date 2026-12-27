import { createAgentUIStreamResponse, type UIMessage } from "ai";
import { z } from "zod";
import { textOf } from "@/lib/agent/consent";
import { onlyFinalText } from "@/lib/agent/final-text";
import { createGenie, forgetOldToolResults } from "@/lib/agent/genie";
import { withLanguageNote } from "@/lib/agent/language";
import { AppError } from "@/lib/errors";
import { readBody, requestToken, requireUser, route } from "@/lib/http";

export const maxDuration = 60; // seconds. Several model calls can be needed for one answer

const MAX_MESSAGE = 1000; // characters

const chatInput = z.object({
  messages: z
    .array(z.looseObject({ id: z.string(), role: z.enum(["user", "assistant"]), parts: z.array(z.looseObject({ type: z.string() })) }))
    .min(1)
    .max(100, "This chat is very long. Please start a new one."),
});

export const POST = route(async (request) => {
  await requireUser(request);
  const body = await readBody(request, chatInput);
  const messages = body.messages as unknown as UIMessage[];
  const last = messages.at(-1)!;
  if (last.role !== "user" || !textOf(last).trim()) throw new AppError(400, "invalid_input", "Write a message first.");
  if (textOf(last).length > MAX_MESSAGE) {
    throw new AppError(400, "invalid_input", `Please keep a message under ${MAX_MESSAGE} characters.`);
  }

  const mcpUrl = new URL("/mcp", request.url).href;
  const genie = await createGenie({ mcpUrl, token: requestToken(request)!, messages });
  return createAgentUIStreamResponse({
    agent: genie.agent,
    uiMessages: withLanguageNote(forgetOldToolResults(messages)),
    abortSignal: request.signal,
    sendReasoning: false,
    experimental_transform: onlyFinalText,
    // For the evaluation: which model answered, and what it cost.
    messageMetadata: ({ part }) => {
      if (part.type === "finish-step") return { model: part.response.modelId };
      if (part.type === "finish") return { usage: part.totalUsage };
    },
    onFinish: () => genie.close(),
    onError: (error) => {
      console.error("Genie failed:", error);
      // The model can fail after a tool has worked, so never suggest that nothing happened.
      return "Genie got too busy to finish replying. Any steps shown above are done, including an order marked as placed. Please continue in a minute.";
    },
    redactToolErrors: false,
  });
});
