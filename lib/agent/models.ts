import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import type { LanguageModelV3, LanguageModelV3CallOptions, LanguageModelV3StreamPart } from "@ai-sdk/provider";

// Tried in this order. GENIE_MODELS changes the list without touching code.
const DEFAULT_MODELS = "google:gemini-3.5-flash-lite,google:gemini-3.1-flash-lite,google:gemini-3.6-flash";
const GROQ_BACKUP = "groq:openai/gpt-oss-120b";

// Free models are sometimes overloaded and hang. Past this, the next one gets a turn.
const START_TIMEOUT_MS = 8_000;

export function genieModel(): LanguageModelV3 {
  const names = (process.env.GENIE_MODELS || DEFAULT_MODELS).split(",");
  if (!process.env.GENIE_MODELS && process.env.GROQ_API_KEY) names.push(GROQ_BACKUP);
  return withFallback(names.map(findModel));
}

function findModel(name: string): LanguageModelV3 {
  const [provider, ...rest] = name.trim().split(":");
  const id = rest.join(":");
  if (provider === "google" && id) return google(id);
  if (provider === "groq" && id) return groq(id);
  throw new Error(`GENIE_MODELS: "${name}" must look like google:model-id or groq:model-id.`);
}

/** One model made of several: if the first fails or is too slow to start, the next answers. */
export function withFallback(models: LanguageModelV3[], startTimeoutMs = START_TIMEOUT_MS): LanguageModelV3 {
  async function firstThatWorks<T>(
    options: LanguageModelV3CallOptions,
    ask: (model: LanguageModelV3, options: LanguageModelV3CallOptions) => PromiseLike<T>,
  ): Promise<T> {
    let lastError: unknown = new Error("No model is configured.");
    for (const model of models) {
      const tooSlow = new AbortController();
      const timer = setTimeout(() => tooSlow.abort(new Error("The model took too long to start.")), startTimeoutMs);
      const signals = options.abortSignal ? [options.abortSignal, tooSlow.signal] : [tooSlow.signal];
      try {
        return await ask(model, { ...options, abortSignal: AbortSignal.any(signals) });
      } catch (error) {
        if (options.abortSignal?.aborted) throw error; // the user left, so nobody is waiting for an answer
        console.warn(`Model ${model.modelId} failed:`, error instanceof Error ? error.message : error);
        lastError = error;
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError;
  }

  return {
    specificationVersion: "v3",
    provider: "genie",
    modelId: models.map((model) => model.modelId).join(","),
    supportedUrls: {},
    doGenerate: (options) => firstThatWorks(options, (model, o) => model.doGenerate(o)),
    doStream: (options) =>
      firstThatWorks(options, async (model, o) => {
        const result = await model.doStream(o);
        return { ...result, stream: result.stream.pipeThrough(signedBy(model.modelId)) };
      }),
  };
}

/** Adds the name of the model that really answered, which the evaluation reports. */
function signedBy(modelId: string) {
  return new TransformStream<LanguageModelV3StreamPart, LanguageModelV3StreamPart>({
    transform(part, stream) {
      stream.enqueue(part);
      if (part.type === "stream-start") stream.enqueue({ type: "response-metadata", modelId });
    },
  });
}
