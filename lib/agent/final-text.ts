import type { StreamTextTransform, TextStreamPart, ToolSet } from "ai";

/**
 * Passes on only what Genie says to the user. Text written in a step that also uses a tool is the
 * model thinking aloud ("The user wants..."), and a prompt alone did not stop it.
 * So text waits until its step ends, and is dropped if the step used a tool.
 */
export const onlyFinalText: StreamTextTransform<ToolSet> = () => {
  let waiting: TextStreamPart<ToolSet>[] = [];
  let usedTool = false;
  return new TransformStream({
    transform(part, stream) {
      if (part.type === "text-start" || part.type === "text-delta" || part.type === "text-end") {
        waiting.push(part);
        return;
      }
      if (part.type === "tool-input-start" || part.type === "tool-call") usedTool = true;
      if (part.type === "finish-step") {
        if (!usedTool) for (const text of waiting) stream.enqueue(text);
        waiting = [];
        usedTool = false;
      }
      stream.enqueue(part);
    },
  });
};
