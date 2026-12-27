import type { StreamTextTransform, TextStreamPart, ToolSet } from "ai";
import { withoutLanguageNote } from "./language";

/**
 * Passes on only what Genie says to the user. Text written in a step that also uses a tool is the
 * model thinking aloud ("The user wants..."), and a prompt alone did not stop it.
 * So text waits until its step ends, and is dropped if the step used a tool.
 * It arrives in small pieces, which are joined here so that a copied language note can be found.
 */
export const onlyFinalText: StreamTextTransform<ToolSet> = () => {
  let waiting: TextStreamPart<ToolSet>[] = [];
  let usedTool = false;
  return new TransformStream({
    transform(part, stream) {
      const last = waiting.at(-1);
      if (part.type === "text-delta" && last?.type === "text-delta" && last.id === part.id) {
        waiting[waiting.length - 1] = { ...last, text: last.text + part.text };
        return;
      }
      if (part.type === "text-start" || part.type === "text-delta" || part.type === "text-end") {
        waiting.push(part);
        return;
      }
      if (part.type === "tool-input-start" || part.type === "tool-call") usedTool = true;
      if (part.type === "finish-step") {
        if (!usedTool) for (const text of waiting) stream.enqueue(text.type === "text-delta" ? { ...text, text: withoutLanguageNote(text.text) } : text);
        waiting = [];
        usedTool = false;
      }
      stream.enqueue(part);
    },
  });
};
